/**
 * Prompts repository
 *
 * Every SQL statement that touches the prompts table lives here, so the routes
 * deal in prompts rather than in columns and JSON blobs, and a schema change
 * has one place to land.
 */

import { v4 as uuidv4 } from 'uuid';
import { db } from '@/lib/db';
import { toPrompt, type PromptRow } from '@/lib/promptRows';
import { recordRevision } from '@/lib/repositories/revisionsRepository';
import type { Prompt, StoredSection } from '@/types';

/** A prompt as the API returns it, with the row's timestamps. */
export type StoredPrompt = Prompt & { created_at?: string; updated_at?: string };

const SELECT_COLUMNS = `
    SELECT id, name, sections, COALESCE(variables, '{}') as variables, num,
           description, is_favourite, tags, last_used_at, folder_id, created_at, updated_at
    FROM prompts
`;

export type CreatePromptInput = {
  name: string;
  description?: string;
  isFavourite?: boolean;
  tags?: string[];
  folderId?: string | null;
  sections?: StoredSection[];
  variables?: Record<string, string>;
  num?: number | null;
};

export type UpdatePromptInput = {
  name?: string;
  description?: string;
  isFavourite?: boolean;
  tags?: string[];
  lastUsedAt?: string | null;
  folderId?: string | null;
  sections?: StoredSection[];
  variables?: Record<string, string>;
  num?: number | null;
};

/**
 * A folder id the prompt can actually be filed under
 *
 * A folder can be deleted while a client still holds prompts that point at it,
 * and the next autosave would send that stale id back. Refusing the save would
 * throw away the edit that triggered it, so an unknown folder files the prompt
 * at the top level instead — which is where deleting the folder put it anyway.
 */
const resolveFolderId = (folderId: string | null | undefined): string | null => {
  if (!folderId) return null;
  const exists = db.prepare('SELECT id FROM prompt_folders WHERE id = ?').get(folderId);
  return exists ? folderId : null;
};

/**
 * Every prompt, in the order the tabs should show them
 *
 * num is nullable and SQLite sorts nulls first, so unnumbered prompts are
 * pushed to the end explicitly; the remaining keys make the order total, and
 * therefore stable across reloads.
 */
export const listPrompts = (): StoredPrompt[] => {
  const rows = db
    .prepare(`${SELECT_COLUMNS} ORDER BY num IS NULL, num, created_at, id`)
    .all() as PromptRow[];

  return rows.map(toPrompt);
};

/** One prompt, or undefined when there is no such id. */
export const getPrompt = (id: string): StoredPrompt | undefined => {
  const row = db.prepare(`${SELECT_COLUMNS} WHERE id = ?`).get(id) as PromptRow | undefined;
  return row ? toPrompt(row) : undefined;
};

export const promptExists = (id: string): boolean =>
  db.prepare('SELECT id FROM prompts WHERE id = ?').get(id) !== undefined;

/**
 * Stores a new prompt
 * @returns The prompt as stored, so the caller returns what is really there
 */
export const createPrompt = (input: CreatePromptInput): StoredPrompt | undefined => {
  const id = uuidv4();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO prompts (id, name, description, is_favourite, tags, folder_id, sections, variables, num, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.name,
    input.description ?? '',
    input.isFavourite ? 1 : 0,
    JSON.stringify(input.tags ?? []),
    resolveFolderId(input.folderId),
    JSON.stringify(input.sections ?? []),
    JSON.stringify(input.variables ?? {}),
    input.num ?? null,
    now,
    now
  );

  return getPrompt(id);
};

/**
 * Applies a partial update, leaving untouched fields as they are
 * @returns The updated prompt, or undefined if the id is unknown
 */
