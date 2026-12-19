// The Abyss mod (js/zb-mod-abyss.js) against the workbench's
// tools/mod_abyss_layouts.py:
//
//   - the disc's MAZE2 reads as stock for each of the three layouts;
//   - its three changes, put into MAZE2 as an edit on the page is
//     (zbWriteArchive), give the script's archive, byte for byte;
//   - in that archive the three layouts read as changed, and the mod
//     leaves them as they are;
//   - each changed layout reads (zbMaze2ParseLayout), with its records
//     where the script's docstring puts them;
//   - a layout with other words reads as other, and the mod leaves it.
//
// The script's archive is utilities/.abyss-mod.mhk, removed afterwards.
// The script is in $ZB_TOOLS, or reference/tools.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { site, ROOT, haveDisc, archiveBytes } from './load.mjs';

let fails = 0;
const fail = m => { if (fails++ < 20) console.log('FAIL ' + m); };
if (!haveDisc()) { console.log('SKIP: needs reference/disc/DATA'); process.exit(0); }
const tools = process.env.ZB_TOOLS || path.join(ROOT, 'reference', 'tools');
const S = site();
const stock = archiveBytes('MAZE2');
const arc = S.openMohawk(stock);

const mod = S.zbAbyssMod(arc);
for (const id of S.ZB_ABYSS_MOD_IDS) if (mod.states[id] !== 'stock') fail(`the disc's REGS ${id} reads as ${mod.states[id]}, not stock`);
if (mod.changes.length !== 3) fail(`the mod makes ${mod.changes.length} changes, not 3`);
const written = S.zbWriteArchive(stock, mod.changes);

const out = path.join(ROOT, 'utilities', '.abyss-mod.mhk');
const src = path.join(ROOT, 'reference', 'disc', 'DATA', 'MAZE2.MHK');
const r = spawnSync('python3', [path.join(tools, 'mod_abyss_layouts.py'), src, out], { encoding: 'utf8', cwd: tools });
if (r.status !== 0) { console.log(`SKIP: mod_abyss_layouts.py did not run, ${String(r.stderr).trim().split('\n').pop()}`); process.exit(0); }
const expected = new Uint8Array(fs.readFileSync(out));
fs.rmSync(out);
let first = -1;
for (let i = 0; i < Math.max(expected.length, written.length); i++) if (expected[i] !== written[i]) { first = i; break; }
if (first >= 0) fail(`the page's MAZE2 (${written.length} bytes) differs from the script's (${expected.length}) from byte ${first}`);

const changed = S.openMohawk(written);
const again = S.zbAbyssMod(changed);
for (const id of S.ZB_ABYSS_MOD_IDS) if (again.states[id] !== 'changed') fail(`the changed REGS ${id} reads as ${again.states[id]}`);
if (again.changes.length) fail('the mod changes a MAZE2 it has already changed');

// The docstring's changes, read back from the layouts (row is across, col down).
const cell = (layout, row, col) => layout.cells.find(c => c.row === row && c.col === col && c.type <= 7);
const L = id => S.zbMaze2ParseLayout(id, S.parseRegs(changed.get('REGS', id)));
const expect = (id, row, col, type, dir, what) => {
  const c = cell(L(id), row, col);
  if (!c || c.type !== type || c.dir !== dir) fail(`REGS ${id}: ${what} is ${c ? `type ${c.type} pointing ${c.dir}` : 'missing'}`);
};
expect(16603, 4, 9, 2, 0, 'the feature arrow at 4 across and 9 down');
expect(16605, 5, 2, 2, 3, 'the feature arrow at 5 across and 2 down');
for (const id of [16605, 16609]) {
  expect(id, 1, 4, 3, 2, 'the white arrow at 1 across and 4 down');
  expect(id, 2, 1, 3, 1, 'the white arrow at 2 across and 1 down');
}
expect(16605, 5, 4, 3, 2, 'the white arrow at 5 across and 4 down');
const before = S.zbMaze2ParseLayout(16605, S.parseRegs(arc.get('REGS', 16605)));
const after = L(16605), arrows = l => l.cells.filter(c => c.type === 2);
if (arrows(after)[4].col !== arrows(before)[5].col || arrows(after)[5].col !== arrows(before)[4].col) fail('REGS 16605: feature arrows E and F are not swapped');

// A layout with other words is left as it is.
const words = Array.from(S.parseRegs(arc.get('REGS', 16603)));
words[10 + 10 * 6 + 8] = 2;
if (S.zbAbyssModState(16603, words) !== 'other') fail('a layout with other words does not read as other');
let stopped = false;
try { S.zbAbyssModLayout(16603, words); } catch { stopped = true; }
if (!stopped) fail('a layout with other words was changed');

if (fails) { console.log(`${fails} failures`); process.exit(1); }
console.log(`OK: the three layouts the same as the script's, ${written.length} bytes, read back as changed`);
