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
import { getPlayback, resetPlayback } from '../apps/playback.js';
import { resetExampleData } from '../apps/exampleData.js';
import { FACES } from './tileWidgetFaces.jsx';
import { roomOn } from './FocusTile.jsx';

/** Small tiles as widgets: which apps, what they show, and what a press does. */

/** Where the picture is the point, the scaled view stays. */
const KEEP_THE_VIEW = ['video', 'photos', 'camera', 'pdf', 'drawing', 'maps'];

let container;

beforeEach(() => {
  resetExampleData();
  resetPlayback();
  store.replaceState(reducer(initialState, actions.setEnv({
    viewport: { w: 1400, h: 900 }, gap: 8,
  })));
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
  vi.useRealTimers();
});

const run = (action) => act(() => { dispatch(action); });
const open = (id) => {
  run(actions.openWindow(APPS.find((a) => a.id === id), {}));
  return store.getState().activeId;
};
const el = (id) => container.querySelector(`[data-window-id="${id}"]`);
const thumb = (id) => el(id).querySelector('[data-focus-thumb]');
const widget = (id) => el(id).querySelector('[data-widget]');
const action = (id, name) => widget(id).querySelector(`button[aria-label^="${name}"]`);
const click = (node) => act(() => { fireEvent.click(node); });
const focused = () => store.getState().activeId;
const showView = () => click(container.querySelector('[data-focus-view-toggle]'));
/** The app's own field or button, behind the miniature. */
const inside = (id, selector) => el(id).querySelector(`[data-window-body] ${selector}`);
const press = (id, label) => click([...el(id).querySelectorAll('[data-window-body] button')]
  .find((b) => b.textContent === label));
const type = (node, value) => act(() => { fireEvent.change(node, { target: { value } }); });

