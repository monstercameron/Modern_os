// The prototype's sample sources.
export const CODE_FILES = {
  'App.jsx': `export default function App() {
  const { actId, openA, act } = useWindowManager();
  return <Desktop active={actId} onOpen={openA} onAction={act} />;
}`,
  'utils.js': `export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
export const uid = () => Math.random().toString(36).slice(2, 8);`,
  'bsp.js': `export function insert(tree, id, targetId, rects) {
  if (!tree) return leaf(id);
  const rect = rects.get(targetId);
  // Split along the longer axis so panes trend toward square.
  const dir = !rect || rect.w >= rect.h ? 'v' : 'h';
  return replace(tree, targetId, split(dir, leaf(targetId), leaf(id)));
}`,
  'reducer.js': `case T.WINDOW_OPEN: {
  const win = { id, appId: app.id, ws: workspace, floating: false };
  const withWindow = { ...state, windows: [...state.windows, win] };
  return reconcileActive(raise(retile(withWindow, workspace), id));
}`,
  'theme.js': `export function themeToCssVars(input) {
  const t = normalizeTheme(input);
  vars['--theme-radius'] = t.radius + 'px';
  vars['--theme-border-width-focus'] =
    (t.borderWidth > 1 ? t.borderWidth + 2 : t.borderWidth) + 'px';
  return vars;
}`,
};
