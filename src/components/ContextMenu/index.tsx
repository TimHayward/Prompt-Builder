'use client';

/**
 * ContextMenu component
 *
 * A right-click menu, shared by Saved Prompts and Prompt Components so both
 * manage their items the same way. Items can open a submenu — "Move to Folder"
 * lists folders that way — and the whole thing works from the keyboard: arrows
 * move, Enter or Space chooses, ArrowRight opens a submenu, ArrowLeft or Escape
 * backs out. The keyboard's own menu key and Shift+F10 open it too, because
 * they raise the same contextmenu event a right-click does.
 *
 * Rendered into document.body, so the sidebar's overflow cannot clip it, and
 * nudged back inside the viewport when it would spill off an edge.
 */

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import './ContextMenu.scss';

export type ContextMenuItem =
  | {
      label: string;
      icon?: ReactNode;
      onSelect?: () => void;
      disabled?: boolean;
      /** Styled as destructive, for deletes. */
      danger?: boolean;
      /** Indents the label, for showing a folder's depth in a folder list. */
      depth?: number;
      submenu?: ContextMenuItem[];
    }
  | { separator: true };

type ActionItem = Exclude<ContextMenuItem, { separator: true }>;

const isAction = (item: ContextMenuItem): item is ActionItem => !('separator' in item);

const isEnabled = (item: ContextMenuItem) =>
  isAction(item) &&
  !item.disabled &&
  (item.onSelect !== undefined || (item.submenu?.length ?? 0) > 0);

/** The next enabled item from `from` in `direction`, wrapping round. */
const step = (items: ContextMenuItem[], from: number, direction: 1 | -1): number => {
  for (let offset = 1; offset <= items.length; offset++) {
    const index = (from + direction * offset + items.length) % items.length;
    if (isEnabled(items[index])) return index;
  }
  return from;
};

type MenuListProps = {
  items: ContextMenuItem[];
  /** Called after an item is chosen, with the menu due to close. */
  onDone: () => void;
  /** Present on a submenu: backs out to the parent. */
  onBack?: () => void;
  /** Where to put the list; a submenu is placed beside its parent item. */
  style?: React.CSSProperties;
  className?: string;
  label?: string;
};

