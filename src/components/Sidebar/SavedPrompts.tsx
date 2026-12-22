'use client';

/**
 * SavedPrompts component
 *
 * The library of prompts, as opposed to the ones open in tabs. Closing a tab no
 * longer destroys anything, so this is where a prompt is reached for again —
 * and the only place one is deleted, which is why the delete here confirms.
 *
 * Prompts can be filed in folders, which nest. A prompt or a folder is moved
 * by dragging it onto a folder, or onto the empty space below the list to put
 * it back at the top level. Deleting a folder keeps its prompts: they move up
 * to the deleted folder's parent.
 *
 * Matching is delegated to the same searchPrompts the Find-a-Prompt browser
 * uses, so a filter typed here behaves the way search does everywhere else.
 * While a filter is typed the list is flat — a match buried in a folded folder
 * would otherwise be a match you cannot see.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import StarIcon from '@mui/icons-material/Star';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import FolderIcon from '@mui/icons-material/Folder';
import FolderOpenIcon from '@mui/icons-material/FolderOpen';
import CreateNewFolderIcon from '@mui/icons-material/CreateNewFolder';
import EditIcon from '@mui/icons-material/Edit';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import NorthWestIcon from '@mui/icons-material/NorthWest';
import DriveFileMoveIcon from '@mui/icons-material/DriveFileMove';
import ContextMenu, { useContextMenu, type ContextMenuItem } from '@/components/ContextMenu';
import { usePromptContext } from '@/contexts/PromptContext';
import { searchPrompts } from '@/domain/promptSearch';
import {
  buildPromptFolderTree,
  countPromptsInFolder,
  listPromptFolderChoices,
  type PromptFolderNode,
} from '@/domain/promptFolders';
import type { Prompt } from '@/types';
import CollapsibleSection from './CollapsibleSection';

/**
 * Its own MIME type, so the editor's drop targets — which read
 * application/json — ignore a prompt being filed, and these folders ignore a
 * component dragged out of the component tree.
 */
const DRAG_MIME = 'application/x-prompt-builder-library-item';
const INDENT = 14;

type DragItem = { kind: 'prompt' | 'folder'; id: string };

const readDragItem = (event: React.DragEvent): DragItem | null => {
  try {
    const parsed = JSON.parse(event.dataTransfer.getData(DRAG_MIME));
    return parsed && typeof parsed.id === 'string' ? parsed : null;
  } catch {
    return null;
  }
};

const isOurDrag = (event: React.DragEvent) => event.dataTransfer.types.includes(DRAG_MIME);

/** What a right-click landed on: a prompt, a folder, or the list's empty space. */
type MenuTarget = { kind: 'prompt' | 'folder'; id: string } | { kind: 'root' };

/** The one-line text field for naming a new folder, or renaming a folder or prompt. */
const FolderNameInput: React.FC<{
  initial: string;
  indent: number;
  onSubmit: (name: string) => void;
  onCancel: () => void;
  label?: string;
}> = ({ initial, indent, onSubmit, onCancel, label = 'Folder name' }) => {
  const [value, setValue] = useState(initial);
  const inputRef = useRef<HTMLInputElement>(null);
  // Enter submits and then blurs; without this the blur would submit again.
  const done = useRef(false);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const finish = (submit: boolean) => {
    if (done.current) return;
    done.current = true;
    if (submit && value.trim()) onSubmit(value.trim());
    else onCancel();
  };

  return (
    <li className="saved-folder-input" style={{ paddingLeft: indent }}>
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={event => setValue(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter') finish(true);
          else if (event.key === 'Escape') finish(false);
        }}
        onBlur={() => finish(true)}
        placeholder={`${label}...`}
        aria-label={label}
      />
    </li>
  );
};

