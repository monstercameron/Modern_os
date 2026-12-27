import { describe, it, expect } from 'vitest';
import * as actions from './actions.js';
import { reducer, initialState } from './reducer.js';
import { readWorkspace, snapshotWorkspace } from './session.js';
import { embedInDesktop, savedDepth, savedOrigins } from './embed.js';
import { APPS } from '../config/apps.js';
import { SNAPSHOT_APP } from '../config/snapshotApp.js';

const app = (id) => APPS.find((a) => a.id === id);
const run = (...list) => list.reduce(reducer, {
  ...initialState, env: { ...initialState.env, viewport: { w: 1600, h: 900 } },
});
const saved = (...ids) => snapshotWorkspace(run(...ids.map((id) => actions.openWindow(app(id)))), 1);
const layout = (id, desktop, name = id) => ({ id, name, desktop });
const embed = (target, source) => embedInDesktop(target, source, { apps: APPS, app: SNAPSHOT_APP });
const read = (desktop) => readWorkspace(JSON.parse(JSON.stringify(desktop)), { apps: APPS, ws: 1 });
const top = (desktop) => read(desktop).windows.filter((w) => w.ws === 1);

describe('a saved layout embedded in another', () => {
  const a = layout('a', saved('terminal', 'notes'), 'Workload A');
  const b = layout('b', saved('email', 'chat'), 'Workload B');

  it('is a snapshot tile first in the order, holding a copy', () => {
    const { desktop } = embed(a, b);
    const { windows, layouts } = read(desktop);
    const tile = windows.find((w) => w.appId === 'snapshot');
    expect(tile).toMatchObject({ t: 'Workload B', origin: 'b', ws: 1 });
    expect(top(desktop)).toHaveLength(3);
    expect(windows.filter((w) => w.ws === tile.room).map((w) => w.appId).sort()).toEqual(['chat', 'email']);
    expect(layouts[1].a).toBeDefined();
    const boxes = top(desktop).map((w) => w.b);
    expect(tile.b.x).toBe(Math.min(...boxes.map((r) => r.x)));
    expect(tile.b.y).toBe(Math.min(...boxes.map((r) => r.y)));
  });

  it('leaves both as they were, and the target focused as before', () => {
    const before = JSON.stringify([a, b]);
    const { desktop } = embed(a, b);
    expect(JSON.stringify([a, b])).toBe(before);
    expect(desktop.activeId).toBe(a.desktop.activeId);
  });

  it('carries what the windows were showing, under the new ids', () => {
    const [first] = b.desktop.windows;
    const [kept] = a.desktop.windows;
    const { desktop } = embed(
      { ...a, desktop: { ...a.desktop, apps: { [kept.id]: { draft: 'mine' } } } },
      { ...b, desktop: { ...b.desktop, apps: { [first.id]: { folder: 'sent' } } } },
    );
    const tile = desktop.windows.find((w) => w.appId === 'snapshot');
    const copy = tile.desktop.windows.find((w) => w.appId === first.appId);
    expect(copy.id).not.toBe(first.id);
    expect(desktop.apps).toEqual({ [kept.id]: { draft: 'mine' }, [copy.id]: { folder: 'sent' } });
  });

  it('nests again, and keeps count of how deep it goes', () => {
    const ab = { ...a, desktop: embed(a, b).desktop };
    const c = layout('c', saved('calendar'));
    const { desktop } = embed(c, ab);
    expect(savedDepth(desktop)).toBe(2);
    expect([...savedOrigins(desktop)].sort()).toEqual(['a', 'b']);
    expect(read(desktop).windows).toHaveLength(7);
  });

  it('never puts a layout inside itself, directly or through another', () => {
    expect(embed(a, a)).toEqual({ error: 'self' });
    const ab = { ...a, desktop: embed(a, b).desktop };
    expect(embed(b, ab)).toEqual({ error: 'self' });
  });

  it('stops at the nesting limit', () => {
    let inner = layout('l0', saved('terminal'));
    let result;
    for (let n = 1; n <= 7; n += 1) {
      const next = layout(`l${n}`, saved('notes'));
      result = embed(next, inner);
      if (result.error) break;
      inner = { ...next, desktop: result.desktop };
    }
    expect(result).toEqual({ error: 'deep' });
    expect(savedDepth(inner.desktop)).toBe(6);
    expect(read(inner.desktop).windows.filter((w) => w.appId === 'terminal')).toHaveLength(1);
  });

  it('says so when either side cannot be read', () => {
    expect(embed(layout('x', { v: 99 }), b)).toEqual({ error: 'unreadable' });
    expect(embed(a, layout('y', { v: 99 }))).toEqual({ error: 'unreadable' });
  });
});
