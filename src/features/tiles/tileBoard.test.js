import { describe, it, expect } from 'vitest';
import { reconcile, move } from './tileBoard.js';

const board = () => reconcile(null, ['a', 'b', 'c']);

describe('tile board', () => {
  it('starts with one tile per app', () => {
    expect(board()).toEqual(['a', 'b', 'c']);
  });

  it('reconciles a saved board with the apps that exist', () => {
    expect(reconcile(['b', 'gone', 'a', 'b'], ['a', 'b', 'new'])).toEqual(['b', 'a', 'new']);
  });

  it('flattens saved stacks back into tiles without losing an app', () => {
    const saved = [
      { id: 'c', appIds: ['c', 'gone', 'a'], activeIndex: 1 },
      { id: 'b', appIds: ['b'], activeIndex: 0 },
      null,
      { id: 'x' },
    ];
    expect(reconcile(saved, ['a', 'b', 'c', 'new'])).toEqual(['c', 'a', 'b', 'new']);
  });

  it('reorders before and after', () => {
    expect(move(board(), 'c', 'a', 'before')).toEqual(['c', 'a', 'b']);
    expect(move(board(), 'a', 'b', 'after')).toEqual(['b', 'a', 'c']);
    const same = board();
    expect(move(same, 'a', 'a', 'after')).toBe(same);
    expect(move(same, 'a', 'gone', 'after')).toBe(same);
  });
});
