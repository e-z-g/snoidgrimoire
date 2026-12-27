// The screenshot reader (js/zb-shot.js), three ways:
//
//   - screenshots made here: a band dealt at each place drawn at its
//     waiting places in the program (ZB_WAITING), over the place's picture, in
//     the Windows colors and the stored ones, enlarged by several factors
//     with each pixel copied, and some cropped. The reader finds the place,
//     the offset and every Zoombini, and reads no trait wrong. A Zoombini
//     mostly behind others may go unread or have a trait inferred, and those
//     are counted;
//   - tumbling Zoombinis made here: every pose of every place's tumbles,
//     with its dust and stars, exact and with smoothing;
//   - screenshots taken in the game, in reference/screenshots (or
//     $ZB_SCREENSHOTS), each with a .json beside it of what a person read
//     off it by eye: the place, each Zoombini's origin and traits (four
//     digits, as in zbBandCode), for the cliffs the pegs gone
//     and the rule, for the caves the guardians' rules, and for a reader
//     in a separate file its `state`. With "smooth": 1.5 the check also
//     reads the screenshot enlarged that much with smoothing. The reader
//     matches all of it. Five of them are also read inside a larger
//     picture, stretched, or in a color profile (FRAMED).
//
//   node utilities/shot_check.mjs        # all
//   node utilities/shot_check.mjs -v     # and every Zoombini read
//   node utilities/shot_check.mjs --taken   # the screenshots taken in the game alone,
//                                        # with --match=^c those whose names start with c
//   node utilities/shot_check.mjs --tumbling  # the tumbling Zoombinis alone,
//                                        # with --only=BRIDGE,NET those at two places
//   node utilities/shot_check.mjs --framed  # the five in a larger picture or changed
//
// The screenshots taken in the game are game-derived, so they are in
// zoombini-reference, not here.
import fs from 'node:fs';
import path from 'node:path';
import { site, archiveBytes, archiveNames, haveDisc, REF } from './load.mjs';
import { readPng } from './png.mjs';

const TRAITS = ['hair', 'eyes', 'nose', 'feet'];
const DIR = process.env.ZB_SCREENSHOTS || path.join(REF, 'screenshots');
if (!haveDisc()) {
  console.log('SKIP: needs reference/disc/DATA');
  process.exit(0);
}
const verbose = process.argv.includes('-v');
let failures = 0;
const fail = m => { failures++; console.log('FAIL', m); };
const S = site();
const archives = new Map(archiveNames().map(n => [n, S.openMohawk(archiveBytes(n))]));
const sheet = S.zbSnoidSheet(archives.get('ZOOMBINI'));
const code = t => TRAITS.map(k => t[k] ?? '?').join('');

// ---- screenshots made here --------------------------------------------------

/* A place's picture with a band standing at its waiting places, as 640 x 480
   indices, and where each Zoombini stands. */
let scenePicture = null;
function scene(key, band, level = 1) {
  const arc = archives.get(key), pic = S.zbPlacePicture(arc, key, 1);
  const frame = S.decodeBitmapResource(arc.get('tBMP', pic.layers[0].id)).frames[0];
  const pixels = Uint8Array.from(frame.pixels);
  scenePicture = frame.pixels;
  const placed = S.zbBandWaiting(key, band);
  for (const p of placed) {
    for (const part of S.zbZoombiniPlacements(sheet, p.z)) {
      const f = sheet.frames[part.frame];
      for (let y = 0; y < f.height; y++) {
        for (let x = 0; x < f.width; x++) {
          const v = f.pixels[y * f.width + x], X = p.x + part.x + x, Y = p.y + part.y + y;
          if (v && X >= 0 && Y >= 0 && X < 640 && Y < 480) pixels[Y * 640 + X] = v;
        }
      }
    }
  }
  const pal = S.zbPalette(S.parsePaletteResource(arc.get('SHPL', pic.palette), 'SHPL'));
  return { pixels, pal, placed, grid: key === 'MAZE2' ? abyss(arc, pixels, band, level) : null };
}
/* The Abyss's grid as dealt for the band, drawn under the band as
   in ScummVM's renderGridCells. Returns the deal's state. */
