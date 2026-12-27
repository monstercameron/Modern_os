import { Children, Fragment } from 'react';

/** The separate actions in what an app passed as its toolbar. */
export function flattenActions(node, prefix = '') {
  return Children.toArray(node).flatMap((child, i) => {
    const key = `${prefix}${child.key ?? i}`;
    return child.type === Fragment
      ? flattenActions(child.props.children, key)
      : [{ key, node: child }];
  });
}

/** Accent buttons, and anything marked data-primary, are the last to be put away. */
export const isPrimaryAction = (node) => (
  node?.props?.variant === 'accent' || node?.props?.['data-primary'] !== undefined
);

/**
 * Which actions do not fit.
 *
 * Primary ones claim room first, then the rest in order. The first that does not
 * fit ends it, so what goes into the menu is predictable: no small button
 * jumping the queue past a wide one.
 *
 * @returns {number[]} indices to put in the menu, in their original order
 */
export function fitActions(widths, primary, available, gap, moreWidth) {
  const total = widths.reduce((sum, w) => sum + w, 0) + gap * Math.max(0, widths.length - 1);
  if (total <= available) return [];
  const order = widths.map((_, i) => i).sort((a, b) => Number(primary[b]) - Number(primary[a]) || a - b);
  const shown = new Set();
  let used = moreWidth;
  for (const i of order) {
    if (used + gap + widths[i] > available) break;
    used += gap + widths[i];
    shown.add(i);
  }
  return widths.map((_, i) => i).filter((i) => !shown.has(i));
}
