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

  it('leads with tiles that are new and pinned, after those already leading', () => {
    expect(reconcile(null, ['a', 'b'], ['one'])).toEqual(['one', 'a', 'b']);
    expect(reconcile(['one', 'b', 'a'], ['a', 'b'], ['one', 'two'])).toEqual(['one', 'two', 'b', 'a']);
    // One the user has dragged elsewhere stays where they put it.
    expect(reconcile(['b', 'one', 'a'], ['a', 'b'], ['one'])).toEqual(['b', 'one', 'a']);
    expect(reconcile(['one', 'a', 'b'], ['a', 'b'], [])).toEqual(['a', 'b']);
  });

  it('reorders before and after', () => {
    expect(move(board(), 'c', 'a', 'before')).toEqual(['c', 'a', 'b']);
    expect(move(board(), 'a', 'b', 'after')).toEqual(['b', 'a', 'c']);
    const same = board();
    expect(move(same, 'a', 'a', 'after')).toBe(same);
    expect(move(same, 'a', 'gone', 'after')).toBe(same);
  });
});