function abyss(arc, pixels, band, level) {
  const d = S.ZB_PUZZLES.get('MAZE2').deal(level, band, S.zbRandom(31 + level), {}, arc), st = d.state;
  const layout = S.zbMaze2Layout(arc, st.mazeLayoutRegsId), cells = S.zbMaze2Grid(layout, st.selectedPathSlots, st.waveGroupShapeBase).cells;
  const sprites = S.decodeBitmapResource(arc.get('tBMP', 5100)).frames;
  const rx = S.parseRegs(arc.get('REGS', 18000)), ry = S.parseRegs(arc.get('REGS', 18001)), at = S.parseRegs(arc.get('REGS', 16000));
  const under = Uint8Array.from(pixels);
  const draw = (shape, c) => {
    const f = sprites[shape - 1], X = at[2 * (c.row * 13 + c.col)] - rx[shape], Y = at[2 * (c.row * 13 + c.col) + 1] - ry[shape];
    for (let y = 0; y < f.height; y++) for (let x = 0; x < f.width; x++) {
      const v = f.pixels[y * f.width + x];
      if (v && X + x >= 0 && Y + y >= 0 && X + x < 640 && Y + y < 480) under[(Y + y) * 640 + X + x] = v;
    }
  };
  for (const c of cells) {
    const base = st.waveGroupShapeBase[c.group];
    if (c.type === 1) draw(2, c);
    else if (c.type >= 2 && c.type <= 4) {
      draw(base, c);
      c.ways.forEach((w, k) => { if (w) draw(base + k + 1, c); });
      draw(base + c.dir + 5, c);
      if (c.type === 2 && c.slot) draw(c.slot + 10, c);
    } else if (c.type === 5) draw(base + 9, c);
    else if (c.type === 6) draw(base + 19, c);
  }
  // the band stays over the grid: only the pixels still the picture's change
  for (let i = 0; i < pixels.length; i++) if (pixels[i] === scenePicture[i]) pixels[i] = under[i];
  return st;
}
/* What a reading of the Abyss must give for a grid drawn here. */
function abyssCheck(about, r, st) {
  const P = r.puzzle;
  if (!P || P.layout !== st.mazeLayoutRegsId) { fail(`${about}, the grid read as REGS ${P && P.layout}, not ${st.mazeLayoutRegsId}`); return; }
  if (JSON.stringify(P.slots) !== JSON.stringify(st.selectedPathSlots.slice(0, P.slots.length))) fail(`${about}, the feature arrows' slots read ${P.slots}, not ${st.selectedPathSlots}`);
  for (const c of P.cells) if (c.group > 1 && P.shapes[c.group] !== st.waveGroupShapeBase[c.group]) { fail(`${about}, group ${c.group} read ${P.shapes[c.group]}, not ${st.waveGroupShapeBase[c.group]}`); break; }
  if (P.turned.length) fail(`${about}, ${P.turned.length} arrows read as turned`);
}
/* The indices as a screenshot: in the Windows colors through a 6-bit DAC or
   in the stored ones, enlarged by `scale` with each pixel copied (screen
   pixel j shows frame pixel floor((j + 0.5) / scale)), without `cut` frame
   pixels at the left and top and `cutEnd` at the right and bottom. */
function shoot({ pixels, pal }, { windows, scale, cut = 0, cutEnd = 0 }) {
  const colors = windows ? S.zbWindowsPalette(pal).map(c => c.map(v => ((v >> 2) << 2) | (v >> 6))) : pal;
  const w = Math.floor((640 - cut - cutEnd) * scale), h = Math.floor((480 - cut - cutEnd) * scale);
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const sy = cut + Math.floor((y + 0.5) / scale);
    for (let x = 0; x < w; x++) {
      const c = colors[pixels[sy * 640 + cut + Math.floor((x + 0.5) / scale)]], o = 4 * (y * w + x);
      rgba[o] = c[0]; rgba[o + 1] = c[1]; rgba[o + 2] = c[2]; rgba[o + 3] = 255;
    }
  }
  return { rgba, width: w, height: h };
}

