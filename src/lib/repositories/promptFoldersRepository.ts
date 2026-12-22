/**
 * Prompt folders repository
 *
 * Owns the prompt_folders table: the folders Saved Prompts groups prompts into.
 * The one rule worth knowing is that removing a folder never removes a prompt —
 * whatever was filed inside moves up to the deleted folder's parent.
 */

import { v4 as uuidv4 } from 'uuid';
import { db, runInTransaction } from '@/lib/db';
import type { PromptFolder } from '@/types';

type PromptFolderRow = {
  id: string;
  parent_id: string | null;
  name: string;
  is_expanded: number;
  sort_order: number;
};

const toPromptFolder = (row: PromptFolderRow): PromptFolder => ({
  id: row.id,
  parentId: row.parent_id,
  name: row.name,
  expanded: row.is_expanded === 1,
  sortOrder: row.sort_order,
});

const SELECT_COLUMNS = 'SELECT id, parent_id, name, is_expanded, sort_order FROM prompt_folders';

/** Every folder, flat, in sibling order. */
export const listPromptFolders = (): PromptFolder[] =>
  (
    db
      .prepare(`${SELECT_COLUMNS} ORDER BY sort_order, name COLLATE NOCASE, created_at`)
      .all() as PromptFolderRow[]
  ).map(toPromptFolder);

export const getPromptFolder = (id: string): PromptFolder | undefined => {
  const row = db.prepare(`${SELECT_COLUMNS} WHERE id = ?`).get(id) as PromptFolderRow | undefined;
  return row ? toPromptFolder(row) : undefined;
};

export const promptFolderExists = (id: string): boolean =>
  db.prepare('SELECT id FROM prompt_folders WHERE id = ?').get(id) !== undefined;

/** The folder and every folder beneath it. */
const subtreeIds = (id: string): string[] =>
  (
    db
      .prepare(
        `WITH RECURSIVE subtree(id) AS (
            SELECT id FROM prompt_folders WHERE id = ?
            UNION ALL
            SELECT child.id FROM prompt_folders child JOIN subtree ON child.parent_id = subtree.id
         )
         SELECT id FROM subtree`
      )
      .all(id) as { id: string }[]
  ).map(row => row.id);

/**
 * Whether filing `folderId` under `parentId` would put a folder inside itself
 * @returns True when the move would make a cycle
 */
export const wouldCreateCycle = (folderId: string, parentId: string | null): boolean =>
  parentId !== null && subtreeIds(folderId).includes(parentId);

/**
 * Creates a folder at the end of its siblings
 * @param name - Already trimmed and non-empty
 * @param parentId - Null for a top-level folder; must exist otherwise
 */
export const createPromptFolder = (name: string, parentId: string | null): PromptFolder => {
  const id = uuidv4();
  const now = new Date().toISOString();
  const { next } = db
    .prepare(
      'SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM prompt_folders WHERE parent_id IS ?'
    )
    .get(parentId) as { next: number };

  db.prepare(
    `INSERT INTO prompt_folders (id, parent_id, name, is_expanded, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, 1, ?, ?, ?)`
  ).run(id, parentId, name, next, now, now);

  return getPromptFolder(id)!;
};

/**
 * Renames, moves or folds a folder
 * @returns The folder as stored, or undefined when there is no such id
 */
export const updatePromptFolder = (
  id: string,
  changes: { name?: string; parentId?: string | null; expanded?: boolean }
): PromptFolder | undefined => {
  const current = getPromptFolder(id);
  if (!current) return undefined;

  db.prepare(
    `UPDATE prompt_folders SET name = ?, parent_id = ?, is_expanded = ?, updated_at = ? WHERE id = ?`
  ).run(
    changes.name ?? current.name,
    changes.parentId === undefined ? current.parentId : changes.parentId,
    (changes.expanded ?? current.expanded) ? 1 : 0,
    new Date().toISOString(),
    id
  );

  return getPromptFolder(id);
};

/**
 * Deletes a folder and the folders inside it, keeping every prompt
 *
 * Prompts filed anywhere in the deleted subtree move to the deleted folder's
 * parent, so they stay roughly where they were rather than all landing at the
 * top. Done explicitly rather than through ON DELETE SET NULL, which would
 * unfile them completely and only works with the foreign_keys pragma on.
 *
 * @returns Where the prompts went, or undefined when there is no such folder
 */
export const deletePromptFolder = (
  id: string
): { removedFolderIds: string[]; promptsMovedTo: string | null } | undefined => {
  const folder = getPromptFolder(id);
  if (!folder) return undefined;

  return runInTransaction(() => {
    const removed = subtreeIds(id);
    const placeholders = removed.map(() => '?').join(', ');

    db.prepare(`UPDATE prompts SET folder_id = ? WHERE folder_id IN (${placeholders})`).run(
      folder.parentId,
      ...removed
    );
    db.prepare(`DELETE FROM prompt_folders WHERE id IN (${placeholders})`).run(...removed);

    return { removedFolderIds: removed, promptsMovedTo: folder.parentId };
  });
};
