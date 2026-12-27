// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';

import App from '../../App.jsx';
import { ThemeProvider } from '../../ThemeContext.jsx';
import { SettingsProvider } from '../../hooks/useSettings.jsx';
import { store, dispatch, actions } from '../../kernel/index.js';
import { reducer, initialState } from '../../kernel/reducer.js';
import { APPS } from '../../config/apps.js';
import { diffStacks } from './stackDiff.js';
import { placementTransition } from './stackMotion.js';

/** Which transition a change to the stacks gets, and what it does to the DOM. */

const env = () => reducer(initialState, actions.setEnv({ viewport: { w: 1400, h: 900 }, gap: 8 }));

/** A kernel state reached by applying actions in order. */
const after = (state, ...list) => list.reduce(reducer, state);

/** terminal, notes, calculator and browser open; returns their ids too. */
const desk = () => {
  let state = env();
  const ids = {};
  for (const name of ['terminal', 'notes', 'calculator', 'browser']) {
    state = reducer(state, actions.openWindow(APPS.find((a) => a.id === name), {}));
    ids[name] = state.activeId;
  }
  return { state, ids };
};

const kinds = (effects) => effects.map((e) => e.kind).sort();

describe('diffStacks', () => {
  const { state: open, ids } = desk();
  const { terminal, notes, calculator, browser } = ids;
  const two = after(open, actions.stackWindows(notes, terminal));
  const three = after(two, actions.stackWindows(calculator, terminal));

  it('stacking drops one window onto another and brings up the pill', () => {
    const effects = diffStacks(open, two);
    expect(kinds(effects)).toEqual(['pillIn', 'stack']);
    expect(effects.find((e) => e.kind === 'stack')).toMatchObject({ top: notes, under: terminal });
  });

  it('a third window joins without a second pill', () => {
    expect(kinds(diffStacks(two, three))).toEqual(['stack']);
  });

  it('cycling knows which way it went', () => {
    const forward = after(three, actions.cycleStack(calculator));
    const back = after(three, actions.cycleStack(calculator, -1));
    // Stack order is terminal, notes, calculator: forward from the end wraps.
    expect(diffStacks(three, forward, 1)).toEqual([
      { kind: 'cycle', from: calculator, to: terminal, dir: 1, fromIndex: 2, toIndex: 0 },
    ]);
    expect(diffStacks(three, back)[0]).toMatchObject({ to: notes, dir: -1 });
    // With no hint, a jump goes the way the dots read.
    expect(diffStacks(three, forward)[0].dir).toBe(-1);
  });

  it('unstacking separates two windows and takes the pill away', () => {
    const effects = diffStacks(two, after(two, actions.unstackWindow(notes)));
    expect(kinds(effects)).toEqual(['pillOut', 'unstack']);
    expect(effects.find((e) => e.kind === 'unstack')).toMatchObject({ out: notes, stays: terminal });
  });

  it('a stack left behind by an unstack gets its pill back', () => {
    const effects = diffStacks(three, after(three, actions.unstackWindow(calculator)));
    expect(kinds(effects)).toEqual(['pillIn', 'pillOut', 'unstack']);
  });

  it('closing the one showing hands over to the next', () => {
    const effects = diffStacks(three, after(three, actions.closeWindow(calculator)));
    expect(kinds(effects)).toEqual(['heir']);
    expect(kinds(diffStacks(two, after(two, actions.closeWindow(notes))))).toEqual(['heir', 'pillOut']);
  });

  it('has nothing to say about other changes', () => {
    expect(diffStacks(two, after(two, actions.focusWindow(browser)))).toEqual([]);
    expect(diffStacks(two, after(two, actions.switchWorkspace(1)))).toEqual([]);
    expect(diffStacks(two, after(two, actions.maximizeWindow(notes)))).toEqual([]);
  });
});