if (!['--smoothed', '--taken', '--framed', '--tumbling'].some(a => process.argv.includes(a))) {
  const ways = [
    { windows: true, scale: 1 }, { windows: false, scale: 1 }, { windows: true, scale: 2 },
    { windows: true, scale: 1.5, cut: 3 }, { windows: false, scale: 1.439, cut: 2, cutEnd: 4 },
  ];
  const keys = Object.keys(S.ZB_WAITING).filter(k => !S.ZB_WAITING[k].small);
  let read = 0, unread = 0, inferred = 0, all = 0;
  const t = Date.now();
  keys.forEach((key, i) => {
    const band = S.zbDealBand(S.zbRandom(1000 + i), 16), sc = scene(key, band, 4);
    const way = ways[i % ways.length], shot = shoot(sc, way);
    const r = S.zbShotRead(shot.rgba, shot.width, shot.height, archives);
    const about = `${key} (${way.windows ? 'Windows' : 'stored'} colors, x${way.scale}${way.cut ? `, cut ${way.cut}` : ''})`;
    if (r.place !== key) { fail(`${about} read as ${r.place}`); return; }
    if (r.dx !== (way.cut || 0) || r.dy !== (way.cut || 0)) fail(`${about} at (${r.dx}, ${r.dy}), not ${way.cut || 0}`);
    if (sc.grid) abyssCheck(about, r, sc.grid);
    if (r.windows !== way.windows) fail(`${about} read in the ${r.windows ? 'Windows' : 'stored'} colors`);
    for (const p of sc.placed) {
      all++;
      const z = r.zoombinis.find(g => g.x === p.x && g.y === p.y);
      if (!z) {
        // a Zoombini drawn wholly behind others, or off the part shown
        unread += 4;
        if (verbose) console.log(`  ${about}, none read at (${p.x}, ${p.y}), ${S.zbBandCode([p.z])}`);
        continue;
      }
      for (const k of TRAITS) {
        if (z.traits[k] == null) { unread++; continue; }
        const how = z.inferred && z.inferred[k] ? 'inferred' : 'read';
        if (z.traits[k] !== p.z[k]) fail(`${about}, (${p.x}, ${p.y}) has ${k} ${z.traits[k]} ${how}, not ${p.z[k]}`);
        else if (how === 'inferred') inferred++;
        else read++;
      }
    }
    const extra = r.zoombinis.filter(g => !sc.placed.some(p => g.x === p.x && g.y === p.y));
    for (const g of extra) fail(`${about}, a Zoombini read at (${g.x}, ${g.y}) where none stands`);
  });
  console.log(`Made here, ${keys.length} places and ${all} Zoombinis. ${read} traits read, ${inferred} inferred and ${unread} unread, in ${Date.now() - t} ms.`);
}

// ---- smoothed screenshots made here -------------------------------------------

/* The indices as a smoothed screenshot `w` x `h`: screen pixel (x, y)
   shows the frame between its pixels at ((x + 0.5) / scale + cutX,
   (y + 0.5) / scale + cutY), as a browser enlarges a picture with
   smoothing. */
function shootSmooth({ pixels, pal }, { windows, scale, cutX = 0, cutY = 0, w, h }) {
  const colors = windows ? S.zbWindowsPalette(pal).map(c => c.map(v => ((v >> 2) << 2) | (v >> 6))) : pal;
  w = w || Math.floor((640 - cutX) * scale);
  h = h || Math.floor((480 - cutY) * scale);
  const rgba = new Uint8Array(w * h * 4);
  const at = (x, y) => colors[pixels[Math.min(479, Math.max(0, y)) * 640 + Math.min(639, Math.max(0, x))]];
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / scale + cutY - 0.5, y0 = Math.floor(v), fy = v - y0;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / scale + cutX - 0.5, x0 = Math.floor(u), fx = u - x0, o = 4 * (y * w + x);
      const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
      for (let k = 0; k < 3; k++) rgba[o + k] = Math.round((a[k] * (1 - fx) + b[k] * fx) * (1 - fy) + (c[k] * (1 - fx) + d[k] * fx) * fy);
      rgba[o + 3] = 255;
    }
  }
  return { rgba, width: w, height: h };
}

