import { describe, it, expect } from 'vitest';
import { reducer, initialState } from './reducer.js';
import * as A from './actions.js';
import { bringApp, bringSnapshot, openPlacement } from './place.js';
import { viewPlaces } from './focusView.js';
import * as bsp from './layout/bsp.js';
import { SNAPSHOT_APP } from '../config/snapshotApp.js';
import { APPS } from '../config/apps.js';
import { getMaxInstances, isSingleInstance } from '../config/manifests.js';
import { SN, TB } from '../utils/constants.js';

const app = (id) => APPS.find((a) => a.id === id);
const run = (state, ...actions) => actions.reduce(reducer, state);
const base = () => run(initialState, A.setEnv({ viewport: { w: 1400, h: 900 }, gap: 8 }));
/** The desktop with these apps opened on it and the start screen back up. */
const desk = (...ids) => run(base(), ...ids.map((id) => A.openWindow(app(id), {})), A.openLauncher());
const of = (state, appId) => state.windows.find((w) => w.appId === appId);
const middle = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const tree = (state, ws = state.workspaces.current) => state.layouts[ws];

const place = (state, appId) => openPlacement(state, bringApp(state, app(appId)));
/** A point just inside one side of a window. */
const near = ({ x, y, w, h }, side) => ({
  left: { x: x + w * 0.1, y: y + h / 2 },
  right: { x: x + w * 0.9, y: y + h / 2 },
  top: { x: x + w / 2, y: y + h * 0.1 },
  bottom: { x: x + w / 2, y: y + h * 0.9 },
}[side]);

const single = ['calculator', 'settings', 'email'].find((id) => isSingleInstance(id));
const multi = APPS.find((a) => !isSingleInstance(a.id) && getMaxInstances(a.id) > 1).id;

describe('an empty desktop', () => {
  it('takes the tile wherever it is let go', () => {
    const state = base();
    const placement = place(state, 'notes');
    const choice = placement.aim(null, { x: 100, y: 500 });
    expect(choice.drop.zone).toBe('only');
    expect(placement.picture(choice).slot).toMatchObject({ x: 8, w: 1384 });
    expect(placement.describe(choice)).toBe('Onto the empty desktop');

    const next = run(state, ...placement.commit(choice));
    expect(next.launcherOpen).toBe(false);
    expect(of(next, 'notes').b).toEqual(placement.picture(choice).slot);
    expect(next.activeId).toBe(placement.id);
  });

  it('takes nothing let go on the taskbar', () => {
    const placement = place(base(), 'notes');
    expect(placement.aim(null, { x: 100, y: TB - 4 })).toBeNull();
    expect(placement.commit(null)).toBeNull();
  });
});

