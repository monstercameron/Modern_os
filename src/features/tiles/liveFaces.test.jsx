// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';

import { ThemeProvider } from '../../ThemeContext.jsx';
import { APPS } from '../../config/apps.js';
import { TileContent } from './content/index.jsx';
import { resolveTileLiveliness } from './tileLiveliness.js';
import { __setFeed } from './feeds.js';

afterEach(cleanup);

const face = (id) => {
  const app = APPS.find((a) => a.id === id);
  return render(
    <ThemeProvider>
      <div data-tile={id}>
        <TileContent app={app} Icon={app.icon} badge={0} liveliness={resolveTileLiveliness({ size: app.size })} />
      </div>
    </ThemeProvider>,
  ).container;
};

describe('whole-face templates move only when their feed does', () => {
  it('peek: up to the headline, then back to the picture', () => {
    const c = face('news');
    const side = () => c.querySelector('[data-peek]').dataset.peek;
    expect(side()).toBe('down');
    act(() => { __setFeed('news', { headline: 'First story', sub: 'Top stories' }); });
    expect(side()).toBe('up');
    expect(c.textContent).toContain('First story');
    act(() => { __setFeed('news', { headline: 'Second story', sub: 'Top stories' }); });
    expect(side()).toBe('down');
  });

  it('flip: the calendar turns to today’s date', () => {
    const c = face('calendar');
    act(() => { __setFeed('calendar', { headline: 'Retro', sub: 'in 5 min' }, 'slide'); });
    expect(c.querySelector('[data-tile-side="back"]').textContent).toContain(String(new Date().getDate()));
  });

  it('cycle: photos shows the next picture', () => {
    const c = face('photos');
    const scenes = () => [...c.querySelectorAll('[data-scene]')].map((s) => s.dataset.scene);
    const first = scenes()[0];
    act(() => { __setFeed('photos', { value: 1240 }); });
    expect(scenes().some((s) => s !== first)).toBe(true);
  });

  it('mosaic: contacts changes some squares and keeps the rest', () => {
    const c = face('contacts');
    const squares = () => [...c.querySelector('[data-live-template="mosaic"]').children].map((s) => s.textContent);
    const before = squares();
    act(() => { __setFeed('contacts', { headline: 'Dana' }, 'mosaic'); });
    const changed = squares().filter((text, i) => text !== before[i]);
    expect(changed.length).toBeGreaterThan(0);
    expect(changed.length).toBeLessThanOrEqual(2);
  });
});
