/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installPressFeedback, pressScale, pressTarget } from './pressFeedback.js';

const $ = (selector) => document.querySelector(selector);
const pressed = () => [...document.querySelectorAll('[data-press-active]')].map((el) => el.id);

const pointer = (type, selector, init = {}) => {
  const event = new MouseEvent(type, { bubbles: true, button: 0, ...init });
  Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: 'mouse' } });
  $(selector).dispatchEvent(event);
};
const key = (type, selector, value, init = {}) =>
  $(selector).dispatchEvent(new KeyboardEvent(type, { bubbles: true, key: value, ...init }));

let uninstall;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  document.body.innerHTML = `
    <button id="button"><span id="icon">x</span></button>
    <button id="off" disabled>off</button>
    <label id="choice"><input id="box" type="checkbox"><span id="caption">On</span></label>
    <label id="sliding"><input id="range" type="range"></label>
    <input id="field" type="text">
    <div role="separator" id="gutter" class="cursor-pointer"></div>
    <div role="button" tabindex="0" id="row"><input id="rename"><button id="star">*</button></div>
    <div role="button" data-tile="mail" id="tile"><span id="face">m</span><button id="play">p</button></div>
    <div class="cursor-pointer" id="card">card</div>
    <a href="#x" id="link">link</a>
  `;
  uninstall = installPressFeedback();
});
afterEach(() => {
  uninstall();
  vi.useRealTimers();
});

describe('what reacts to a press', () => {
  it('finds the control around what was touched', () => {
    expect(pressTarget($('#icon')).id).toBe('button');
    expect(pressTarget($('#card')).id).toBe('card');
    expect(pressTarget($('#star')).id).toBe('star');
    expect(pressTarget($('#caption')).id).toBe('choice');
    expect(pressTarget($('#box')).id).toBe('choice');
  });

  it('leaves fields, sliders, gutters and start screen tiles alone', () => {
    for (const id of ['field', 'range', 'sliding', 'gutter', 'rename', 'face', 'tile']) {
      expect(pressTarget($(`#${id}`)), id).toBeNull();
    }
    expect(pressTarget($('#play')).id).toBe('play');
  });
});

describe('the pointer', () => {
  it('holds while down and lets go after a moment long enough to see', () => {
    pointer('pointerdown', '#icon');
    expect(pressed()).toEqual(['button']);
    pointer('pointerup', '#icon');
    expect(pressed()).toEqual(['button']);
    vi.advanceTimersByTime(100);
    expect(pressed()).toEqual([]);
  });

  it('ignores disabled controls and the other mouse buttons', () => {
    pointer('pointerdown', '#off');
    pointer('pointerdown', '#button', { button: 2 });
    expect(pressed()).toEqual([]);
  });
});

describe('the keyboard', () => {
  it('presses for Enter and Space on the focused control', () => {
    for (const value of ['Enter', ' ']) {
      key('keydown', '#button', value);
      expect(pressed()).toEqual(['button']);
      vi.advanceTimersByTime(200);
      key('keyup', '#button', value);
      expect(pressed()).toEqual([]);
    }
  });

  it('only presses for a key that does something', () => {
    key('keydown', '#box', 'Enter');
    key('keydown', '#link', ' ');
    key('keydown', '#button', 'Enter', { ctrlKey: true });
    key('keydown', '#rename', ' ');
    key('keydown', '#tile', 'Enter');
    expect(pressed()).toEqual([]);
    key('keydown', '#box', ' ');
    expect(pressed()).toEqual(['choice']);
  });

  it('presses the highlighted item while a menu is open', () => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<div role="menu"><button role="menuitem" id="item" data-menu-active="true">Go</button></div>',
    );
    key('keydown', '#button', 'Enter');
    expect(pressed()).toEqual(['item']);
  });
});

describe('how far it shrinks', () => {
  const box = (width, height) => ({ left: 0, top: 0, width, height });

  it('is 2.5% in the middle sizes, held to 1-3px a side outside them', () => {
    expect(pressScale(box(120, 30))).toBeCloseTo(0.975);
    expect(pressScale(box(24, 24))).toBeCloseTo(0.92);
    expect(pressScale(box(40, 40))).toBeCloseTo(0.95);
    expect(pressScale(box(600, 30))).toBeCloseTo(0.99);
  });

  it('never shrinks out from under the pointer', () => {
    for (const x of [0, 1, 599, 600]) {
      const scale = pressScale(box(600, 30), { x, y: 15 });
      expect(Math.abs(x - 300)).toBeLessThanOrEqual(300 * scale);
    }
  });
});