const MenuList: React.FC<MenuListProps> = ({
  items,
  onDone,
  onBack,
  style,
  className = '',
  label,
}) => {
  const [activeIndex, setActiveIndex] = useState(() => step(items, -1, 1));
  const [openSubmenu, setOpenSubmenu] = useState<number | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const itemRefs = useRef<(HTMLLIElement | null)[]>([]);

  // Focus follows the active item, so a screen reader announces it and the
  // list's key handler keeps receiving keys.
  useEffect(() => {
    if (openSubmenu === null) itemRefs.current[activeIndex]?.focus();
  }, [activeIndex, openSubmenu]);

  const choose = (index: number) => {
    const item = items[index];
    if (!isAction(item) || !isEnabled(item)) return;
    if (item.submenu) {
      setActiveIndex(index);
      setOpenSubmenu(index);
      return;
    }
    onDone();
    item.onSelect?.();
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    // A submenu handles its own keys; this list only hears what it lets bubble.
    if (openSubmenu !== null) return;

    switch (event.key) {
      case 'ArrowDown':
        setActiveIndex(index => step(items, index, 1));
        break;
      case 'ArrowUp':
        setActiveIndex(index => step(items, index, -1));
        break;
      case 'Home':
        setActiveIndex(step(items, -1, 1));
        break;
      case 'End':
        setActiveIndex(step(items, items.length, -1));
        break;
      case 'Enter':
      case ' ':
        choose(activeIndex);
        break;
      case 'ArrowRight': {
        const item = items[activeIndex];
        if (isAction(item) && item.submenu && isEnabled(item)) setOpenSubmenu(activeIndex);
        break;
      }
      case 'ArrowLeft':
        if (!onBack) return;
        onBack();
        break;
      case 'Escape':
        if (onBack) onBack();
        else onDone();
        break;
      case 'Tab':
        onDone();
        break;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <ul
      ref={listRef}
      className={`context-menu-list ${className}`}
      role="menu"
      aria-label={label}
      style={style}
      onKeyDown={handleKeyDown}
    >
      {items.map((item, index) => {
        if (!isAction(item)) {
          return (
            <li key={`separator-${index}`} className="context-menu-separator" role="separator" />
          );
        }

        const enabled = isEnabled(item);
        const hasSubmenu = item.submenu !== undefined;

        return (
          <li
            key={`${item.label}-${index}`}
            ref={element => {
              itemRefs.current[index] = element;
            }}
            role="menuitem"
            tabIndex={-1}
            aria-disabled={!enabled || undefined}
            aria-haspopup={hasSubmenu ? 'menu' : undefined}
            aria-expanded={hasSubmenu ? openSubmenu === index : undefined}
            className={[
              'context-menu-item',
              item.danger ? 'is-danger' : '',
              enabled ? '' : 'is-disabled',
              index === activeIndex ? 'is-active' : '',
            ].join(' ')}
            onMouseEnter={() => {
              if (!enabled) return;
              setActiveIndex(index);
              setOpenSubmenu(hasSubmenu ? index : null);
            }}
            onClick={event => {
              event.stopPropagation();
              choose(index);
            }}
          >
            <span className="context-menu-icon" aria-hidden="true">
              {item.icon}
            </span>
            <span
              className="context-menu-label"
              style={item.depth ? { paddingLeft: `${item.depth * 0.9}rem` } : undefined}
            >
              {item.label}
            </span>
            {hasSubmenu && <ChevronRightIcon sx={{ fontSize: 16 }} className="context-menu-more" />}

            {hasSubmenu && openSubmenu === index && (
              <Submenu
                items={item.submenu!}
                label={item.label}
                onDone={onDone}
                onBack={() => {
                  setOpenSubmenu(null);
                  itemRefs.current[index]?.focus();
                }}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
};

/** A nested list, opening to the right of its item, or the left if there is no room. */
const Submenu: React.FC<Omit<MenuListProps, 'style' | 'className'>> = props => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [openLeft, setOpenLeft] = useState(false);
  const [shiftUp, setShiftUp] = useState(0);

  useLayoutEffect(() => {
    const rect = wrapperRef.current?.getBoundingClientRect();
    if (!rect) return;
    if (rect.right > window.innerWidth) setOpenLeft(true);
    if (rect.bottom > window.innerHeight) {
      setShiftUp(Math.min(rect.bottom - window.innerHeight + 4, rect.top - 4));
    }
  }, []);

  return (
    <div
      ref={wrapperRef}
      className={`context-menu-submenu${openLeft ? ' opens-left' : ''}`}
      style={shiftUp ? { top: -shiftUp } : undefined}
      // Clicks inside a submenu must not reach the parent item, which would
      // treat them as choosing the parent.
      onClick={event => event.stopPropagation()}
    >
      <MenuList {...props} />
    </div>
  );
};

type ContextMenuProps = {
  /** Viewport coordinates, as a contextmenu event gives them. */
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
  label?: string;
};

const ContextMenu: React.FC<ContextMenuProps> = ({ x, y, items, onClose, label }) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: x, top: y });
  // Where focus was, so closing the menu puts it back.
  const returnFocusTo = useRef<Element | null>(null);

  useLayoutEffect(() => {
    returnFocusTo.current = document.activeElement;
  }, []);

  // Kept inside the viewport: a menu opened near the bottom or right edge
  // opens up or left instead of off-screen.
  useLayoutEffect(() => {
    const rect = rootRef.current?.getBoundingClientRect();
    if (!rect) return;
    setPosition({
      left: Math.max(4, Math.min(x, window.innerWidth - rect.width - 4)),
      top: Math.max(4, Math.min(y, window.innerHeight - rect.height - 4)),
    });
  }, [x, y]);

  const close = useCallback(() => {
    onClose();
    const target = returnFocusTo.current;
    if (target instanceof HTMLElement && document.contains(target)) target.focus();
  }, [onClose]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close();
    };
    // Anything that moves the page under the menu leaves it pointing at the
    // wrong place, so it goes.
    const onDismiss = () => close();
    // Except scrolling a long submenu, which happens inside the menu.
    const onScroll = (event: Event) => {
      if (!rootRef.current?.contains(event.target as Node)) close();
    };

    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('resize', onDismiss);
    window.addEventListener('blur', onDismiss);
    document.addEventListener('scroll', onScroll, true);

    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('resize', onDismiss);
      window.removeEventListener('blur', onDismiss);
      document.removeEventListener('scroll', onScroll, true);
    };
  }, [close]);

  return createPortal(
    <div
      ref={rootRef}
      className="context-menu"
      style={{ left: position.left, top: position.top }}
      // A right-click on the menu itself should not open the browser's menu.
      onContextMenu={event => event.preventDefault()}
    >
      <MenuList items={items} onDone={close} label={label} />
    </div>,
    document.body
  );
};

/**
 * Holds which menu is open and over what
 *
 * @returns The open menu (or null), a handler for onContextMenu, and close
 */
export const useContextMenu = <T,>() => {
  const [menu, setMenu] = useState<{ x: number; y: number; target: T } | null>(null);

  const open = useCallback((event: React.MouseEvent, target: T) => {
    event.preventDefault();
    event.stopPropagation();

    // A keyboard-opened menu reports 0,0 in some browsers; place it at the
    // element instead.
    let { clientX: x, clientY: y } = event;
    if (x === 0 && y === 0) {
      const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
      x = rect.left + 16;
      y = rect.bottom;
    }

    setMenu({ x, y, target });
  }, []);

  const close = useCallback(() => setMenu(null), []);

  return { menu, open, close };
};

export default ContextMenu;
