/**
 * Saved Prompts folders
 *
 * Folders arrive flat — an id, a parent and a sibling position — and prompts
 * name the folder they are filed in. This turns the two into the tree the
 * sidebar draws, and answers the questions a move has to ask first.
 */

import type { Prompt, PromptFolder } from '@/types';

/** A folder with what sits inside it, ready to draw. */
export type PromptFolderNode = PromptFolder & {
  folders: PromptFolderNode[];
  prompts: Prompt[];
};

/** The top level of Saved Prompts: folders first, then unfiled prompts. */
export type PromptFolderTree = {
  folders: PromptFolderNode[];
  prompts: Prompt[];
};

/**
 * Builds the folder tree
 *
 * A folder whose parent is unknown is shown at the top level, and a prompt
 * filed in an unknown folder is shown unfiled, so nothing in the library can
 * become unreachable because a reference went stale.
 *
 * @param folders - Flat, in sibling order
 * @param prompts - In the order the library lists them
 */
export const buildPromptFolderTree = (
  folders: PromptFolder[],
  prompts: Prompt[]
): PromptFolderTree => {
  const nodes = new Map<string, PromptFolderNode>(
    folders.map(folder => [folder.id, { ...folder, folders: [], prompts: [] }])
  );
  const root: PromptFolderTree = { folders: [], prompts: [] };

  const sorted = [...folders].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)
  );

  sorted.forEach(folder => {
    const node = nodes.get(folder.id)!;
    const parent = folder.parentId ? nodes.get(folder.parentId) : undefined;
    // A parent that is itself inside this folder would make a loop nothing
    // could reach; treating it as top-level keeps it visible.
    if (parent && !isWithin(folders, parent.id, folder.id)) {
      parent.folders.push(node);
    } else {
      root.folders.push(node);
    }
  });

  prompts.forEach(prompt => {
    const folder = prompt.folderId ? nodes.get(prompt.folderId) : undefined;
    (folder ? folder.prompts : root.prompts).push(prompt);
  });

  return root;
};

/**
 * Whether `folderId` is `ancestorId` or sits somewhere beneath it
 * @param folders - Every folder, flat
 */
export const isWithin = (
  folders: PromptFolder[],
  folderId: string,
  ancestorId: string
): boolean => {
  const byId = new Map(folders.map(folder => [folder.id, folder]));
  const seen = new Set<string>();
  let current: string | null = folderId;

  while (current !== null && !seen.has(current)) {
    if (current === ancestorId) return true;
    seen.add(current);
    current = byId.get(current)?.parentId ?? null;
  }

  return false;
};

/**
 * The folder and every folder beneath it
 * @param folders - Every folder, flat
 */
export const folderSubtreeIds = (folders: PromptFolder[], folderId: string): string[] =>
  folders.filter(folder => isWithin(folders, folder.id, folderId)).map(folder => folder.id);

/** How many prompts sit in a folder, its subfolders included. */
export const countPromptsInFolder = (node: PromptFolderNode): number =>
  node.prompts.length + node.folders.reduce((sum, child) => sum + countPromptsInFolder(child), 0);

/** A folder as a "Move to Folder" list shows it: in tree order, with its depth. */
export type PromptFolderChoice = { id: string; name: string; depth: number };

/**
 * Every folder in the order the sidebar draws them, parents before children
 * @param folders - Every folder, flat
 * @param exclude - A folder to leave out along with everything inside it, as
 *   when listing where that folder itself could move
 */
export const listPromptFolderChoices = (
  folders: PromptFolder[],
  exclude?: string
): PromptFolderChoice[] => {
  const walk = (nodes: PromptFolderNode[], depth: number): PromptFolderChoice[] =>
    nodes.flatMap(node =>
      node.id === exclude
        ? []
        : [{ id: node.id, name: node.name, depth }, ...walk(node.folders, depth + 1)]
    );

  return walk(buildPromptFolderTree(folders, []).folders, 0);
};