if (!['--exact', '--taken', '--framed', '--tumbling'].some(a => process.argv.includes(a))) {
  const ways = [
    { windows: true, scale: 1.325, crop: [310, 320] }, { windows: true, scale: 2 },
    { windows: false, scale: 1.6, crop: [500, 375] }, { windows: true, scale: 1.25, bars: 120 },
  ];
  const keys = Object.keys(S.ZB_WAITING).filter(k => !S.ZB_WAITING[k].small);
  let read = 0, unread = 0, all = 0;
  const t = Date.now();
  const only = (process.argv.find(a => a.startsWith('--only=')) || '').slice(7);
  keys.forEach((key, i) => {
    if (only && key !== only) return;
    const band = S.zbDealBand(S.zbRandom(2000 + i), 16), sc = scene(key, band, 3), way = { ...ways[i % ways.length] };
    if (way.crop) {
      /* a part of the frame around the band */
      const xs = sc.placed.map(p => p.x), ys = sc.placed.map(p => p.y);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2 - 20;
      way.cutX = Math.round(Math.min(640 - way.crop[0], Math.max(0, cx - way.crop[0] / 2)));
      way.cutY = Math.round(Math.min(480 - way.crop[1], Math.max(0, cy - way.crop[1] / 2)));
      way.w = Math.floor(way.crop[0] * way.scale);
      way.h = Math.floor(way.crop[1] * way.scale);
    }
    let shot = shootSmooth(sc, way);
    if (way.bars) {
      /* black bars at the left and right, as a 4:3 frame has on a wide screen */
      const w = shot.width + 2 * way.bars, rgba = new Uint8Array(w * shot.height * 4);
      for (let y = 0; y < shot.height; y++) {
        for (let x = 0; x < w; x++) rgba[4 * (y * w + x) + 3] = 255;
        rgba.set(shot.rgba.subarray(4 * y * shot.width, 4 * (y + 1) * shot.width), 4 * (y * w + way.bars));
      }
      shot = { rgba, width: w, height: shot.height };
    }
    const t1 = Date.now();
    const r = S.zbShotRead(shot.rgba, shot.width, shot.height, archives);
    const about = `${key} smoothed (${way.windows ? 'Windows' : 'stored'} colors, x${way.scale}${way.crop ? `, from (${way.cutX}, ${way.cutY})` : ''})`;
    if (r.place !== key) { fail(`${about} read as ${r.place}`); return; }
    if (Math.abs(r.dx - (way.cutX || 0)) > 1 || Math.abs(r.dy - (way.cutY || 0)) > 1) fail(`${about} at (${r.dx}, ${r.dy})`);
    if (Math.abs(r.shot.scaleX / way.scale - 1) > 0.005 || Math.abs(r.shot.scaleY / way.scale - 1) > 0.005) fail(`${about} enlarged ${r.shot.scaleX} x ${r.shot.scaleY}`);
    if (r.windows !== way.windows) fail(`${about} read in the ${r.windows ? 'Windows' : 'stored'} colors`);
    if (sc.grid) abyssCheck(about, r, sc.grid);
    const near = (g, p) => Math.abs(g.x - p.x) <= 1 && Math.abs(g.y - p.y) <= 1;
    let here = 0;
    for (const p of sc.placed) {
      const shown = p.x >= (way.cutX || 0) && p.x < (way.cutX || 0) + (shot.width - 2 * (way.bars || 0)) / way.scale && p.y >= (way.cutY || 0) && p.y < (way.cutY || 0) + shot.height / way.scale;
      if (!shown) continue;
      all++;
      const z = r.zoombinis.find(g => near(g, p));
      if (!z) {
        unread += 4;
        if (verbose) console.log(`  ${about}, none read at (${p.x}, ${p.y}), ${S.zbBandCode([p.z])}`);
        continue;
      }
      here++;
      for (const k of TRAITS) {
        if (z.traits[k] == null) { unread++; continue; }
        if (z.traits[k] !== p.z[k]) fail(`${about}, (${p.x}, ${p.y}) has ${k} ${z.traits[k]}, not ${p.z[k]}`);
        else read++;
      }
    }
    for (const g of r.zoombinis.filter(g => !sc.placed.some(p => near(g, p)))) fail(`${about}, a Zoombini read at (${g.x}, ${g.y}) where none stands`);
    if (verbose) console.log(`  ${about}: ${here} Zoombinis read, blur ${r.shot.blur}, tolerance ${r.tolerance}, ${Date.now() - t1} ms`);
  });
  console.log(`Made here and smoothed, ${keys.length} places and ${all} Zoombinis. ${read} traits read and ${unread} unread, in ${Date.now() - t} ms.`);
}

// ---- tumbling Zoombinis made here ----------------------------------------------

/* Each place that has tumbles, with one Zoombini in each of its tumble's
   ticks that differ, drawn eight to a picture with their dust and stars.
   Every one is found at its place, with no trait wrong. One picture of
   each place is also read enlarged with smoothing. */
