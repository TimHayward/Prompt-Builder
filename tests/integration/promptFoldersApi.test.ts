// @vitest-environment node
/**
 * Saved Prompts folders against a real database.
 *
 * The rule that matters most: a folder is a way of grouping prompts, never a
 * container that takes them with it. Deleting one keeps every prompt inside.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, callWithParams, useTemporaryDatabase } from './apiHarness';
import type { Prompt, PromptFolder } from '@/types';

const temp = useTemporaryDatabase();

let folders: typeof import('@/app/api/prompt-folders/route');
let folder: typeof import('@/app/api/prompt-folders/[id]/route');
let prompts: typeof import('@/app/api/prompts/route');
let prompt: typeof import('@/app/api/prompts/[id]/route');

beforeAll(async () => {
  folders = await import('@/app/api/prompt-folders/route');
  folder = await import('@/app/api/prompt-folders/[id]/route');
  prompts = await import('@/app/api/prompts/route');
  prompt = await import('@/app/api/prompts/[id]/route');
  await temp.assertIsolated();
}, 30000);

afterAll(temp.cleanup);

const createFolder = (name: string, parentId: string | null = null) =>
  call<PromptFolder>(folders.POST, { method: 'POST', body: { name, parentId } });

const createPrompt = (name: string, folderId: string | null = null) =>
  call<Prompt>(prompts.POST, { method: 'POST', body: { name, folderId } });

const getPrompt = async (id: string) =>
  (await callWithParams<Prompt>(prompt.GET, { params: { id } })).body;

const listFolders = async () => (await call<PromptFolder[]>(folders.GET)).body;

describe('creating folders', () => {
  it('creates a top-level folder and a subfolder inside it', async () => {
    const parent = await createFolder('Clients');
    expect(parent.status).toBe(201);
    expect(parent.body).toMatchObject({ name: 'Clients', parentId: null, expanded: true });

    const child = await createFolder('Acme', parent.body.id);
    expect(child.body.parentId).toBe(parent.body.id);

    const names = (await listFolders()).map(f => f.name);
    expect(names).toEqual(expect.arrayContaining(['Clients', 'Acme']));
  });

  it('refuses a folder with no name', async () => {
    expect((await createFolder('   ')).status).toBe(400);
  });

  it('refuses a parent that does not exist', async () => {
    expect((await createFolder('Orphan', 'no-such-folder')).status).toBe(400);
  });
});

describe('filing prompts', () => {
  it('files a prompt on creation and moves it with an update', async () => {
    const a = (await createFolder('A')).body;
    const b = (await createFolder('B')).body;
    const created = (await createPrompt('Filed', a.id)).body;
    expect(created.folderId).toBe(a.id);

    await callWithParams(prompt.PUT, {
      method: 'PUT',
      params: { id: created.id },
      body: { folderId: b.id },
    });
    expect((await getPrompt(created.id)).folderId).toBe(b.id);

    await callWithParams(prompt.PUT, {
      method: 'PUT',
      params: { id: created.id },
      body: { folderId: null },
    });
    expect((await getPrompt(created.id)).folderId).toBeNull();
  });

  it('leaves the folder alone when an update does not mention it', async () => {
    const a = (await createFolder('Kept')).body;
    const created = (await createPrompt('Stays put', a.id)).body;

    await callWithParams(prompt.PUT, {
      method: 'PUT',
      params: { id: created.id },
      body: { description: 'edited' },
    });

    expect((await getPrompt(created.id)).folderId).toBe(a.id);
  });

  it('files a prompt at the top level when its folder no longer exists', async () => {
    // A client still holding a deleted folder's id must not lose its save.
    const created = (await createPrompt('Stale')).body;
    const saved = await callWithParams<Prompt>(prompt.PUT, {
      method: 'PUT',
      params: { id: created.id },
      body: { folderId: 'deleted-folder', name: 'Stale, renamed' },
    });

    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ name: 'Stale, renamed', folderId: null });
  });
});

describe('changing folders', () => {
  it('renames and folds a folder', async () => {
    const f = (await createFolder('Old name')).body;
    const updated = await callWithParams<PromptFolder>(folder.PUT, {
      method: 'PUT',
      params: { id: f.id },
      body: { name: 'New name', expanded: false },
    });

    expect(updated.body).toMatchObject({ name: 'New name', expanded: false });
  });

  it('refuses to move a folder inside its own subfolder', async () => {
    const outer = (await createFolder('Outer')).body;
    const inner = (await createFolder('Inner', outer.id)).body;

    const moved = await callWithParams(folder.PUT, {
      method: 'PUT',
      params: { id: outer.id },
      body: { parentId: inner.id },
    });

    expect(moved.status).toBe(400);
  });
});

describe('deleting a folder', () => {
  it('removes its subfolders but keeps every prompt, moving them to its parent', async () => {
    const parent = (await createFolder('Parent')).body;
    const doomed = (await createFolder('Doomed', parent.id)).body;
    const nested = (await createFolder('Nested', doomed.id)).body;

    const direct = (await createPrompt('In doomed', doomed.id)).body;
    const deep = (await createPrompt('In nested', nested.id)).body;

    const removed = await callWithParams(folder.DELETE, {
      method: 'DELETE',
      params: { id: doomed.id },
    });
    expect(removed.status).toBe(200);
    expect(removed.body.promptsMovedTo).toBe(parent.id);

    const remaining = (await listFolders()).map(f => f.id);
    expect(remaining).toContain(parent.id);
    expect(remaining).not.toContain(doomed.id);
    expect(remaining).not.toContain(nested.id);

    expect((await getPrompt(direct.id)).folderId).toBe(parent.id);
    expect((await getPrompt(deep.id)).folderId).toBe(parent.id);
  });

  it('moves the prompts of a top-level folder to the top level', async () => {
    const top = (await createFolder('Top')).body;
    const inside = (await createPrompt('Inside top', top.id)).body;

    await callWithParams(folder.DELETE, { method: 'DELETE', params: { id: top.id } });

    expect((await getPrompt(inside.id)).folderId).toBeNull();
  });

  it('answers 404 for a folder that does not exist', async () => {
    const removed = await callWithParams(folder.DELETE, {
      method: 'DELETE',
      params: { id: 'nope' },
    });
    expect(removed.status).toBe(404);
  });
});
