// Writes shell/components/lucide.js from the prototype's own copy of Lucide, so
// the shell draws exactly the same icons. Run after adding a name below:
//   node tools/icons.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const icons = join(root, '../node_modules/lucide-react/dist/esm/icons');
const target = join(root, 'shell/components/lucide.js');

const extra = `arrow-up-right arrow-up pipette arrow-down arrow-left arrow-right ellipsis bookmark-plus bot palette bell bell-off
bell-ring bluetooth wifi wifi-off volume volume-1 volume-2 volume-x battery moon sun settings-2 settings trash-2 check send
panel-right panel-bottom terminal chevron-up chevron-down square-split-horizontal app-window maximize maximize-2 minimize
minimize-2 layers layers-2 rotate-ccw pin pencil info refresh-cw folder-plus layout-template layout-grid plus minus search
skip-back skip-forward play pause music cpu keyboard eye-off eye move grip-horizontal square external-link lock power
log-out monitor sliders-horizontal zap hard-drive copy files list columns-2 rows-2 loader-circle circle-question-mark x
square-check-big message-circle users podcast database presentation newspaper file-type mic sticky-note brush menu
zoom-in move ellipsis corner-down-left sparkles chevrons-up-down download upload triangle-alert
square-pen star reply archive phone video video-off mic mic-off phone-off hash shuffle repeat heart eraser undo-2 file-code
table map-pin timer flag zoom-out rotate-cw rotate-ccw blocks circle-alert navigation smile pen-line
grid-3x3 arrow-up-down messages-square book-open`;

const source = readFileSync(target, 'utf8');
const head = source.slice(0, source.indexOf('var icons = {'));
const known = [...source.matchAll(/^ "([a-z0-9-]+)":/gm)].map((m) => m[1]);
const names = [...new Set([...known, ...extra.split(/\s+/).filter(Boolean)])].sort();

const escape = (value) => String(value).replace(/"/g, '\\"');
const lines = [];
for (const name of names) {
  const file = join(icons, `${name}.js`);
  if (!existsSync(file)) {
    console.log('no such icon:', name);
    continue;
  }
  let text = readFileSync(file, 'utf8');
  // Renamed icons re-export the new file.
  const alias = text.match(/export \{[^}]*default[^}]*\} from '\.\/([a-z0-9-]+)\.js'/);
  if (alias) text = readFileSync(join(icons, `${alias[1]}.js`), 'utf8');
  const array = text.match(/const __iconNode = (\[[\s\S]*?\]);\n/);
  if (!array) {
    console.log('unreadable:', name);
    continue;
  }
  // Plain data: [["tag", { attr: "value", ... }], ...]
  const nodes = [...array[1].matchAll(/\[\s*"([a-z]+)",\s*\{([\s\S]*?)\}\s*\]/g)];
  const svg = nodes
    .map(([, tag, body]) => {
      const attributes = [...body.matchAll(/([a-zA-Z0-9]+): "([^"]*)"/g)]
        .filter(([, key]) => key !== 'key')
        .map(([, key, value]) => `${key}="${value}"`)
        .join(' ');
      return `<${tag} ${attributes}/>`;
    })
    .join('');
  lines.push(` "${name}": "${escape(svg)}"`);
}

// The prototype's own focus view mark.
lines.push(` "ring": "${escape('<rect x="7" y="7" width="10" height="10"/><path d="M9 3h6M9 21h6M3 9v6M21 9v6"/>')}"`);

writeFileSync(target, `${head}var icons = {\n${lines.join(',\n')}\n};\n`);
console.log(lines.length, 'icons');