if (!['--exact', '--smoothed', '--taken', '--framed'].some(a => process.argv.includes(a))) {
  const tumble = S.zbSnoidSheet(archives.get('ZOOMBINI'), 'tumble'), only = (process.argv.find(a => a.startsWith('--only=')) || '').slice(7);
  for (const [key, arc] of archives) {
    if (only && !only.split(',').includes(key)) continue;
    const ticks = new Map(), t = Date.now(), random = S.zbRandom(3000);
    for (const { id } of arc.list('SCRS')) {
      const script = S.parseScript(arc.get('SCRS', id), 'SCRS');
      if (script.layout !== 2) continue;
      for (const facing of [0, 1]) {
        for (const tick of S.zbSnoidTicks(script, facing, key)) {
          const parts = S.zbSnoidParts(tick, true).filter(p => p.part !== 'effect');
          if (tick.layout === 2 && parts.length === 5) ticks.set(JSON.stringify([tick.facing, parts.map(p => [p.shape, p.x - parts[0].x, p.y - parts[0].y])]), { tick, body: parts[0] });
        }
      }
    }
    if (!ticks.size) continue;
    const list = [...ticks.values()], pic = S.zbShotPictures(arc, key).slice(-1)[0], count = { read: 0, unread: 0, smooth: 0, smoothUnread: 0 };
    const bare = S.decodeBitmapResource(arc.get('tBMP', pic.id)).frames[0].pixels, pal = S.zbPalette(S.parsePaletteResource(arc.get('SHPL', pic.palette), 'SHPL'));
    for (let from = 0; from < list.length; from += 8) {
      const pixels = Uint8Array.from(bare), band = S.zbDealBand(random, 8);
      const placed = list.slice(from, from + 8).map(({ tick, body }, i) => {
        const x = 90 + 150 * (i % 4), y = 130 + 200 * (i >> 2);
        for (const p of S.zbSnoidPlacements(tumble, band[i], tick)) {
          const f = tumble.frames[p.frame];
          for (let v = 0; v < f.height; v++) {
            for (let u = 0; u < f.width; u++) {
              const c = f.pixels[v * f.width + u], X = x - body.x + p.x + u, Y = y - body.y + p.y + v;
              if (c && X >= 0 && Y >= 0 && X < 640 && Y < 480) pixels[Y * 640 + X] = c;
            }
          }
        }
        return { x, y, z: band[i], shape: body.shape };
      });
      for (const smooth of from ? [false] : [false, true]) {
        const shot = smooth ? shootSmooth({ pixels, pal }, { windows: true, scale: 1.5 }) : shoot({ pixels, pal }, { windows: true, scale: 1 });
        const r = S.zbShotRead(shot.rgba, shot.width, shot.height, archives), about = `${key} tumbling${smooth ? ' x1.5 with smoothing' : ''}`;
        if (r.place !== key) { fail(`${about} read as ${r.place}`); continue; }
        for (const p of placed) {
          const slack = smooth ? 1 : 0, z = r.zoombinis.find(g => Math.abs(g.x - p.x) <= slack && Math.abs(g.y - p.y) <= slack);
          if (!z || !z.tumbling) { fail(`${about}, pose ${p.shape} at (${p.x}, ${p.y}) with ${S.zbBandCode([p.z])} is ${z ? 'read as standing' : 'unread'}`); continue; }
          for (const k of TRAITS) {
            if (z.traits[k] == null) { count[smooth ? 'smoothUnread' : 'unread']++; if (verbose) console.log(`  ${about}, pose ${p.shape} has ${k} ${p.z[k]} unread`); }
            else if (z.traits[k] !== p.z[k]) fail(`${about}, pose ${p.shape} at (${p.x}, ${p.y}) has ${k} ${z.traits[k]}, not ${p.z[k]}`);
            else count[smooth ? 'smooth' : 'read']++;
          }
        }
        for (const g of r.zoombinis) if (!placed.some(p => Math.abs(g.x - p.x) <= 1 && Math.abs(g.y - p.y) <= 1)) fail(`${about}, a Zoombini read at (${g.x}, ${g.y}) where none is drawn`);
      }
    }
    console.log(`Tumbling at ${key}, ${list.length} poses. ${count.read} traits read and ${count.unread} unread, and with smoothing ${count.smooth} read and ${count.smoothUnread} unread. ${Date.now() - t} ms.`);
  }
}

// ---- screenshots taken in the game --------------------------------------------

/* A reader's `state` against the .json's: every key the .json gives must
   be the same. */