const SavedPrompts: React.FC = () => {
  const {
    prompts,
    openPromptIds,
    activePromptId,
    openPrompt,
    deletePrompt,
    duplicatePrompt,
    updatePromptName,
    promptFolders,
    createPromptFolder,
    renamePromptFolder,
    togglePromptFolder,
    movePromptFolder,
    deletePromptFolder,
    movePromptToFolder,
  } = usePromptContext();
  const [query, setQuery] = useState('');
  /** Where a new folder is being named: a parent id, 'root', or nowhere. */
  const [addingFolderIn, setAddingFolderIn] = useState<string | null>(null);
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renamingPromptId, setRenamingPromptId] = useState<string | null>(null);
  const contextMenu = useContextMenu<MenuTarget>();
  /** The folder (or 'root') a drag is hovering over, for the highlight. */
  const [dropTarget, setDropTarget] = useState<string | null>(null);

  const isFiltering = query.trim() !== '';

  const matches = useMemo(
    () => searchPrompts(prompts, { filter: 'all', query, tag: null }),
    [prompts, query]
  );

  const tree = useMemo(
    () => buildPromptFolderTree(promptFolders, prompts),
    [promptFolders, prompts]
  );

  const folderNames = useMemo(
    () => new Map(promptFolders.map(folder => [folder.id, folder.name])),
    [promptFolders]
  );

  // Every folder node by id, for the menu, which is handed only an id.
  const folderNodes = useMemo(() => {
    const byId = new Map<string, PromptFolderNode>();
    const walk = (nodes: PromptFolderNode[]) =>
      nodes.forEach(node => {
        byId.set(node.id, node);
        walk(node.folders);
      });
    walk(tree.folders);
    return byId;
  }, [tree]);

  const confirmDelete = (event: React.MouseEvent | undefined, promptId: string, name: string) => {
    event?.stopPropagation();

    const message =
      `Delete "${name}"? This removes the prompt and any working values ` +
      'saved for it. This action cannot be undone.';

    if (window.confirm(message)) {
      deletePrompt(promptId);
    }
  };

  const confirmDeleteFolder = (event: React.MouseEvent | undefined, node: PromptFolderNode) => {
    event?.stopPropagation();

    const count = countPromptsInFolder(node);
    const where = node.parentId ? 'its parent folder' : 'the top level';
    const message =
      count > 0
        ? `Delete the folder "${node.name}"? The ${count === 1 ? 'prompt' : `${count} prompts`} ` +
          `inside will move to ${where}; no prompt is deleted.`
        : `Delete the folder "${node.name}"?`;

    if (window.confirm(message)) {
      deletePromptFolder(node.id);
    }
  };

  const submitNewFolder = (name: string) => {
    const parentId = addingFolderIn === 'root' ? null : addingFolderIn;
    setAddingFolderIn(null);
    createPromptFolder(name, parentId);
  };

  // --- Context menu ----------------------------------------------------------

  /** "Move Up a Level" and "Move to Folder", shared by prompts and folders. */
  const moveItems = (
    currentFolderId: string | null,
    move: (folderId: string | null) => void,
    /** For a folder: itself, so it and its subfolders are not offered. */
    exclude?: string
  ): ContextMenuItem[] => {
    const parentOfCurrent = currentFolderId
      ? (folderNodes.get(currentFolderId)?.parentId ?? null)
      : undefined;
    const upLabel =
      parentOfCurrent === undefined
        ? 'Move Up a Level'
        : `Move Up a Level (to ${
            parentOfCurrent === null
              ? 'top level'
              : (folderNames.get(parentOfCurrent) ?? 'parent folder')
          })`;

    const destinations: ContextMenuItem[] = [
      { label: 'Top level', disabled: currentFolderId === null, onSelect: () => move(null) },
      { separator: true },
      ...listPromptFolderChoices(promptFolders, exclude).map(choice => ({
        label: choice.name,
        depth: choice.depth,
        disabled: choice.id === currentFolderId,
        onSelect: () => move(choice.id),
      })),
    ];

    return [
      {
        label: upLabel,
        icon: <NorthWestIcon />,
        disabled: parentOfCurrent === undefined,
        onSelect: () => parentOfCurrent !== undefined && move(parentOfCurrent),
      },
      {
        label: 'Move to Folder',
        icon: <DriveFileMoveIcon />,
        // Only "Top level" and a separator means there is nowhere else to go.
        submenu: destinations.length > 2 || currentFolderId !== null ? destinations : [],
      },
    ];
  };

  const menuItems = (target: MenuTarget): ContextMenuItem[] => {
    const newFolder = (parentId: string | null): ContextMenuItem => ({
      label: parentId ? 'New Subfolder' : 'New Folder',
      icon: <CreateNewFolderIcon />,
      onSelect: () => {
        setQuery('');
        setAddingFolderIn(parentId ?? 'root');
      },
    });

    if (target.kind === 'root') return [newFolder(null)];

    if (target.kind === 'folder') {
      const node = folderNodes.get(target.id);
      if (!node) return [];
      return [
        newFolder(node.id),
        {
          label: 'Rename',
          icon: <EditIcon />,
          onSelect: () => {
            setQuery('');
            setRenamingFolderId(node.id);
          },
        },
        { separator: true },
        ...moveItems(node.parentId, parentId => movePromptFolder(node.id, parentId), node.id),
        { separator: true },
        {
          label: 'Delete Folder',
          icon: <DeleteOutlineIcon />,
          danger: true,
          onSelect: () => confirmDeleteFolder(undefined, node),
        },
      ];
    }

    const prompt = prompts.find(item => item.id === target.id);
    if (!prompt) return [];
    const isOpen = openPromptIds.includes(prompt.id);

    return [
      {
        label: isOpen ? 'Go to Prompt' : 'Open',
        icon: <OpenInNewIcon />,
        onSelect: () => openPrompt(prompt.id),
      },
      { label: 'Rename', icon: <EditIcon />, onSelect: () => setRenamingPromptId(prompt.id) },
      {
        label: 'Duplicate',
        icon: <ContentCopyIcon />,
        // The context reports a failure itself; nothing more to do here.
        onSelect: () => void duplicatePrompt(prompt.id).catch(() => undefined),
      },
      { separator: true },
      ...moveItems(prompt.folderId ?? null, folderId => movePromptToFolder(prompt.id, folderId)),
      { separator: true },
      {
        label: 'Delete Prompt',
        icon: <DeleteOutlineIcon />,
        danger: true,
        onSelect: () => confirmDelete(undefined, prompt.id, prompt.name),
      },
    ];
  };

  const menuLabel = (target: MenuTarget): string => {
    if (target.kind === 'root') return 'Saved Prompts actions';
    const name =
      target.kind === 'folder'
        ? folderNames.get(target.id)
        : prompts.find(item => item.id === target.id)?.name;
    return `Actions for ${name ?? 'item'}`;
  };

  // --- Drag and drop ---------------------------------------------------------

  const startDrag = (event: React.DragEvent, item: DragItem) => {
    event.stopPropagation();
    event.dataTransfer.setData(DRAG_MIME, JSON.stringify(item));
    event.dataTransfer.effectAllowed = 'move';
  };

  const dragOver = (event: React.DragEvent, target: string) => {
    if (!isOurDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'move';
    if (dropTarget !== target) setDropTarget(target);
  };

  const drop = (event: React.DragEvent, folderId: string | null) => {
    if (!isOurDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    setDropTarget(null);

    const item = readDragItem(event);
    if (!item) return;

    if (item.kind === 'prompt') {
      movePromptToFolder(item.id, folderId);
    } else if (item.id !== folderId) {
      // movePromptFolder refuses a move into the folder's own subtree.
      movePromptFolder(item.id, folderId);
    }
  };

  // --- Rows ------------------------------------------------------------------

  const renderPrompt = (prompt: Prompt, level: number, folderHint?: string) => {
    if (renamingPromptId === prompt.id) {
      return (
        <FolderNameInput
          key={prompt.id}
          initial={prompt.name}
          indent={level * INDENT}
          label="Prompt name"
          onSubmit={name => {
            setRenamingPromptId(null);
            if (name !== prompt.name) updatePromptName(prompt.id, name);
          }}
          onCancel={() => setRenamingPromptId(null)}
        />
      );
    }

    const isOpen = openPromptIds.includes(prompt.id);
    const isActive = prompt.id === activePromptId;

    return (
      <li
        key={prompt.id}
        className={`saved-prompt${isOpen ? ' is-open' : ''}${isActive ? ' is-active' : ''}`}
        style={level > 0 ? { paddingLeft: level * INDENT } : undefined}
        draggable={!isFiltering}
        onDragStart={event => startDrag(event, { kind: 'prompt', id: prompt.id })}
        onDragEnd={() => setDropTarget(null)}
        onContextMenu={event => contextMenu.open(event, { kind: 'prompt', id: prompt.id })}
      >
        <button
          type="button"
          className="saved-prompt-open"
          onClick={() => openPrompt(prompt.id)}
          title={isOpen ? `Go to ${prompt.name}` : `Open ${prompt.name}`}
        >
          {/* Says which prompts are already in the tab strip, so opening
              one is not a guess about whether it is there. */}
          <span className="saved-prompt-open-mark" aria-hidden="true">
            {isOpen ? '●' : ''}
          </span>
          {prompt.isFavourite && (
            <StarIcon sx={{ fontSize: 14 }} className="saved-prompt-star" titleAccess="Favourite" />
          )}
          <span className="saved-prompt-name">{prompt.name}</span>
          {folderHint && <span className="saved-prompt-folder-hint">{folderHint}</span>}
        </button>

        <div className="saved-prompt-actions">
          <button
            type="button"
            className="action-btn delete-btn"
            onClick={event => confirmDelete(event, prompt.id, prompt.name)}
            title="Delete Prompt"
            aria-label={`Delete ${prompt.name}`}
          >
            <DeleteOutlineIcon fontSize="small" />
          </button>
        </div>
      </li>
    );
  };

  const renderFolder = (node: PromptFolderNode, level: number): React.ReactNode => {
    const childIndent = (level + 1) * INDENT;

    return (
      <React.Fragment key={node.id}>
        {renamingFolderId === node.id ? (
          <FolderNameInput
            initial={node.name}
            indent={level * INDENT}
            onSubmit={name => {
              setRenamingFolderId(null);
              renamePromptFolder(node.id, name);
            }}
            onCancel={() => setRenamingFolderId(null)}
          />
        ) : (
          <li
            className={`saved-folder${dropTarget === node.id ? ' is-drop-target' : ''}`}
            style={level > 0 ? { paddingLeft: level * INDENT } : undefined}
            draggable
            onDragStart={event => startDrag(event, { kind: 'folder', id: node.id })}
            onDragEnd={() => setDropTarget(null)}
            onDragOver={event => dragOver(event, node.id)}
            onDragLeave={() => setDropTarget(current => (current === node.id ? null : current))}
            onDrop={event => drop(event, node.id)}
            onContextMenu={event => contextMenu.open(event, { kind: 'folder', id: node.id })}
          >
            <button
              type="button"
              className="saved-folder-toggle"
              onClick={() => togglePromptFolder(node.id)}
              onDoubleClick={() => setRenamingFolderId(node.id)}
              aria-expanded={node.expanded}
              title={node.name}
            >
              {node.expanded ? (
                <FolderOpenIcon sx={{ fontSize: 16 }} />
              ) : (
                <FolderIcon sx={{ fontSize: 16 }} />
              )}
              <span className="saved-folder-name">{node.name}</span>
              <span className="saved-folder-count">{countPromptsInFolder(node)}</span>
            </button>

            <div className="saved-prompt-actions">
              <button
                type="button"
                className="action-btn"
                onClick={() => setAddingFolderIn(node.id)}
                title="New Subfolder"
                aria-label={`New folder in ${node.name}`}
              >
                <CreateNewFolderIcon sx={{ fontSize: 16 }} />
              </button>
              <button
                type="button"
                className="action-btn"
                onClick={() => setRenamingFolderId(node.id)}
                title="Rename Folder"
                aria-label={`Rename ${node.name}`}
              >
                <EditIcon sx={{ fontSize: 16 }} />
              </button>
              <button
                type="button"
                className="action-btn delete-btn"
                onClick={event => confirmDeleteFolder(event, node)}
                title="Delete Folder"
                aria-label={`Delete folder ${node.name}`}
              >
                <DeleteOutlineIcon fontSize="small" />
              </button>
            </div>
          </li>
        )}

        {/* A subfolder being named shows inside its parent, so the parent is
            opened for it — the context does the same once it is created. */}
        {(node.expanded || addingFolderIn === node.id) && (
          <>
            {addingFolderIn === node.id && (
              <FolderNameInput
                initial=""
                indent={childIndent}
                onSubmit={submitNewFolder}
                onCancel={() => setAddingFolderIn(null)}
              />
            )}
            {node.folders.map(child => renderFolder(child, level + 1))}
            {node.prompts.map(prompt => renderPrompt(prompt, level + 1))}
          </>
        )}
      </React.Fragment>
    );
  };

  return (
    // Open by default: this is the list a session is spent reaching into, so
    // folding it away should be a choice rather than the starting point.
    <CollapsibleSection title="Saved Prompts" className="saved-prompts" defaultOpen>
      <div className="saved-prompts-filter">
        <input
          type="text"
          value={query}
          onChange={event => setQuery(event.target.value)}
          placeholder="Filter prompts"
          aria-label="Filter saved prompts"
        />
        <button
          type="button"
          className="saved-prompts-new-folder"
          onClick={() => {
            setQuery('');
            setAddingFolderIn('root');
          }}
          title="New Folder"
          aria-label="New folder"
        >
          <CreateNewFolderIcon fontSize="small" />
        </button>
      </div>

      <ul
        className={`saved-prompts-list${dropTarget === 'root' ? ' is-drop-target' : ''}`}
        // Dropping anywhere that is not a folder files the item at the top level.
        onDragOver={event => dragOver(event, 'root')}
        onDragLeave={event => {
          if (!event.currentTarget.contains(event.relatedTarget as Node)) setDropTarget(null);
        }}
        onDrop={event => drop(event, null)}
        onContextMenu={event => contextMenu.open(event, { kind: 'root' })}
      >
        {isFiltering ? (
          matches.map(({ prompt }) =>
            renderPrompt(prompt, 0, prompt.folderId ? folderNames.get(prompt.folderId) : undefined)
          )
        ) : (
          <>
            {addingFolderIn === 'root' && (
              <FolderNameInput
                initial=""
                indent={0}
                onSubmit={submitNewFolder}
                onCancel={() => setAddingFolderIn(null)}
              />
            )}
            {tree.folders.map(node => renderFolder(node, 0))}
            {tree.prompts.map(prompt => renderPrompt(prompt, 0))}
          </>
        )}
      </ul>

      {(isFiltering ? matches.length === 0 : prompts.length === 0) && (
        <p className="saved-prompts-empty">
          {prompts.length === 0 ? 'No prompts saved yet.' : 'No prompt matches that.'}
        </p>
      )}
      {contextMenu.menu && (
        <ContextMenu
          x={contextMenu.menu.x}
          y={contextMenu.menu.y}
          items={menuItems(contextMenu.menu.target)}
          onClose={contextMenu.close}
          label={menuLabel(contextMenu.menu.target)}
        />
      )}
    </CollapsibleSection>
  );
};

export default SavedPrompts;