describe('which tiles are widgets', () => {
  it('has a face for every app that does not keep its view', () => {
    const rest = APPS.map((a) => a.id).filter((id) => !KEEP_THE_VIEW.includes(id));
    expect(Object.keys(FACES).sort()).toEqual(rest.sort());
  });

  // Each app in turn, so that one publishing nothing or half a thing shows up.
  it.each(Object.keys(FACES))('%s shows its own state', (appId) => {
    const id = open(appId);
    open('video');
    showView();
    const face = widget(id);
    expect(face?.dataset.widget).toBe(appId);
    const words = face.textContent;
    expect(words.trim().length).toBeGreaterThan(0);
    expect(words).not.toMatch(/undefined|NaN|\[object/);
    expect(thumb(id).getAttribute('aria-describedby')).toBe(face.querySelector('.fw-body').id);
  });

  it.each(KEEP_THE_VIEW)('%s keeps its scaled view', (appId) => {
    const id = open(appId);
    open('notes');
    showView();
    expect(thumb(id)).not.toBeNull();
    expect(widget(id)).toBeNull();
    expect(thumb(id).hasAttribute('aria-describedby')).toBe(false);
  });

  it('draws every face at every size from what its app published', () => {
    const ids = Object.keys(FACES).map(open);
    open('video');
    showView();
    // Room is taken from the slot, so sizes the ring would not pick are drawn too.
    for (const size of [{ w: 120, h: 90 }, { w: 220, h: 190 }, { w: 460, h: 260 }]) {
      expect(() => roomOn(size).fit(40, 18)).not.toThrow();
    }
    for (const id of ids) expect(widget(id)).not.toBeNull();
  });

  it('knows how much a tile can hold', () => {
    expect(roomOn({ w: 120, h: 90 })).toMatchObject({ mini: true, large: false });
    expect(roomOn({ w: 220, h: 190 })).toMatchObject({ mini: false, large: false, wide: false });
    expect(roomOn({ w: 420, h: 240 })).toMatchObject({ large: true, wide: true });
    expect(roomOn({ w: 220, h: 190 }).fit(46, 18)).toBe(6);
    expect(roomOn({ w: 120, h: 40 }).fit(46, 18)).toBe(1);
  });
});

describe('a widget is the window, live', () => {
  it('shows what was typed, and follows changes made behind it', () => {
    const calc = open('calculator');
    const terminal = open('terminal');
    const notes = open('notes');
    type(inside(calc, 'input[aria-label="Expression"]'), '12*34');
    type(inside(terminal, 'input[aria-label="Terminal input"]'), 'half a command');
    open('video');
    showView();

    expect(widget(calc).textContent).toContain('12*34');
    expect(widget(terminal).textContent).toContain('~$ half a command');

    type(inside(calc, 'input[aria-label="Expression"]'), '99+1');
    type(inside(notes, 'textarea'), '# Shopping\n\nmilk and eggs');
    expect(widget(calc).textContent).toContain('99+1');
    expect(widget(notes).textContent).toContain('milk and eggs');
  });

  it('shows a note from its first line, without repeating a heading', () => {
    const notes = open('notes');
    open('video');
    showView();
    type(inside(notes, 'textarea'), 'Dwindle, not master-stack.\n- First window owns it.');
    expect(widget(notes).textContent).toContain('Dwindle, not master-stack.');
    type(inside(notes, 'input[aria-label="Note title"]'), 'Shopping');
    type(inside(notes, 'textarea'), '# Shopping\n\nmilk');
    expect(widget(notes).textContent.match(/Shopping/g)).toHaveLength(1);
  });

  it('keeps the end of a long sum in view', () => {
    const calc = open('calculator');
    type(inside(calc, 'input[aria-label="Expression"]'), `${'123456789+'.repeat(6)}42`);
    open('video');
    showView();
    expect(widget(calc).querySelector('.fw-big').textContent).toMatch(/^….*\+42$/);
  });

  it('keeps two windows of one app apart', () => {
    const first = open('calculator');
    const second = open('calculator');
    type(inside(first, 'input[aria-label="Expression"]'), '111');
    type(inside(second, 'input[aria-label="Expression"]'), '222');
    open('video');
    showView();
    expect(widget(first).textContent).toContain('111');
    expect(widget(first).textContent).not.toContain('222');
    expect(widget(second).textContent).toContain('222');
  });

  it('plays and pauses without swapping, and counts as the track does', () => {
    vi.useFakeTimers();
    const music = open('music');
    const notes = open('notes');
    showView();
    expect(widget(music).textContent).toContain('Summer Vibes');
    expect(widget(music).textContent).toContain('Paused · 0:00');

    const button = action(music, 'Play');
    expect(button.getAttribute('aria-label')).toBe('Play Summer Vibes');
    act(() => { fireEvent.pointerDown(button, { button: 0 }); });
    click(button);
    expect(focused()).toBe(notes);
    expect(getPlayback().music.playing).toBe(true);
    expect(button.getAttribute('aria-label')).toBe('Pause Summer Vibes');

    act(() => { vi.advanceTimersByTime(3000); });
    expect(widget(music).textContent).toContain('Playing · 0:03');
    click(button);
    expect(getPlayback().music.playing).toBe(false);
    expect(focused()).toBe(notes);
  });

  it('records, counts and stops, and the clip is there on swapping in', () => {
    vi.useFakeTimers();
    const voice = open('voice');
    const notes = open('notes');
    showView();

    click(action(voice, 'Start recording'));
    act(() => { vi.advanceTimersByTime(4000); });
    expect(widget(voice).textContent).toContain('0:04');
    expect(widget(voice).textContent).toContain('Recording');
    click(action(voice, 'Stop recording'));
    expect(focused()).toBe(notes);
    expect(widget(voice).textContent).toContain('3 clips');

    click(thumb(voice));
    expect(widget(voice)).toBeNull();
    expect(inside(voice, 'button[aria-label="Play Clip 3"]')).not.toBeNull();
  });

  it('shows how far into a clip it is while one plays', () => {
    vi.useFakeTimers();
    const voice = open('voice');
    open('video');
    click(inside(voice, 'button[aria-label="Play Standup notes"]'));
    act(() => { vi.advanceTimersByTime(3000); });
    run(actions.focusWindow(open('notes')));
    showView();
    expect(widget(voice).textContent).toContain('0:03');
    expect(widget(voice).textContent).toContain('Playing Standup notes');
  });

  it('shows the latest line of a conversation', () => {
    const messages = open('messages');
    press(messages, 'On my way');
    open('video');
    showView();
    expect(widget(messages).textContent).toContain('You: On my way');
    expect(widget(messages).textContent).toContain('typing…');
  });
});

describe('the press', () => {
  it('swaps the window in from anywhere else on the tile, with nothing lost', () => {
    const terminal = open('terminal');
    open('notes');
    const field = inside(terminal, 'input');
    type(field, 'half a command');
    showView();

    // The face takes no pointer (tileWidget.css), so the press is the thumb's.
    click(thumb(terminal));
    expect(focused()).toBe(terminal);
    expect(widget(terminal)).toBeNull();
    expect(inside(terminal, 'input')).toBe(field);
    expect(field.value).toBe('half a command');
  });

  it('has a widget button next after its tile in the Tab order', () => {
    const music = open('music');
    const calc = open('calculator');
    const notes = open('notes');
    showView();
    const tab = (shiftKey = false) => act(() => {
      fireEvent.keyDown(document.activeElement, { key: 'Tab', shiftKey });
    });
    const play = action(music, 'Play');
    const [first, second] = [music, calc]
      .map(thumb)
      .sort((a, b) => a.dataset.focusThumb - b.dataset.focusThumb);

    act(() => { first.focus(); });
    tab();
    expect(document.activeElement).toBe(first === thumb(music) ? play : second);
    act(() => { play.focus(); });
    tab(true);
    expect(document.activeElement).toBe(thumb(music));
    expect(focused()).toBe(notes);
  });
});