function stateCheck(about, r, expected) {
  const actual = r.puzzle && r.puzzle.state;
  if (!actual) { fail(`${about}, the reader gave no state`); return; }
  for (const k of Object.keys(expected)) {
    if (JSON.stringify(actual[k]) !== JSON.stringify(expected[k])) fail(`${about}, ${k} read ${JSON.stringify(actual[k])}, not ${JSON.stringify(expected[k])}`);
  }
}
/* A PNG enlarged `scale` times with smoothing, as a browser shows one. */
function enlarge(png, scale) {
  const w = Math.floor(png.width * scale), h = Math.floor(png.height * scale), rgba = new Uint8Array(w * h * 4);
  const at = (x, y, k) => png.rgba[4 * (Math.min(png.height - 1, Math.max(0, y)) * png.width + Math.min(png.width - 1, Math.max(0, x))) + k];
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / scale - 0.5, y0 = Math.floor(v), fy = v - y0;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / scale - 0.5, x0 = Math.floor(u), fx = u - x0, o = 4 * (y * w + x);
      for (let k = 0; k < 3; k++) rgba[o + k] = Math.round((at(x0, y0, k) * (1 - fx) + at(x0 + 1, y0, k) * fx) * (1 - fy) + (at(x0, y0 + 1, k) * (1 - fx) + at(x0 + 1, y0 + 1, k) * fx) * fy);
      rgba[o + 3] = 255;
    }
  }
  return { rgba, width: w, height: h };
}

/* A PNG as part of a larger picture `w` x `h`, its frame `fw` x `fh` with
   its corner at (left, top). Around it is a page: a pale ground with a
   dark bar across the top and rows of small dark marks, as text has. Each
   color goes through `tint`. */
function framed(png, { w, h, left, top, fw = png.width, fh = png.height, tint = c => c }) {
  const rgba = new Uint8Array(w * h * 4), one = fw === png.width && fh === png.height;
  const at = (x, y, k) => png.rgba[4 * (Math.min(png.height - 1, Math.max(0, y)) * png.width + Math.min(png.width - 1, Math.max(0, x))) + k];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = 4 * (y * w + x), X = x - left, Y = y - top;
      let c;
      if (X >= 0 && Y >= 0 && X < fw && Y < fh) {
        if (one) c = [at(X, Y, 0), at(X, Y, 1), at(X, Y, 2)];
        else {
          const u = (X + 0.5) * png.width / fw - 0.5, v = (Y + 0.5) * png.height / fh - 0.5, x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0;
          c = [0, 1, 2].map(k => (at(x0, y0, k) * (1 - fx) + at(x0 + 1, y0, k) * fx) * (1 - fy) + (at(x0, y0 + 1, k) * (1 - fx) + at(x0 + 1, y0 + 1, k) * fx) * fy);
        }
      } else if (y < 40) c = [52, 54, 60];
      else c = y % 22 < 9 && (x * 7 + (y / 22 | 0) * 13) % 11 < 5 ? [70, 70, 74] : [244, 243, 239];
      c = tint(c);
      for (let k = 0; k < 3; k++) rgba[o + k] = Math.round(Math.min(255, Math.max(0, c[k])));
      rgba[o + 3] = 255;
    }
  }
  return { rgba, width: w, height: h };
}
/* a line a channel with some of the next channel in it, near what a screen's color profile does */
const profile = c => [0.88 * c[0] + 0.1 * c[1] + 4, 0.05 * c[0] + 0.93 * c[1] + 3, 0.03 * c[0] + 0.07 * c[1] + 0.86 * c[2] + 6];
const FRAMED = [
  ['caves-l2-mid', 'in a window', { w: 1280, h: 800, left: 311, top: 187 }],
  ['ferry-level2-full', 'on a page, enlarged 1.3 times', { w: 1200, h: 760, left: 171, top: 90, fw: 832, fh: 624 }],
  ['fleens-level1-four', 'stretched to 16:9', { w: 1280, h: 720, left: 0, top: 0, fw: 1280, fh: 720 }],
  ['hotel-level2-three', 'in a color profile', { w: 640, h: 480, left: 0, top: 0, tint: profile }],
  ['slides-l3-mid', 'in a window and a color profile', { w: 1100, h: 700, left: 402, top: 133, tint: profile }],
];
function framedChecks() {
  for (const [name, how, opts] of FRAMED) {
    const file = path.join(DIR, `${name}.png`), about = `${name} ${how}`;
    if (!fs.existsSync(file)) { fail(`${name}.png is missing`); continue; }
    const expected = JSON.parse(fs.readFileSync(file.replace(/\.png$/, '.json'), 'utf8')), t = Date.now();
    const p = framed(readPng(new Uint8Array(fs.readFileSync(file))), opts), r = S.zbShotRead(p.rgba, p.width, p.height, archives);
    if (r.place !== expected.place) { fail(`${about} read as ${r.place}, not ${expected.place}`); continue; }
    if (expected.state) stateCheck(about, r, expected.state);
    if (r.zoombinis.length !== expected.zoombinis.length) fail(`${about}, ${r.zoombinis.length} Zoombinis read, not ${expected.zoombinis.length}`);
    for (const e of expected.zoombinis) {
      const a = r.zoombinis.find(z => Math.abs(z.x - e.x) <= 1 && Math.abs(z.y - e.y) <= 1);
      if (!a) fail(`${about}, no Zoombini read at (${e.x}, ${e.y})`);
      else if (code(a.traits) !== e.code) {
        /* resized with smoothing, a trait may go unread */
        const wrong = [...code(a.traits)].some((c, k) => c !== e.code[k] && (c !== '?' || !opts.fw));
        if (wrong) fail(`${about}, (${e.x}, ${e.y}) read ${code(a.traits)}, not ${e.code}`);
        else console.log(`  (${e.x}, ${e.y}) read ${code(a.traits)} of ${e.code}`);
      }
    }
    const at = r.shot.at;
    if ((opts.left || opts.top) && !(at && Math.abs(at.left - opts.left) <= 2 && Math.abs(at.top - opts.top) <= 2)) fail(`${about}, the frame is at (${opts.left}, ${opts.top}) and was found at ${JSON.stringify(at)}`);
    console.log(`Taken in the game, ${about}, ${p.width} x ${p.height}. ${r.zoombinis.length} Zoombinis read. ${Date.now() - t} ms.`);
  }
}

