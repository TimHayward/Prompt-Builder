/**
 * Tree utilities.
 *
 * listFolders answers "which folder should this go in", so what matters is that
 * it offers every folder, in display order, with a depth a picker can indent by
 * — and that it never offers a component as a destination.
 */
import { describe, expect, it } from 'vitest';
import { findParentId, listFolders, moveNodeTo, parentDestination } from '@/utils/treeUtils';
import type { ComponentType, FolderType } from '@/types';

const component = (id: string): ComponentType => ({
  id,
  name: id,
  type: 'component',
  content: 'body',
  componentType: 'instruction',
});

const folder = (id: string, children: (FolderType | ComponentType)[] = []): FolderType => ({
  id,
  name: id,
  type: 'folder',
  children,
  expanded: true,
});

describe('listFolders', () => {
  it('lists a parent before its children, with increasing depth', () => {
    const tree = [folder('root', [folder('child', [folder('grandchild')])])];

    expect(listFolders(tree)).toEqual([
      { id: 'root', name: 'root', depth: 0 },
      { id: 'child', name: 'child', depth: 1 },
      { id: 'grandchild', name: 'grandchild', depth: 2 },
    ]);
  });

  it('skips components, which cannot hold anything', () => {
    const tree = [folder('root', [component('c1'), folder('kept'), component('c2')])];

    expect(listFolders(tree).map(choice => choice.id)).toEqual(['root', 'kept']);
  });

  it('keeps sibling order, so the picker reads like the tree', () => {
    const tree = [folder('root', [folder('b'), folder('a')])];

    expect(listFolders(tree).map(choice => choice.id)).toEqual(['root', 'b', 'a']);
  });

  it('returns nothing for an empty tree', () => {
    expect(listFolders([])).toEqual([]);
  });
});

describe('moving by the context menu', () => {
  // root ─┬─ mid ─┬─ deep ── c-deep
  //       │       └─ c-mid
  //       └─ c-root
  const library = () => [
    folder('root', [
      folder('mid', [folder('deep', [component('c-deep')]), component('c-mid')]),
      component('c-root'),
    ]),
  ];

  it('finds the folder holding a node, and null at the top level', () => {
    expect(findParentId(library(), 'c-deep')).toBe('deep');
    expect(findParentId(library(), 'root')).toBeNull();
    expect(findParentId(library(), 'missing')).toBeUndefined();
  });

  it('moves a node up a level into its grandparent', () => {
    expect(parentDestination(library(), 'c-deep')).toBe('mid');
    expect(parentDestination(library(), 'mid')).toBeNull();
  });

  it('will not take a component to the top level, which holds folders only', () => {
    expect(parentDestination(library(), 'c-root')).toBeUndefined();
    expect(parentDestination(library(), 'root')).toBeUndefined();
    expect(moveNodeTo(library(), 'c-root', null)).toEqual(library());
  });

  it('moves a folder to the top level after the others', () => {
    const moved = moveNodeTo(library(), 'mid', null);
    expect(moved.map(node => node.id)).toEqual(['root', 'mid']);
    expect(findParentId(moved, 'c-deep')).toBe('deep');
  });

  it('nests a node in another folder', () => {
    const moved = moveNodeTo(library(), 'c-root', 'deep');
    expect(findParentId(moved, 'c-root')).toBe('deep');
  });

  it('refuses to put a folder inside itself or its own subfolder', () => {
    const tree = library();
    expect(moveNodeTo(tree, 'mid', 'mid')).toBe(tree);
    expect(moveNodeTo(tree, 'mid', 'deep')).toBe(tree);
  });
});
