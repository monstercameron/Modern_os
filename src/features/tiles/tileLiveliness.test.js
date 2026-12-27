import { describe, it, expect } from 'vitest';
import { resolveTileLiveliness, parseSpan } from './tileLiveliness.js';

/** A tile as the board would size it at a given zoom. */
const at = (span, zoom = 1) => {
  const [cols, rows] = span.split('x');
  return resolveTileLiveliness({
    size: `col-span-${cols} row-span-${rows}`,
    colWidth: Math.round(168 * zoom),
    rowHeight: Math.round(96 * zoom),
    zoom,
  });
};

describe('tile shape', () => {
  it('parses spans and measures pixels with gaps', () => {
    expect(parseSpan('col-span-3 row-span-2')).toEqual({ cols: 3, rows: 2 });
    const tile = at('2x2');
    expect([tile.pixelWidth, tile.pixelHeight]).toEqual([344, 200]);
    expect(tile.aspectRatio).toBeCloseTo(1.72);
  });

  it.each([
    ['2x1', 'wide'], ['3x1', 'wide'], ['3x2', 'wide'],
    ['1x2', 'tall'], ['1x3', 'tall'],
    ['1x1', 'square'], ['2x2', 'square'], ['3x3', 'square'],
  ])('%s is %s', (span, shape) => {
    expect(at(span).shape).toBe(shape);
  });
});

describe('tile liveliness', () => {
  it('wakes a 1x1 up as it zooms in', () => {
    expect([0.5, 0.6, 1, 1.5, 2].map((z) => at('1x1', z).level))
      .toEqual(['icon', 'icon', 'glance', 'interactive', 'interactive']);
  });

  it('makes large tiles rich from 110%', () => {
    for (const span of ['2x2', '3x2']) {
      expect(at(span, 1).level).toBe('interactive');
      expect(at(span, 1.1).level).toBe('rich');
    }
  });

  it('never gains liveliness by zooming out', () => {
    for (const span of ['1x1', '2x1', '1x2', '2x2', '3x2', '3x3']) {
      const tiers = [2, 1.5, 1.1, 1, 0.75, 0.6, 0.5].map((z) => at(span, z).tier);
      expect(tiers, span).toEqual([...tiers].sort((a, b) => b - a));
    }
  });

  it('strips an icon-only tile bare', () => {
    const tile = at('1x1', 0.5);
    expect(tile.controls).toEqual({
      visibility: 'none', layout: 'none', maxControls: 0, showLabels: false, showCornerMenu: false,
    });
    expect(tile.feed.detail).toBe('none');
  });

  it('shows information but no controls at a glance', () => {
    const tile = at('1x1');
    expect(tile.controls).toMatchObject({ visibility: 'none', maxControls: 0, showCornerMenu: true });
    expect(tile.feed.detail).toBe('metric');
  });

  it('lays controls out by shape', () => {
    expect(at('2x1').controls).toMatchObject({ visibility: 'hover', layout: 'horizontal-strip', maxControls: 4, showLabels: true });
    expect(at('1x2').controls).toMatchObject({ visibility: 'hover', layout: 'vertical-stack', showLabels: false });
    expect(at('1x1', 1.5).controls).toMatchObject({ layout: 'icon-pill', maxControls: 2, showLabels: false });
    expect(at('2x2', 1.2).controls).toMatchObject({ visibility: 'always', layout: 'toolbar', maxControls: 4 });
    expect(at('2x2', 1.2).feed.detail).toBe('full');
  });
});