export const updatePrompt = (id: string, input: UpdatePromptInput): StoredPrompt | undefined => {
  const current = db
    .prepare(
      `SELECT name, description, is_favourite, tags, last_used_at, folder_id, sections,
              COALESCE(variables, '{}') as variables, num
         FROM prompts WHERE id = ?`
    )
    .get(id) as
    | {
        name: string;
        description: string;
        is_favourite: number;
        tags: string;
        last_used_at: string | null;
        folder_id: string | null;
        sections: string;
        variables: string;
        num: number | null;
      }
    | undefined;

  if (!current) return undefined;

  // A change to the source leaves the previous version recoverable. Metadata
  // and the last-used stamp are not the source, so they alone do not.
  const changesSource =
    (input.sections !== undefined && JSON.stringify(input.sections) !== current.sections) ||
    (input.name !== undefined && input.name !== current.name);

  if (changesSource) {
    recordRevision('prompt', id, { name: current.name, body: current.sections });
  }

  db.prepare(
    `UPDATE prompts SET name = ?, description = ?, is_favourite = ?, tags = ?, last_used_at = ?,
       folder_id = ?, sections = ?, variables = ?, num = ?, updated_at = ? WHERE id = ?`
  ).run(
    input.name ?? current.name,
    input.description ?? current.description,
    // A partial update leaves the flag alone; only an explicit boolean moves it.
    input.isFavourite === undefined ? current.is_favourite : input.isFavourite ? 1 : 0,
    input.tags ? JSON.stringify(input.tags) : current.tags,
    input.lastUsedAt === undefined ? current.last_used_at : input.lastUsedAt,
    input.folderId === undefined ? current.folder_id : resolveFolderId(input.folderId),
    input.sections ? JSON.stringify(input.sections) : current.sections,
    input.variables ? JSON.stringify(input.variables) : current.variables,
    input.num ?? current.num,
    new Date().toISOString(),
    id
  );

  return getPrompt(id);
};

/**
 * Deletes a prompt, clearing it from app_config first
 * @returns Whether a row was removed
 */
export const deletePrompt = (id: string): boolean => {
  const remove = db.transaction(() => {
    const config = db.prepare('SELECT active_prompt_id FROM app_config WHERE id = 1').get() as
      { active_prompt_id?: string | null } | undefined;

    // app_config.active_prompt_id is ON DELETE SET NULL, but clearing it here
    // keeps the behaviour whether or not the pragma is on.
    if (config?.active_prompt_id === id) {
      db.prepare('UPDATE app_config SET active_prompt_id = NULL, updated_at = ? WHERE id = 1').run(
        new Date().toISOString()
      );
    }

    return db.prepare('DELETE FROM prompts WHERE id = ?').run(id).changes > 0;
  });

  return remove();
};

/** The prompt of that name, for the ingest route's upsert-by-name. */
export const findPromptByName = (name: string): { id: string } | undefined =>
  db.prepare('SELECT id FROM prompts WHERE name = ?').get(name) as { id: string } | undefined;

/** The next free ordering position. */
export const nextPromptNumber = (): number =>
  (
    db.prepare('SELECT COALESCE(MAX(num), 0) + 1 AS next_num FROM prompts').get() as {
      next_num: number;
    }
  ).next_num;

/**
 * Replaces a prompt's sections, or creates it when the name is new
 * @returns The prompt id and whether it was created
 */
export const upsertPromptByName = (
  name: string,
  sections: StoredSection[]
): { id: string; created: boolean } => {
  const now = new Date().toISOString();
  const existing = findPromptByName(name);

  if (existing) {
    // variables stays empty: values entered for a use live in the prompt's
    // workspace, not on the prompt.
    db.prepare('UPDATE prompts SET sections = ?, variables = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(sections),
      '{}',
      now,
      existing.id
    );
    return { id: existing.id, created: false };
  }

  const id = uuidv4();
  db.prepare(
    'INSERT INTO prompts (id, name, sections, variables, num, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(id, name, JSON.stringify(sections), '{}', nextPromptNumber(), now, now);

  return { id, created: true };
};