const MATCH = new RegExp((process.argv.find(a => a.startsWith('--match=')) || '').slice(8));
if (fs.existsSync(DIR) && !['--smoothed', '--taken', '--tumbling'].some(a => process.argv.includes(a))) framedChecks();
if (['--smoothed', '--framed', '--tumbling'].some(a => process.argv.includes(a))) { /* one part of the check alone */ }
else if (!fs.existsSync(DIR)) console.log(`Screenshots taken in the game are skipped, as ${DIR} is missing`);
else {
  for (const name of fs.readdirSync(DIR).filter(f => f.endsWith('.png') && MATCH.test(f))) {
    const expectedPath = path.join(DIR, name.replace(/\.png$/, '.json'));
    if (!fs.existsSync(expectedPath)) { fail(`${name} has no .json of what it shows`); continue; }
    const expected = JSON.parse(fs.readFileSync(expectedPath, 'utf8'));
    const png = readPng(new Uint8Array(fs.readFileSync(path.join(DIR, name))));
    const t = Date.now();
    const r = S.zbShotRead(png.rgba, png.width, png.height, archives);
    if (r.place !== expected.place) { fail(`${name} read as ${r.place}, not ${expected.place}`); continue; }
    const actual = r.zoombinis.map(z => ({ x: z.x, y: z.y, code: code(z.traits), tumbling: !!z.tumbling, inferred: Object.keys(z.inferred || {}) }));
    /* a smoothed screenshot places a Zoombini within a pixel */
    const slack = r.shot.smoothed ? 1 : 0, at = (a, e) => Math.abs(a.x - e.x) <= slack && Math.abs(a.y - e.y) <= slack;
    for (const e of expected.zoombinis) {
      const a = actual.find(z => at(z, e));
      if (!a) fail(`${name}, no Zoombini read at (${e.x}, ${e.y})`);
      else if (a.code !== e.code) fail(`${name}, (${e.x}, ${e.y}) read ${a.code}, not ${e.code}`);
      else if (a.tumbling !== !!e.tumbling) fail(`${name}, (${e.x}, ${e.y}) read as ${a.tumbling ? 'tumbling' : 'standing'}`);
    }
    /* `behind` lists Zoombinis that others hide, which a reading may leave
       out. One read there must have the traits given, a '?' being any. */
    for (const a of actual) {
      if (expected.zoombinis.some(e => at(a, e))) continue;
      const b = (expected.behind || []).find(e => at(a, e));
      if (!b) fail(`${name}, a Zoombini read at (${a.x}, ${a.y}) where none stands`);
      else if ([...b.code].some((c, k) => c !== '?' && c !== a.code[k])) fail(`${name}, (${b.x}, ${b.y}) behind others read ${a.code}, not ${b.code}`);
    }
    if (expected.pegsGone != null && (!r.puzzle || r.puzzle.pegsGone !== expected.pegsGone)) fail(`${name}, ${r.puzzle.pegsGone} pegs gone, not ${expected.pegsGone}`);
    if (expected.rules && r.puzzle) {
      const rules = r.place === 'TUNNELS'
        ? r.puzzle.levels.flatMap(l => [
          ...l.side.map(f => `${l.level}: the ${f.leftMatches ? 'left' : 'right'} guardian, ${S.zbTunnelsRuleWords(f.rule)}`),
          ...l.upper.map(f => `${l.level}: the ${f.upperMatches ? 'upper' : 'lower'} guardian, ${S.zbTunnelsRuleWords(f.rule)}`)])
        : r.puzzle.levels.flatMap(l => l.fitting.map(f => `${l.level}: ${S.zbBridgeRuleWords(f.rule)}, ${f.upperMatches ? 'upper' : 'lower'}`));
      if (JSON.stringify(rules) !== JSON.stringify(expected.rules)) fail(`${name}, the rules that fit are ${JSON.stringify(rules)}`);
    }
    if (expected.grid) {
      const P = r.puzzle, g = expected.grid;
      const arrows = P.cells ? P.cells.filter(c => c.type === 2).map(c => (c.value ? S.zbTraitWith(c.kind, c.value) : 'no feature')) : [];
      const colors = P.cells ? [...new Set(P.cells.filter(c => c.group > 1).map(c => c.color))].sort() : [];
      if (P.layout !== g.layout) fail(`${name}, the grid read as REGS ${P.layout}, not ${g.layout}`);
      else if (JSON.stringify(arrows) !== JSON.stringify(g.arrows)) fail(`${name}, the feature arrows show ${JSON.stringify(arrows)}`);
      else if (JSON.stringify(colors) !== JSON.stringify(g.colors)) fail(`${name}, the grid's colors are ${colors}`);
      else if (P.turned.length !== g.turned) fail(`${name}, ${P.turned.length} arrows turned, not ${g.turned}`);
    }
    if (expected.state) stateCheck(name, r, expected.state);
    if (expected.impossible != null && (!r.puzzle || r.puzzle.impossible !== expected.impossible)) fail(`${name}, the round ${expected.impossible ? 'cannot work' : 'can work'}, and the reading has it the other way`);
    if (expected.smooth) {
      /* the same screenshot enlarged with smoothing: the same state, and
         no Zoombini read where none stands */
      const big = enlarge(png, expected.smooth), rs = S.zbShotRead(big.rgba, big.width, big.height, archives), about = `${name} smoothed x${expected.smooth}`;
      if (rs.place !== expected.place) fail(`${about} read as ${rs.place}, not ${expected.place}`);
      else {
        if (expected.state) stateCheck(about, rs, expected.state);
        for (const z of rs.zoombinis) {
          const e = expected.zoombinis.find(q => Math.abs(q.x - z.x) <= 1 && Math.abs(q.y - z.y) <= 1);
          if (!e) fail(`${about}, a Zoombini read at (${z.x}, ${z.y}) where none stands`);
          else if ([...code(z.traits)].some((c, k) => c !== '?' && e.code[k] !== '?' && c !== e.code[k])) fail(`${about}, (${e.x}, ${e.y}) read ${code(z.traits)}, not ${e.code}`);
        }
        console.log(`  and smoothed x${expected.smooth}, ${rs.zoombinis.length} of ${expected.zoombinis.length} Zoombinis read.`);
      }
    }
    if (verbose) for (const a of actual) console.log(`  (${a.x}, ${a.y}) ${a.code}${a.inferred.length ? `, ${a.inferred.join(' and ')} inferred` : ''}`);
    console.log(`Taken in the game, ${name}, ${png.width} x ${png.height}. It shows ${r.shot.width} x ${r.shot.height} of the frame at (${r.dx}, ${r.dy}),`
      + ` enlarged ${r.shot.scaleX.toFixed(4)} x ${r.shot.scaleY.toFixed(4)}${r.shot.smoothed ? ' with smoothing' : ''}, ${r.place} tBMP ${r.picture}, with ${r.zoombinis.length} Zoombinis. ${Date.now() - t} ms.`);
  }
}

if (failures) { console.log(`${failures} failed`); process.exit(1); }
console.log('OK');