describe('a desktop with tiles', () => {
  it.each(['left', 'right', 'top', 'bottom'])('splits a window on the %s', (side) => {
    const state = desk('terminal', 'calculator');
    const target = of(state, 'terminal');
    const placement = place(state, 'notes');
    const choice = placement.aim(null, near(target.b, side));
    expect(choice.drop).toEqual({ targetId: target.id, zone: side });

    const next = run(state, ...placement.commit(choice));
    const made = of(next, 'notes');
    const beside = of(next, 'terminal');
    expect(made.b).toEqual(placement.picture(choice).slot);
    if (side === 'left') expect(made.b.x).toBeLessThan(beside.b.x);
    if (side === 'right') expect(made.b.x).toBeGreaterThan(beside.b.x);
    if (side === 'top') expect(made.b.y).toBeLessThan(beside.b.y);
    if (side === 'bottom') expect(made.b.y).toBeGreaterThan(beside.b.y);
    // The other window keeps the slot it had.
    expect(of(next, 'calculator').b).toEqual(of(state, 'calculator').b);
  });

  it('stacks on the window dropped on in the middle', () => {
    const state = desk('terminal', 'calculator');
    const target = of(state, 'calculator');
    const placement = place(state, 'notes');
    const choice = placement.aim(null, middle(target.b));
    expect(placement.describe(choice)).toBe('Stack on Calculator');
    expect(placement.picture(choice).onto).toEqual(target.b);

    const next = run(state, ...placement.commit(choice));
    const slot = bsp.find(tree(next), placement.id);
    expect(bsp.members(slot).sort()).toEqual([placement.id, target.id].sort());
    expect(slot.id).toBe(placement.id);
  });

  it('moves a window that may only be open once, from wherever it is', () => {
    let state = desk(single);
    const { id } = of(state, single);
    state = run(state, A.switchWorkspace(2), A.openWindow(app('notes'), {}), A.openLauncher());

    const brought = bringApp(state, app(single));
    expect(brought.id).toBe(id);
    expect(brought.from).toBe(1);
    const placement = openPlacement(state, brought);
    const choice = placement.aim(null, near(of(state, 'notes').b, 'left'));
    const next = run(state, ...placement.commit(choice));

    expect(next.windows.filter((w) => w.appId === single)).toHaveLength(1);
    expect(next.windows.find((w) => w.id === id)).toMatchObject({ ws: 2, floating: false, m: false });
    expect(next.windows.find((w) => w.id === id).b.x).toBeLessThan(of(next, 'notes').b.x);
  });

  it('moves a window already on the desktop, as dragging it would', () => {
    const state = desk(single, 'notes');
    const moved = of(state, single);
    const target = of(state, 'notes');
    const placement = place(state, single);
    // The others close up over its slot while it is in hand.
    expect(placement.picture(null).rects.get(target.id).w).toBe(1384);
    const full = placement.picture(null).rects.get(target.id);
    const choice = placement.aim(null, near(full, 'bottom'));
    const next = run(state, ...placement.commit(choice));
    expect(next.windows).toHaveLength(2);
    expect(next.windows.find((w) => w.id === moved.id).b.y).toBeGreaterThan(of(next, 'notes').b.y);
  });

  it.each([
    ['floating', (s, id) => run(s, A.toggleFloating(id))],
    ['hidden', (s, id) => run(s, A.minimizeWindow(id))],
    ['maximized', (s, id) => run(s, A.maximizeWindow(id))],
  ])('tiles a %s window where it is put', (_, alter) => {
    let state = desk('notes', single);
    const { id } = of(state, single);
    state = run(alter(state, id), A.openLauncher());
    const placement = place(state, single);
    const choice = placement.aim(null, near(placement.picture(null).rects.get(of(state, 'notes').id), 'left'));
    const next = run(state, ...placement.commit(choice));
    expect(next.windows.find((w) => w.id === id)).toMatchObject({ floating: false, m: false, sn: SN.NONE });
    expect(next.windows.find((w) => w.id === id).b.x).toBeLessThan(of(next, 'notes').b.x);
  });

  it('opens another of an app that may have several', () => {
    const state = desk(multi);
    const placement = place(state, multi);
    const choice = placement.aim(null, near(of(state, multi).b, 'right'));
    const next = run(state, ...placement.commit(choice));
    expect(next.windows.filter((w) => w.appId === multi)).toHaveLength(2);
  });

  it('refuses one more than an app may have', () => {
    const state = desk(...Array(getMaxInstances(multi)).fill(multi));
    expect(bringApp(state, app(multi)).refused).toMatch(/limit/);
  });
});

describe('the keyboard', () => {
  it('starts beside the window in use, and arrows choose the side, then the window', () => {
    const state = desk('terminal', 'calculator');
    const calculator = of(state, 'calculator').id;
    const terminal = of(state, 'terminal').id;
    const placement = place(state, 'notes');

    let choice = placement.first();
    expect(choice.drop.targetId).toBe(calculator);
    choice = placement.step(choice, 'left');
    expect(choice.drop).toEqual({ targetId: calculator, zone: 'left' });
    choice = placement.step(choice, 'left');
    expect(choice.drop).toEqual({ targetId: terminal, zone: 'left' });
    choice = placement.step(choice, 'center');
    expect(choice.drop).toEqual({ targetId: terminal, zone: 'center' });
    choice = placement.step(choice, 'up');
    expect(choice.drop).toEqual({ targetId: terminal, zone: 'top' });
    expect(run(state, ...placement.commit(choice)).windows).toHaveLength(3);
  });
});

describe('a snapshot', () => {
  it('stands in as a tile at the chosen place', () => {
    const state = desk('terminal');
    const placement = openPlacement(state, bringSnapshot('Workload B', 'sample'));
    const choice = placement.aim(null, near(of(state, 'terminal').b, 'right'));
    expect(placement.spot(choice)).toEqual({ targetId: of(state, 'terminal').id, side: 'right' });
    const next = run(state, ...placement.commit(choice));
    const tile = next.windows.find((w) => w.id === placement.id);
    expect(tile.b.x).toBeGreaterThan(of(next, 'terminal').b.x);
  });

  it('takes a window dropped on its middle inside it', () => {
    const state = run(desk('terminal'), A.addSnapshot(SNAPSHOT_APP, 'Held'), A.openLauncher());
    const held = state.windows.find((w) => w.t === 'Held');
    const placement = place(state, 'notes');
    const choice = placement.aim(null, middle(held.b));
    expect(placement.describe(choice)).toBe('Into Held');
    expect(placement.picture(choice).label).toBe('Move into Held');

    const next = run(state, ...placement.commit(choice));
    expect(of(next, 'notes').ws).toBe(held.room);
    expect(next.workspaces.current).toBe(1);
    expect(next.activeId).toBe(held.id);
    expect(next.launcherOpen).toBe(false);

    // The keyboard reads the middle the same way.
    let key = placement.first();
    key = placement.step({ ...key, drop: { targetId: held.id, zone: 'right' } }, 'center');
    expect(key.drop).toMatchObject({ zone: 'into', room: held.room });
  });

  it('can itself be put inside a snapshot', () => {
    const state = run(desk('terminal'), A.addSnapshot(SNAPSHOT_APP, 'Held'), A.openLauncher());
    const held = state.windows.find((w) => w.t === 'Held');
    const placement = openPlacement(state, bringSnapshot('Workload B', 'sample'));
    const choice = placement.aim(null, middle(held.b));
    expect(placement.spot(choice)).toEqual({ workspace: held.room });
  });
});

