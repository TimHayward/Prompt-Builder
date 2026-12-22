/**
 * Building the Saved Prompts tree from flat folders and the prompts filed in them.
 */
import { describe, expect, it } from 'vitest';
import {
  buildPromptFolderTree,
  countPromptsInFolder,
  folderSubtreeIds,
  isWithin,
  listPromptFolderChoices,
} from '@/domain/promptFolders';
import type { PromptFolder } from '@/types';
import { buildPrompt } from '../support/buildPrompt';

const folder = (id: string, parentId: string | null, sortOrder = 0): PromptFolder => ({
  id,
  parentId,
  name: id,
  expanded: true,
  sortOrder,
});

describe('buildPromptFolderTree', () => {
  it('nests folders and files prompts, leaving the unfiled at the top', () => {
    const tree = buildPromptFolderTree(
      [folder('clients', null), folder('acme', 'clients')],
      [
        buildPrompt({ id: 'p1', folderId: 'acme' }),
        buildPrompt({ id: 'p2', folderId: null }),
        buildPrompt({ id: 'p3' }),
      ]
    );

    expect(tree.folders.map(f => f.id)).toEqual(['clients']);
    expect(tree.folders[0].folders.map(f => f.id)).toEqual(['acme']);
    expect(tree.folders[0].folders[0].prompts.map(p => p.id)).toEqual(['p1']);
    expect(tree.prompts.map(p => p.id)).toEqual(['p2', 'p3']);
    expect(countPromptsInFolder(tree.folders[0])).toBe(1);
  });

  it('orders sibling folders by position', () => {
    const tree = buildPromptFolderTree([folder('b', null, 1), folder('a', null, 0)], []);
    expect(tree.folders.map(f => f.id)).toEqual(['a', 'b']);
  });

  it('keeps prompts in an unknown folder reachable at the top level', () => {
    const tree = buildPromptFolderTree([], [buildPrompt({ id: 'p1', folderId: 'gone' })]);
    expect(tree.prompts.map(p => p.id)).toEqual(['p1']);
  });

  it('shows folders caught in a loop rather than losing them', () => {
    const tree = buildPromptFolderTree([folder('a', 'b'), folder('b', 'a')], []);
    expect(tree.folders.map(f => f.id).sort()).toEqual(['a', 'b']);
  });
});

describe('isWithin and folderSubtreeIds', () => {
  const folders = [folder('root', null), folder('mid', 'root'), folder('leaf', 'mid')];

  it('knows a folder is within its ancestors and itself', () => {
    expect(isWithin(folders, 'leaf', 'root')).toBe(true);
    expect(isWithin(folders, 'root', 'root')).toBe(true);
    expect(isWithin(folders, 'root', 'leaf')).toBe(false);
  });

  it('lists a folder and everything beneath it', () => {
    expect(folderSubtreeIds(folders, 'mid').sort()).toEqual(['leaf', 'mid']);
  });
});

describe('listPromptFolderChoices', () => {
  const folders = [
    folder('a', null, 0),
    folder('a1', 'a'),
    folder('a1x', 'a1'),
    folder('b', null, 1),
  ];

  it('lists folders in tree order with their depth', () => {
    expect(listPromptFolderChoices(folders)).toEqual([
      { id: 'a', name: 'a', depth: 0 },
      { id: 'a1', name: 'a1', depth: 1 },
      { id: 'a1x', name: 'a1x', depth: 2 },
      { id: 'b', name: 'b', depth: 0 },
    ]);
  });

  it('leaves out a folder and everything inside it', () => {
    expect(listPromptFolderChoices(folders, 'a1').map(choice => choice.id)).toEqual(['a', 'b']);
  });
});
