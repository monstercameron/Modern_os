/**
 * The made-up file system behind the Files app: folders by path, each a list of
 * entries. Nothing here touches the disk.
 */
import { FILES } from './demoData.js';
import { getExample, setExample } from './exampleData.js';

const entry = (name, type, size = '—', modified = 'Today') => ({ id: name, name, type, size, modified });

export const ROOTS = ['desktop', 'src', 'docs', 'public', 'downloads', 'node_modules'];

export const SEED_FOLDERS = {
  desktop: [],
  src: FILES.map((f) => ({ ...f, id: f.name })),
  'src/kernel': [entry('reducer.js', 'code', '18 KB', '10 min ago'), entry('selectors.js', 'code', '3 KB', 'Yesterday')],
  'src/features': [entry('apps', 'folder'), entry('launcher', 'folder')],
  'src/services': [entry('keymap.js', 'code', '7 KB', 'Mon'), entry('persistence.js', 'code', '2 KB', 'Mon')],
  docs: [entry('architecture.md', 'doc', '6 KB', 'Yesterday'), entry('changelog.md', 'doc', '2 KB', 'Mon')],
  public: [entry('favicon.svg', 'image', '1 KB', 'Mon')],
  downloads: [entry('modern-os-0.4.tar.gz', 'doc', '48.2 MB')],
  node_modules: [entry('react', 'folder'), entry('vite', 'folder')],
};

/** "New folder", then "New folder 2", and so on. */
const freeName = (list, stem, ext = '') => {
  let name = `${stem}${ext}`;
  for (let n = 2; list.some((e) => e.name === name); n += 1) name = `${stem} ${n}${ext}`;
  return name;
};

export function createEntry(folders, path, type) {
  const list = folders[path] ?? [];
  const name = type === 'folder' ? freeName(list, 'New folder') : freeName(list, 'Untitled', '.md');
  const made = entry(name, type === 'folder' ? 'folder' : 'doc', type === 'folder' ? '—' : '0 KB', 'just now');
  return { folders: { ...folders, [path]: [...list, made] }, name };
}

/** Everything under `path/name` moves to `to`, or goes if `to` is null. */
function moveSubtree(folders, from, to) {
  return Object.fromEntries(Object.entries(folders).flatMap(([key, list]) => {
    if (key !== from && !key.startsWith(`${from}/`)) return [[key, list]];
    return to === null ? [] : [[to + key.slice(from.length), list]];
  }));
}

export const nameProblem = (list, from, to) => {
  const name = to.trim();
  if (!name) return 'Give it a name.';
  if (name.includes('/')) return 'A name cannot contain "/".';
  if (name !== from && list.some((e) => e.name === name)) return `"${name}" already exists here.`;
  return null;
};

export function renameEntry(folders, path, from, to) {
  const name = to.trim();
  if (nameProblem(folders[path] ?? [], from, name)) return folders;
  const moved = moveSubtree(folders, `${path}/${from}`, `${path}/${name}`);
  return {
    ...moved,
    [path]: moved[path].map((e) => (e.name === from ? { ...e, id: name, name, modified: 'just now' } : e)),
  };
}

export function deleteEntry(folders, path, name) {
  const kept = moveSubtree(folders, `${path}/${name}`, null);
  return { ...kept, [path]: (kept[path] ?? []).filter((e) => e.name !== name) };
}

/** The desktop's "New Folder". Returns its name. */
export function createDesktopFolder() {
  const made = createEntry(getExample('files', SEED_FOLDERS), 'desktop', 'folder');
  setExample('files', SEED_FOLDERS, made.folders);
  return made.name;
}

const SAMPLE_TEXT = {
  'design-notes.md': '# Design notes\n\n- The shell is the product.\n- Tiles stay square.\n- Every window can be driven from the keyboard.\n',
  'architecture.md': '# Architecture\n\nA pure reducer owns windows and workspaces; the UI reads it through selectors.\n',
  'changelog.md': '# Changelog\n\n- Tiling: dwindle BSP\n- Theme: motion levels\n',
  'session-data.csv': 'session,minutes,windows\n1,4.2,3\n2,6.1,5\n3,1.8,1\n',
};

/** What the preview shows: invented contents, never a real file. */
export const sampleContents = (name) => SAMPLE_TEXT[name]
  ?? (/\.(md|txt|csv|json|js)$/.test(name) ? `Example contents of ${name}.\n` : null);
