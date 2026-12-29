// Every check, one after another, and a table at the end.
//
//   node utilities/check_all.mjs            # all of them
//   node utilities/check_all.mjs bitmap     # the ones whose names include a word
//
// A check whose inputs are missing skips and prints why; SKIP is not a
// failure, and it is in the table.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { ROOT } from './load.mjs';

const CHECKS = [
  ['copies', 'js/mac-*.js are ratlizard/mac-files\', byte for byte'],
  ['archive', 'the container against mohawk_archive.py'],
  ['bundle', 'the Zomb\'s Lair bundle\'s 7-Zip archive against 7zz, byte for byte, and opened in the page'],
  ['bitmap', 'every tBMP frame against mohawk_bmp.py, pixel for pixel'],
  ['script', 'every SCRS and SCRB against mohawk_script.py, record for record'],
  ['resources', 'every other resource read to its last byte'],
  ['journey', 'the places, routes and names against the program and ScummVM'],
  ['town', 'Zoombiniville\'s rules, world and names against ScummVM and the program'],
  ['snoid', 'the snoids put together from their parts, against animate.py and every snoid script. The walk against ScummVM'],
  ['maker', 'the snoids\' idles, feet shows and walks as the Zoombini maker plays them'],
  ['write', 'writing an archive back, against mohawk_write.py byte for byte, and read back'],
  ['fleenmod', 'the Fleen-parts mod, plain and green, against mod_fleen_parts.py byte for byte, resources and EXE'],
  ['recolor', 'a part recolored, against mod_red_shaggy.py byte for byte, every part read back'],
  ['level4', 'the three level-4 patches and the practice seed to ZOOMBINI.EXE, against the workbench\'s patch scripts byte for byte'],
  ['abyss', 'the Abyss mod\'s three layouts in MAZE2, against mod_abyss_layouts.py byte for byte'],
  ['xref','the cross-references, every one there, and search across the disc'],
  ['save', 'a saved game and its roster, read as ScummVM reads them, against one made in the game'],
  ['feature', 'the sheet of every feature script, found by the numbering, and its sprites on the room'],
  ['music', 'every tune made into what QuickTime\'s instruments play, nothing left out, and two rendered'],
  ['puzzle', 'the twelve puzzles\' rules and deals against ScummVM and the program'],
  ['shot', 'screenshots read back, made here at every waiting place and taken in the game, against what a person read'],
  ['drawn', 'every puzzle drawn in the 1996 game\'s scene, against screenshots of the game pixel by pixel, and read back'],
  ['remake', 'the 2015 remake\'s Unity files against UnityPy, every object, text asset, sound and texture, its scenes and uniSWF clips, and opened in the page'],
  ['builds', 'the remake\'s builds side by side, each catalog and size against UnityPy, the table in the page, and the marks with Both on'],
  ['movie', 'the intro movies\' frames, palettes and sound against zbtools\' reader, pixel for pixel'],
  ['mountain', 'Mountain Rescue\'s disc read a piece at a time, and every picture against mr_bitmap.py and Pillow, pixel for pixel'],
  ['odyssey', 'Island Odyssey\'s disc read a piece at a time, and every bundle\'s entries and every frame against io_bundle.py, pixel for pixel'],
  ['page', 'index.html in headless Chrome, the map, zoomed into and out of, a view of every type, and the town in WebGL, desktop and phone'],
];
const filters = process.argv.slice(2);
const run = CHECKS.filter(([n]) => !filters.length || filters.some(w => n.includes(w)));
const rows = [];
for (const [name, what] of run) {
  const t0 = Date.now();
  process.stdout.write(`${name} … `);
  const r = spawnSync('node', [path.join(ROOT, 'utilities', name + '_check.mjs')], { cwd: ROOT, encoding: 'utf8', timeout: 900000 });
  const out = (r.stdout || '') + (r.stderr || '');
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  const ok = r.status === 0;
  const skipped = ok && /^SKIP/m.test(out) && !/^(?!SKIP|FAIL).+/m.test(out);
  const status = !ok ? 'FAIL' : skipped ? 'SKIP' : 'ok';
  console.log(`${status} (${secs} s)`);
  if (!ok) console.log(out.split('\n').filter(l => l.trim()).map(l => '    ' + l).join('\n'));
  rows.push({ name, what, status, secs });
}
console.log('');
for (const r of rows) console.log(`${r.status.padEnd(5)} ${r.name.padEnd(9)} ${String(r.secs).padStart(6)} s  ${r.what}`);
process.exit(rows.some(r => r.status === 'FAIL') ? 1 : 0);
