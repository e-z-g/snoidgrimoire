// The level-4 patches (js/zb-mod-level4.js) against the workbench's patch
// scripts, tools/mod_cliffs_one.py, mod_caves_one.py and mod_pizza_share.py:
//
//   - each patch put in alone gives the installed ZOOMBINI.EXE
//     (reference/zombs-lair) the script's bytes, byte for byte;
//   - all three together change the bytes each changes alone, and no others;
//   - a program already patched reads as patched and comes back unchanged;
//   - a program with other bytes there reads as other and stops the patch.
//
// The scripts' output here is the patched program on standard output, so
// no file is written. The scripts are in $ZB_TOOLS, or reference/tools.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { site, REF, ROOT } from './load.mjs';

let fails = 0;
const fail = m => { if (fails++ < 20) console.log('FAIL ' + m); };
const exePath = path.join(REF, 'zombs-lair', 'HDD', 'ZOOMBINI', 'ZOOMBINI.EXE');
if (!fs.existsSync(exePath)) { console.log('SKIP: no reference/zombs-lair/HDD/ZOOMBINI/ZOOMBINI.EXE'); process.exit(0); }
const tools = process.env.ZB_TOOLS || path.join(ROOT, 'reference', 'tools');
const S = site();
const exe = new Uint8Array(fs.readFileSync(exePath));
const SCRIPTS = { cliffs: 'mod_cliffs_one.py', caves: 'mod_caves_one.py', pizza: 'mod_pizza_share.py' };

const differ = (a, b) => { const out = []; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) out.push(i); return out; };
const states = S.zbLevel4State(exe);
for (const name of Object.keys(SCRIPTS)) if (states[name] !== 'stock') fail(`the installed program reads as ${states[name]} for ${name}, not stock`);

const alone = {};
for (const [name, script] of Object.entries(SCRIPTS)) {
  const r = spawnSync('python3', [path.join(tools, script), exePath, '/dev/stdout'], { maxBuffer: 1 << 22 });
  if (r.status !== 0) { console.log(`SKIP: ${script} did not run, ${String(r.stderr).trim().split('\n').pop()}`); process.exit(0); }
  const expected = new Uint8Array(r.stdout.subarray(0, exe.length));
  const actual = S.zbLevel4Patch(exe, [name]);
  const wrong = differ(actual, expected);
  if (wrong.length) fail(`${name}: ${wrong.length} bytes differ from ${script}'s, the first at 0x${wrong[0].toString(16)}`);
  alone[name] = differ(exe, expected);
  if (S.zbLevel4State(actual)[name] !== 'patched') fail(`${name}: the patched program does not read as patched`);
  if (differ(S.zbLevel4Patch(actual, [name]), actual).length) fail(`${name}: a patched program is different after patching again`);
}

const all = S.zbLevel4Patch(exe, Object.keys(SCRIPTS));
const changed = differ(exe, all), union = new Set(Object.values(alone).flat());
if (changed.length !== union.size || changed.some(i => !union.has(i))) fail(`all three together change ${changed.length} bytes, not the ${union.size} they change alone`);

const other = new Uint8Array(exe);
const [at] = S.ZB_LEVEL4_PATCHES.caves[0];
other[at] ^= 0xff;
if (S.zbLevel4State(other).caves !== 'other') fail('a program with other bytes does not read as other');
let stopped = false;
try { S.zbLevel4Patch(other, ['caves']); } catch { stopped = true; }
if (!stopped) fail('a program with other bytes was patched');

// Practice mode from a seed, against tools/mod_practice_seed.py: two seeds,
// the second on the first's output, as the script reseeds a patched program.
const seedOut = (src, seed) => {
  const r = spawnSync('python3', [path.join(tools, 'mod_practice_seed.py'), src, '/dev/stdout', String(seed)], { maxBuffer: 1 << 22 });
  return r.status === 0 ? new Uint8Array(r.stdout.subarray(0, exe.length)) : null;
};
let seedBytes = 0;
if (S.zbPracticeSeedState(exe).state !== 'stock') fail('the installed program does not read as stock for the practice seed');
const first = seedOut(exePath, 12345);
if (!first) fail('mod_practice_seed.py did not run');
else {
  const mine = S.zbPracticeSeedPatch(exe, 12345), wrong = differ(mine, first);
  if (wrong.length) fail(`practice seed 12345: ${wrong.length} bytes differ from the script's, the first at 0x${wrong[0].toString(16)}`);
  seedBytes = differ(exe, first).length;
  const st = S.zbPracticeSeedState(mine);
  if (st.state !== 'patched' || st.seed !== 12345) fail(`practice seed: the patched program reads as ${st.state} with seed ${st.seed}`);
  const again = S.zbPracticeSeedPatch(mine, 0xdeadbeef);
  const tmp = path.join(ROOT, 'utilities', '.level4-seed.exe');
  fs.writeFileSync(tmp, mine);
  const second = seedOut(tmp, 0xdeadbeef);
  fs.rmSync(tmp);
  if (!second || differ(again, second).length) fail('practice seed: reseeding a patched program differs from the script\'s');
  if (S.zbPracticeSeedState(again).seed !== 0xdeadbeef) fail('practice seed: the new seed does not read back');
  const both = S.zbPracticeSeedPatch(all, 12345);
  if (differ(both, all).length !== seedBytes || S.zbLevel4State(both).cliffs !== 'patched') fail('practice seed: with the level-4 patches it changes other bytes');
  const bad = new Uint8Array(exe); bad[S.ZB_PRACTICE_SEED_PATCH[2][0]] ^= 0xff;
  let refused = false;
  try { S.zbPracticeSeedPatch(bad, 1); } catch { refused = true; }
  if (!refused || S.zbPracticeSeedState(bad).state !== 'other') fail('practice seed: a program with other bytes was patched');
}

console.log(`level 4: ${Object.entries(alone).map(([k, v]) => `${k} ${v.length} bytes`).join(', ')}, each the script's, and ${changed.length} together. The practice seed is ${seedBytes} bytes, the script's for two seeds.`);
if (fails) { console.log(`${fails} failed`); process.exit(1); }
console.log('ok');
