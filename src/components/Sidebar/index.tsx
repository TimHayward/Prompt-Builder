'use client';

/**
 * Sidebar component
 * Contains the tree view of folders and components
 */

import React, { useRef, useState } from 'react';
import { TreeNode, FolderType, ComponentType } from '@/types';
import { useTreeContext } from '@/contexts/TreeContext';
import { useAppContext } from '@/contexts/AppContext';
import TreeView from './TreeView';
import FileControls from './FileControls';
import SavedPrompts from './SavedPrompts';
import FrameworkEditor from './FrameworkEditor';
import CollapsibleSection from './CollapsibleSection';
import './SideBar.scss';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import EditIcon from '@mui/icons-material/Edit';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import CreateNewFolderIcon from '@mui/icons-material/CreateNewFolder';
import NoteAddIcon from '@mui/icons-material/NoteAdd';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import NorthWestIcon from '@mui/icons-material/NorthWest';
import DriveFileMoveIcon from '@mui/icons-material/DriveFileMove';
import ContextMenu, { useContextMenu, type ContextMenuItem } from '@/components/ContextMenu';
import {
  findNodeById,
  findParentId,
  isDescendant,
  listFolders,
  parentDestination,
} from '@/utils/treeUtils';

const Sidebar: React.FC = () => {
  const {
    treeData,
    selectedNode,
    setSelectedNode,
    setComponentBeingEdited,
    setComponentModalOpen,
    handleAddFolder,
    handleDeleteNode,
    handleToggleFolderExpand,
    handleMoveNodeUp,
    handleMoveNodeDown,
    handleMoveNodeTo,
    handleRenameFolder,
  } = useTreeContext();
  const { setImportPromptPayload } = useAppContext();

  const [isAddingFolder, setIsAddingFolder] = useState<string | null>(null);
  const [newFolderName, setNewFolderName] = useState('');
  const newFolderInputRef = useRef<HTMLInputElement>(null);
  const mdInputRef = useRef<HTMLInputElement>(null);
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const contextMenu = useContextMenu<TreeNode>();

  // Read a picked .md file and hand it to the import modal
  const handleMdFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      setImportPromptPayload({ filename: file.name, content });
    } catch (err) {
      console.error('Failed to read markdown file:', err);
      alert('Failed to read the selected file.');
    } finally {
      if (mdInputRef.current) mdInputRef.current.value = '';
    }
  };

  // Focus input when adding a new folder
  React.useEffect(() => {
    if (isAddingFolder !== null && newFolderInputRef.current) {
      newFolderInputRef.current.focus();
    }
  }, [isAddingFolder]);

  // Start adding a new folder
  const startAddFolder = (folderId: string) => {
    setIsAddingFolder(folderId);
    setNewFolderName('');
  };

  // Submit a new folder
  const submitNewFolder = () => {
    if (!newFolderName.trim() || isAddingFolder === null) {
      setIsAddingFolder(null);
      return;
    }

    handleAddFolder(isAddingFolder, newFolderName.trim());
    setIsAddingFolder(null);
    setNewFolderName('');
  };

  // Handle keyboard events when adding a folder
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      submitNewFolder();
    } else if (e.key === 'Escape') {
      setIsAddingFolder(null);
    }
  };

  // Open the component modal for adding a new component
  const openAddComponentModal = (folderId: string) => {
    setComponentBeingEdited(null);
    const parentFolder =
      treeData.find(f => f.id === folderId) ||
      (treeData[0]?.children.find(c => c.id === folderId && c.type === 'folder') as FolderType);
    const nodeToSelect: FolderType | null = parentFolder
      ? parentFolder
      : (findNodeInTree(treeData, folderId) as FolderType | null);

    if (nodeToSelect && nodeToSelect.type === 'folder') {
      setSelectedNode(nodeToSelect);
    } else {
      setSelectedNode({
        id: folderId,
        type: 'folder',
        name: 'Unknown Folder',
        children: [],
        expanded: false,
      });
    }
    setComponentModalOpen(true);
  };

  // Helper function to find a node in the tree (can be moved to utils if used elsewhere)
  const findNodeInTree = (nodes: TreeNode[], id: string): TreeNode | null => {
    for (const node of nodes) {
      if (node.id === id) return node;
      if (node.type === 'folder' && node.children) {
        const found = findNodeInTree(node.children, id);
        if (found) return found;
      }
    }
    return null;
  };

  // Open the component modal for editing an existing component
  const openEditComponentModal = (component: TreeNode) => {
    if (component.type === 'component') {
      setComponentBeingEdited(component as ComponentType);
      setComponentModalOpen(true);
    }
  };

  const confirmDeleteNode = (node: TreeNode) => {
    const message =
      node.type === 'folder'
        ? `Are you sure you want to delete the folder "${node.name}" and all its contents? This action cannot be undone.`
        : `Are you sure you want to delete the component "${node.name}"? This action cannot be undone.`;

    if (window.confirm(message)) {
      handleDeleteNode(node.id);
    }
  };

  /** The right-click menu for a component or a component folder. */
  const componentMenuItems = (node: TreeNode): ContextMenuItem[] => {
    const isFolder = node.type === 'folder';
    const currentParentId = findParentId(treeData, node.id);
    const upDestination = parentDestination(treeData, node.id);
    const upLabel =
      upDestination === undefined
        ? 'Move Up a Level'
        : `Move Up a Level (to ${
            upDestination === null
              ? 'top level'
              : (findNodeById(treeData, upDestination)?.name ?? 'parent')
          })`;

    // A folder cannot go inside itself or anything it contains.
    const destinations: ContextMenuItem[] = listFolders(treeData)
      .filter(folder => {
        if (folder.id === node.id) return false;
        if (!isFolder) return true;
        const candidate = findNodeById(treeData, folder.id);
        return !(candidate && isDescendant(candidate, node as FolderType));
      })
      .map(folder => ({
        label: folder.name,
        depth: folder.depth,
        disabled: folder.id === currentParentId,
        onSelect: () => handleMoveNodeTo(node.id, folder.id),
      }));

    // Only a folder may sit at the top level of the library.
    if (isFolder) {
      destinations.unshift(
        {
          label: 'Top level',
          disabled: currentParentId === null,
          onSelect: () => handleMoveNodeTo(node.id, null),
        },
        { separator: true }
      );
    }

    const creating: ContextMenuItem[] = isFolder
      ? [
          {
            label: 'New Component…',
            icon: <NoteAddIcon />,
            onSelect: () => openAddComponentModal(node.id),
          },
          {
            label: 'New Subfolder',
            icon: <CreateNewFolderIcon />,
            onSelect: () => {
              if (!(node as FolderType).expanded) handleToggleFolderExpand(node.id);
              startAddFolder(node.id);
            },
          },
          { label: 'Rename', icon: <EditIcon />, onSelect: () => setRenamingFolderId(node.id) },
        ]
      : [
          {
            label: 'Edit Component…',
            icon: <EditIcon />,
            onSelect: () => openEditComponentModal(node),
          },
        ];

    return [
      ...creating,
      { separator: true },
      { label: 'Move Up', icon: <ArrowUpwardIcon />, onSelect: () => handleMoveNodeUp(node.id) },
      {
        label: 'Move Down',
        icon: <ArrowDownwardIcon />,
        onSelect: () => handleMoveNodeDown(node.id),
      },
      { separator: true },
      {
        label: upLabel,
        icon: <NorthWestIcon />,
        disabled: upDestination === undefined,
        onSelect: () => upDestination !== undefined && handleMoveNodeTo(node.id, upDestination),
      },
      { label: 'Move to Folder', icon: <DriveFileMoveIcon />, submenu: destinations },
      { separator: true },
      {
        label: isFolder ? 'Delete Folder' : 'Delete Component',
        icon: <DeleteOutlineIcon />,
        danger: true,
        onSelect: () => confirmDeleteNode(node),
      },
    ];
  };

  return (
    <div id="side-bar">
      <header>
        <h2>Library</h2>
        <button className="library-options">
          <MoreVertIcon fontSize="inherit" />
        </button>
      </header>

      {/* Ordered by how often each is reached for: prompts every session,
          components while building one, frameworks rarely. */}
      <SavedPrompts />

      {/* Importing sits at the foot of this section rather than above every
          section, because what it produces is prompt components. */}
      <CollapsibleSection title="Prompt Components" className="components-section" defaultOpen>
        <div className="tree-container">
          <TreeView
            treeData={treeData}
            selectedNode={selectedNode}
            setSelectedNode={setSelectedNode}
            isAddingFolder={isAddingFolder}
            newFolderName={newFolderName}
            setNewFolderName={setNewFolderName}
            newFolderInputRef={newFolderInputRef as React.RefObject<HTMLInputElement>} // Corrected type assertion
            handleKeyDown={handleKeyDown}
            submitNewFolder={submitNewFolder}
            startAddFolder={startAddFolder}
            openAddComponentModal={openAddComponentModal}
            openEditComponentModal={openEditComponentModal}
            handleDeleteNode={handleDeleteNode}
            handleToggleFolderExpand={handleToggleFolderExpand}
            handleMoveNodeUp={handleMoveNodeUp}
            handleMoveNodeDown={handleMoveNodeDown}
            onNodeContextMenu={contextMenu.open}
            renamingFolderId={renamingFolderId}
            onRenameFolderDone={(folderId, name) => {
              setRenamingFolderId(null);
              if (name !== null) handleRenameFolder(folderId, name);
            }}
          />
        </div>

        {contextMenu.menu && (
          <ContextMenu
            x={contextMenu.menu.x}
            y={contextMenu.menu.y}
            // Rebuilt from the live tree, not the node as it was when clicked.
            items={componentMenuItems(
              findNodeById(treeData, contextMenu.menu.target.id) ?? contextMenu.menu.target
            )}
            onClose={contextMenu.close}
            label={`Actions for ${contextMenu.menu.target.name}`}
          />
        )}

        <div className="import-controls">
          <input
            type="file"
            accept=".md,.markdown"
            ref={mdInputRef}
            style={{ display: 'none' }}
            onChange={handleMdFileChange}
          />
          <button
            className="import-prompt-btn"
            onClick={() => mdInputRef.current?.click()}
            title="Import a Markdown file as prompt components"
          >
            <UploadFileIcon fontSize="inherit" />
            <span>Import Prompt Component</span>
          </button>
        </div>
      </CollapsibleSection>

      <FrameworkEditor />
      <FileControls />
    </div>
  );
};

export default Sidebar;