describe('placementTransition', () => {
  const motion = (speed, allowed = true) => ({ speed, allows: () => allowed });

  it('follows the speed setting and stops when motion is off', () => {
    expect(placementTransition('move', motion(1)).duration).toBeCloseTo(0.367);
    expect(placementTransition('late', motion(2))).toMatchObject({ duration: 0.734, delay: 0.066 });
    expect(placementTransition('jump', motion(1))).toEqual({ duration: 0 });
    expect(placementTransition('move', motion(0, false))).toEqual({ duration: 0 });
    expect(placementTransition(null, motion(1))).toBeNull();
  });
});

describe('stack transitions on screen', () => {
  let container;
  let live;

  beforeEach(() => {
    live = new Set();
    // jsdom has no Web Animations: record what is asked for, and what is left.
    Element.prototype.animate = vi.fn(function animate(frames, options) {
      const animation = {
        target: this, frames, options, finished: new Promise(() => {}),
        cancel: () => live.delete(animation),
      };
      live.add(animation);
      return animation;
    });
    store.replaceState(env());
    ({ container } = render(
      <SettingsProvider>
        <ThemeProvider>
          <App />
        </ThemeProvider>
      </SettingsProvider>,
    ));
  });

  afterEach(() => {
    cleanup();
    delete Element.prototype.animate;
  });

  const run = (action) => act(() => { dispatch(action); });
  const el = (id) => container.querySelector(`[data-window-id="${id}"]`);
  const body = (id) => el(id).querySelector('[data-window-body]');
  const stacked = () => {
    const ids = {};
    for (const name of ['terminal', 'notes']) {
      run(actions.openWindow(APPS.find((a) => a.id === name), {}));
      ids[name] = store.getState().activeId;
    }
    run(actions.stackWindows(ids.notes, ids.terminal));
    return ids;
  };
  const next = () => act(() => { fireEvent.click(container.querySelector('[data-stack-next]')); });
  const on = (element) => [...live].filter((a) => a.target === element);

  it('holds the outgoing window under the incoming one', () => {
    const { terminal, notes } = stacked();
    next();
    expect(on(el(notes))[0].frames[0].visibility).toBe('visible');
    expect(on(el(terminal))[0].frames[0].backgroundColor).toBe('transparent');
    // Forward: the new content rises from below.
    expect(on(body(terminal)).some((a) => a.frames[0].translate === '0 28px')).toBe(true);
    // No animation outlasts itself, so none can leave a window hidden.
    for (const a of live) expect(a.options.fill).not.toBe('both');
  });

  it('drops the last transition before starting another', () => {
    const { terminal, notes } = stacked();
    next();
    next();
    // notes is coming back: nothing may still be fading it out.
    expect(on(body(notes)).every((a) => a.options.fill === 'backwards')).toBe(true);
    expect(on(body(terminal)).every((a) => a.options.fill !== 'backwards')).toBe(true);
  });

  it('leaves a picture of the pill behind that nothing can find or press', () => {
    stacked();
    act(() => { fireEvent.click(container.querySelector('[data-stack-unstack]')); });
    const ghost = container.querySelector('[data-pill-ghost]');
    expect(ghost).not.toBeNull();
    expect(ghost.getAttribute('aria-hidden')).toBe('true');
    expect(ghost.hasAttribute('inert')).toBe(true);
    expect(container.querySelectorAll('[data-stack-strip], [data-stack-next]')).toHaveLength(0);
  });

  it('animates nothing with motion off', () => {
    window.matchMedia = vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    cleanup();
    localStorage.setItem('modernos:v1:theme', JSON.stringify({ motion: { level: 'none' } }));
    store.replaceState(env());
    ({ container } = render(
      <SettingsProvider><ThemeProvider><App /></ThemeProvider></SettingsProvider>,
    ));
    live.clear();
    stacked();
    next();
    expect(live.size).toBe(0);
    localStorage.removeItem('modernos:v1:theme');
    delete window.matchMedia;
  });
});
