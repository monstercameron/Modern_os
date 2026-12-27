/**
 * The order of the start screen, as plain data: a list of app ids.
 * Every function returns a new board, or the same one when nothing changes.
 */

/**
 * A saved board made to agree with the apps that exist now.
 *
 * Boards saved while start-screen tiles could be stacked hold slots of
 * `{ appIds }`; those flatten, in order, back into one tile per app.
 *
 * `pinned` are tiles that belong at the front (saved layouts): one new to the
 * board goes after those already leading it. An app new to it goes at the end.
 */
export function reconcile(saved, appIds, pinned = []) {
  const unplaced = new Set([...pinned, ...appIds]);
  // delete() is true only the first time, which also drops duplicates.
  const board = (Array.isArray(saved) ? saved : [])
    .flatMap((entry) => (Array.isArray(entry?.appIds) ? entry.appIds : [entry]))
    .filter((id) => unplaced.delete(id));
  const fresh = pinned.filter((id) => unplaced.delete(id));
  let lead = 0;
  while (pinned.includes(board[lead])) lead += 1;
  return [...board.slice(0, lead), ...fresh, ...board.slice(lead), ...unplaced];
}

/** Put tile `from` just before or after tile `to`. */
export function move(board, from, to, side) {
  if (from === to || !board.includes(from) || !board.includes(to)) return board;
  const rest = board.filter((id) => id !== from);
  const at = rest.indexOf(to) + (side === 'after' ? 1 : 0);
  return [...rest.slice(0, at), from, ...rest.slice(at)];
}
