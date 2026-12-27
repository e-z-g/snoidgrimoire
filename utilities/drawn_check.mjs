// The puzzles drawn in the 1996 game's scene (js/zb-shot-1996-pieces.js),
// against screenshots of the game. For each screenshot there are two
// comparisons, the drawing of its state with it, pixel by pixel, and the
// drawing's state, read like a screenshot's, with its state. Three of the
// screenshots are not at the game's size, so for those only the states are
// compared.
//
//   node utilities/drawn_check.mjs                 # all of them, four at a time
//   node utilities/drawn_check.mjs hotel-level3    # those whose names include a word
//
// Inputs: reference/disc/DATA and reference/screenshots (or $ZB_SCREENSHOTS).
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { site, pageScripts, archiveBytes, archiveNames, haveDisc, REF } from './load.mjs';
import { readPng } from './png.mjs';

const DIR = process.env.ZB_SCREENSHOTS || path.join(REF, 'screenshots');
// Each screenshot with the least share of its pixels that are the same in the
// drawing. Most of the others are the waiting Zoombinis, which stand elsewhere,
// and the buttons in the corner.
const SHOTS = [['pizza-level4-eight', 0.95], ['ferry-level2-full', 0.98], ['lilly-level1-start', 0.98], ['slides-l3-mid', 0.95], ['fleens-level2-seven', 0.95],
  ['hotel-level2-three', 0.95], ['hotel-far-level3', 0.97], ['net-level3-hits', 0.94], ['caves-l3-all', 0.97], ['smoke-level4-placed', 0.98], ['smoke-level1-mirror', 0.94], ['bridge-tumble-air', 0.91], ['bridge-crossed', 0], ['caves-reddit', 0], ['abyss-band', 0]];
if (!haveDisc() || !fs.existsSync(path.join(DIR, SHOTS[0][0] + '.png'))) { console.log('SKIP: needs reference/disc/DATA and the screenshots'); process.exit(0); }

const one = process.argv.find(a => a.startsWith('--one='));
if (!one) {
  const words = process.argv.slice(2), left = SHOTS.filter(([n]) => !words.length || words.some(w => n.includes(w)));
  let bad = 0;
  await Promise.all([1, 2, 3, 4].map(async () => {
    for (let s; (s = left.shift());) bad += await new Promise(done => {
      const p = spawn('node', [fileURLToPath(import.meta.url), '--one=' + s[0]], { stdio: 'inherit' });
      p.on('close', code => done(code ? 1 : 0));
    });
  }));
  process.exit(bad ? 1 : 0);
}

const name = one.slice(6), least = SHOTS.find(([n]) => n === name)[1], fails = [];
const S = site({ files: pageScripts().filter(f => f.startsWith('js/') && !f.startsWith('js/page-')) });
const archives = new Map(archiveNames().map(n => [n, S.openMohawk(archiveBytes(n))]));
const shot = readPng(new Uint8Array(fs.readFileSync(path.join(DIR, name + '.png'))));
const read = S.zbShotRead(shot.rgba, shot.width, shot.height, archives), arc = archives.get(read.place);
const drawn = S.zb1996Scene(arc, archives.get('ZOOMBINI'), read.place, read.puzzle, read.zoombinis);
const stored = S.zbPalette(S.parsePaletteResource(arc.get('SHPL', drawn.picture), 'SHPL'));
const colors = win => { const p = win ? S.zbWindowsPalette(stored) : stored; return drawn.shade ? drawn.shade(p) : p; };
const N = 640 * 480;
let share = 0;
if (least) for (const win of [false, true]) {
  const pal = colors(win);
  let n = 0;
  for (let i = 0; i < N; i++) if ([0, 1, 2].every(k => pal[drawn.pixels[i]][k] >> 2 === shot.rgba[4 * i + k] >> 2)) n++;
  share = Math.max(share, n / N);
}
if (share < least) fails.push(`${(100 * share).toFixed(2)}% of the pixels are the same. The least is ${100 * least}%.`);

const rgba = new Uint8Array(4 * N), pal = colors(true);
for (let i = 0; i < N; i++) rgba.set([...pal[drawn.pixels[i]].slice(0, 3), 255], 4 * i);
const back = S.zbShotRead(rgba, 640, 480, archives);
// In the readings of the cliffs, the caves and the Abyss there is no state, so here it is each
// Zoombini's place across, or the squares of the grid. An unread trait is a "?", and it goes with any value. So does one hidden on
// the Fleens' branch. The crowd that waits is no part of the puzzle, and at Fleens! the pairs
// (the beehive) need every trait on the branch.
const code = z => S.ZB_TRAIT_KINDS.map(t => z.traits[t] ?? '?').join('');
const state = r => {
  const P = r.puzzle, s = P.state || (P.cells ? { seats: P.seats, cells: P.cells.map(c => [c.row, c.col, c.type, c.dir, c.color, c.kind, c.value]) } : P.through ? { through: P.through.flat().filter(z => z.where).map(z => [z.where.cave, z.where.slot, code(z)]) } : { pegsGone: P.pegsGone, upper: P.upper.map(code), lower: P.lower.map(code) });
  const v = JSON.parse(JSON.stringify(s));
  for (const k of ['waiting', 'moving', 'beehive']) delete v[k];
  return v;
};
const same = (a, b) => ((a === null || b === null) && (a || b || []).length === 4 ? true : typeof a === 'string' && typeof b === 'string' && a.length === 4 ? [...a].every((c, i) => c === b[i] || c === '?' || b[i] === '?')
  : a && b && typeof a === 'object' && typeof b === 'object' ? Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => same(a[k], b[k])) : a === b);
let parts = 0;
if (back.place !== read.place) fails.push(`The place in the drawing is ${back.place}.`);
else {
  const expected = state(read), actual = state(back);
  for (const k of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
    if (same(expected[k], actual[k])) parts++;
    else fails.push(`${k} is ${JSON.stringify(actual[k])} in the drawing and ${JSON.stringify(expected[k])} in the screenshot`);
  }
}
if (drawn.left) fails.push(`${drawn.left} Zoombinis are left out`);
console.log(`${fails.length ? 'FAIL' : 'ok'} ${name}: ${least ? (100 * share).toFixed(2) + '% of the pixels, ' : ''}${parts} parts of the state the same`);
for (const f of fails) console.log('  ' + f.slice(0, 900));
process.exit(fails.length ? 1 : 0);
