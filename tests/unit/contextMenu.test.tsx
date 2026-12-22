/**
 * The shared right-click menu.
 *
 * What matters is that it can be driven entirely from the keyboard, that a
 * disabled item cannot be chosen, and that choosing something closes it.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ContextMenu, { type ContextMenuItem } from '@/components/ContextMenu';

afterEach(cleanup);

const renderMenu = (items: ContextMenuItem[]) => {
  const onClose = vi.fn();
  render(<ContextMenu x={10} y={10} items={items} onClose={onClose} label="Actions" />);
  return { onClose };
};

const focused = () => document.activeElement?.textContent;

describe('ContextMenu', () => {
  it('focuses the first enabled item and skips disabled ones with the arrows', () => {
    renderMenu([
      { label: 'Disabled', disabled: true, onSelect: vi.fn() },
      { label: 'First', onSelect: vi.fn() },
      { separator: true },
      { label: 'Second', onSelect: vi.fn() },
    ]);

    expect(focused()).toBe('First');
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(focused()).toBe('Second');
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(focused()).toBe('First');
  });

  it('runs an item and closes when it is chosen', () => {
    const onSelect = vi.fn();
    const { onClose } = renderMenu([{ label: 'Rename', onSelect }]);

    fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));

    expect(onSelect).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('does nothing when a disabled item is clicked', () => {
    const onSelect = vi.fn();
    const { onClose } = renderMenu([
      { label: 'Enabled', onSelect: vi.fn() },
      { label: 'Off', onSelect, disabled: true },
    ]);

    fireEvent.click(screen.getByRole('menuitem', { name: 'Off' }));

    expect(onSelect).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('opens a submenu with ArrowRight, chooses from it with Enter', () => {
    const intoClients = vi.fn();
    renderMenu([
      {
        label: 'Move to Folder',
        submenu: [
          { label: 'Top level', disabled: true, onSelect: vi.fn() },
          { label: 'Clients', onSelect: intoClients },
        ],
      },
    ]);

    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
    expect(focused()).toBe('Clients');
    fireEvent.keyDown(document.activeElement!, { key: 'Enter' });

    expect(intoClients).toHaveBeenCalledOnce();
  });

  it('backs out of a submenu with Escape, then closes with a second Escape', () => {
    const { onClose } = renderMenu([
      { label: 'Move to Folder', submenu: [{ label: 'Clients', onSelect: vi.fn() }] },
    ]);

    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(focused()).toContain('Move to Folder');
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('closes on a click outside it', () => {
    const { onClose } = renderMenu([{ label: 'Rename', onSelect: vi.fn() }]);

    fireEvent.pointerDown(document.body);

    expect(onClose).toHaveBeenCalledOnce();
  });

  it('disables an item whose submenu is empty', () => {
    renderMenu([
      { label: 'Open', onSelect: vi.fn() },
      { label: 'Move to Folder', submenu: [] },
    ]);

    expect(
      screen.getByRole('menuitem', { name: 'Move to Folder' }).getAttribute('aria-disabled')
    ).toBe('true');
  });
});