describe('focus view', () => {
  const focused = (...ids) => run(desk(...ids), A.closeLauncher(), A.setFocusView(true), A.openLauncher());
  const view = (state) => state.focusViews[state.workspaces.current];
  const places = (state) => viewPlaces(view(state), tree(state), state.env);

  it('shares the middle from a side of the tile there', () => {
    const state = focused('terminal', 'calculator');
    const at = view(state).at;
    const placement = place(state, 'notes');
    // Within the left zone of the middle tile, clear of the screen's edge.
    // The ring has made a seat for it, so aim at the middle as it is now drawn.
    const r = placement.picture(null).places.get(at).slot;
    expect(r.w).toBeLessThan(places(state).get(at).slot.w);
    const choice = placement.aim(null, { x: r.x + r.w * 0.25, y: r.y + r.h / 2 });
    expect(placement.describe(choice)).toMatch(/^Share the middle: left of /);

    const next = run(state, ...placement.commit(choice));
    expect(places(next).get(placement.id).index).toBe(0);
    expect(places(next).get(at).index).toBe(0);
    expect(places(next).get(placement.id).slot.x).toBeLessThan(places(next).get(at).slot.x);
  });

  it('replaces the middle tile from its centre', () => {
    const state = focused('terminal', 'calculator');
    const at = view(state).at;
    const placement = place(state, 'notes');
    const choice = placement.aim(null, middle(placement.picture(null).places.get(at).slot));
    expect(placement.describe(choice)).toMatch(/^Replace /);
    const next = run(state, ...placement.commit(choice));
    expect(view(next).at).toBe(placement.id);
    expect(places(next).get(at).index).toBeGreaterThan(0);
  });

  it.each([['left', 'left'], ['right', 'right'], ['up', 'top']])('goes %s from the keyboard and leaves the middle alone', (dir, side) => {
    const state = focused('terminal', 'calculator');
    const at = view(state).at;
    const placement = place(state, 'notes');
    const choice = placement.step(null, dir, true);
    expect(placement.describe(choice)).toBe(`Send to the ${side}`);
    const next = run(state, ...placement.commit(choice));
    expect(view(next).at).toBe(at);
    expect(next.activeId).toBe(at);
    const made = places(next).get(placement.id);
    const centre = places(next).get(at).slot;
    expect(made.index).toBeGreaterThan(0);
    if (side === 'left') expect(made.slot.x + made.slot.w).toBeLessThanOrEqual(centre.x);
    if (side === 'right') expect(made.slot.x).toBeGreaterThanOrEqual(centre.x + centre.w);
    if (side === 'top') expect(made.slot.y + made.slot.h).toBeLessThanOrEqual(centre.y);
  });

  it('shares and replaces the middle from the keyboard', () => {
    const state = focused('terminal', 'calculator');
    const at = view(state).at;
    const placement = place(state, 'notes');
    const left = placement.step(placement.first(), 'left');
    expect(placement.describe(left)).toMatch(/^Share the middle: left of /);
    expect(places(run(state, ...placement.commit(left))).get(placement.id).index).toBe(0);
    const swap = placement.step(left, 'center');
    expect(placement.describe(swap)).toMatch(/^Replace /);
    expect(run(state, ...placement.commit(swap)).focusViews[1].at).toBe(placement.id);
  });

  it('keeps a seat in the ring for an arriving tile, and commits nothing without a target', () => {
    const state = focused('terminal', 'calculator');
    const placement = place(state, 'notes');
    expect(placement.first().drop).toBeTruthy();
    expect(placement.picture(null).places.get(placement.id).index).toBeGreaterThan(0);
    expect(placement.commit(null)).toBeNull();
  });

  it('leaves the view alone until aimed, for a tile already in it', () => {
    const state = focused(single, 'calculator');
    expect(place(state, single).picture(null).places).toBeNull();
  });
});
