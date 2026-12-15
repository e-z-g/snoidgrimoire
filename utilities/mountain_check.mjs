// Mountain Rescue's disc (reference/mountain-rescue, or $ZB_MOUNTAIN): the
// ISO 9660 side read a piece at a time by js/zb-mountain.js against the disc
// unpacked with bsdtar, file for file and byte for byte where sampled, and
// every picture against zoombini-workbench's tools/mountain/mr_bitmap.py,
// and every .bmt against Pillow, pixel for pixel (utilities/oracle.py
// mountain). Then every path, the slots of every .anm and the archive.org
// listing's reader, and last the page (utilities/mountain_page.mjs).
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, REF, site, haveDisc, archiveBytes } from './load.mjs';

const MR = process.env.ZB_MOUNTAIN || path.join(REF, 'mountain-rescue');
const ISO = path.join(MR, 'Zoombinis.iso'), DISC = path.join(MR, 'disc');
if (!fs.existsSync(ISO) || !fs.existsSync(DISC)) { console.log(`SKIP: no ${ISO} with disc/ beside it`); process.exit(0); }

const S = site({ files: ['js/zb-mountain.js'] });
let bad = 0;
const fail = m => { if (bad++ < 40) console.log('FAIL ' + m); };
const sha = a => crypto.createHash('sha1').update(a).digest('hex');

// The ISO read a piece at a time.
const fd = fs.openSync(ISO, 'r');
let reads = 0;
const read = async (a, z) => { reads++; const b = Buffer.alloc(z - a); fs.readSync(fd, b, 0, z - a, a); return new Uint8Array(b); };
const iso = await S.mrIsoFiles(read);
const unpacked = [];
const walk = d => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else unpacked.push(path.relative(DISC, p).split(path.sep).join('/')); } };
walk(DISC);
const isoBy = new Map(iso.map(f => [f.path, f]));
if (iso.length !== unpacked.length) fail(`${iso.length} files on the ISO, ${unpacked.length} unpacked`);
let sampled = 0;
unpacked.forEach((p, i) => {
  const f = isoBy.get(p);
  if (!f) { fail(`${p} is not among the ISO's files`); return; }
  const size = fs.statSync(path.join(DISC, p)).size;
  if (f.size !== size) fail(`${p} is ${f.size} bytes on the ISO, ${size} unpacked`);
  if (i % 50 === 0) {
    sampled++;
    const b = Buffer.alloc(f.size); fs.readSync(fd, b, 0, f.size, f.offset);
    if (!b.equals(fs.readFileSync(path.join(DISC, p)))) fail(`${p} differs from the unpacked file`);
  }
});

// The game's files among them, and the disc recognized.
const game = S.mrGameFiles(iso, f => f.path);
if (!S.mrLooksLike(iso.map(f => f.path))) fail('mrLooksLike does not recognize the disc');
if (!S.mrLooksLike(unpacked.filter(p => p.startsWith('Data/')).map(p => p.slice(5)))) fail('mrLooksLike does not recognize the Data folder alone');
for (const p of S.MR_PLACES) if (!game.has('bmp/' + p.background)) fail(`${p.name}'s background bmp/${p.background} is not on the disc`);
for (const k of Object.keys(S.MR_PUZZLES)) if (!S.MR_PLACE_BY_KEY.has(k)) fail(`the puzzle ${k} is not a place`);

// Every picture against the Python, pixel for pixel.
const py = spawnSync('python3', [path.join(ROOT, 'utilities', 'oracle.py'), 'mountain', DISC], { encoding: 'utf8', maxBuffer: 1 << 28 });
if (py.status !== 0) { console.log('FAIL: oracle.py\n' + py.stderr); process.exit(1); }
const oracle = JSON.parse(py.stdout);
const bytesOf = p => new Uint8Array(fs.readFileSync(path.join(DISC, p)));
const counts = { bb: 0, rb: 0, an: 0, anm: 0, frames: 0, bmt: 0, pat: 0, legs: 0, dropped: 0 };
for (const [p, expected] of Object.entries(oracle)) {
  const ext = p.toLowerCase().split('.').pop(), b = bytesOf(p);
  try {
    if (ext === 'bb' || ext === 'rb' || ext === 'bmt') {
      const pic = ext === 'bb' ? S.mrReadBb(b) : ext === 'rb' ? S.mrReadRb(b) : S.mrReadBmp(b);
      counts[ext]++; counts.dropped += pic.dropped;
      if (sha(pic.data) !== expected) fail(`${p} differs from the Python`);
    } else if (ext === 'an') {
      const frames = S.mrReadAn(b);
      counts.an++; counts.frames += frames.length;
      if (frames.length !== expected.length) fail(`${p} has ${frames.length} frames, ${expected.length} in the Python`);
      frames.forEach((f, i) => { if (sha(f.data) !== expected[i]) fail(`${p} frame ${i} differs from the Python`); });
    } else if (ext === 'anm') {
      const slots = S.mrAnmSlots(b);
      counts.anm++;
      const filled = slots.map((s, i) => [i, s]).filter(([, s]) => s);
      if (filled.length !== Object.keys(expected).length) fail(`${p} has ${filled.length} slots filled, ${Object.keys(expected).length} in the Python`);
      for (const [i, frames] of filled) {
        const e = expected[String(i)];
        if (!e || e.length !== frames.length) { fail(`${p} slot ${i}`); continue; }
        frames.forEach((f, k) => { counts.frames++; if (sha(S.mrAnmFrame(b, f).data) !== e[k]) fail(`${p} slot ${i} frame ${k} differs from the Python`); });
      }
      const views = S.mrAnmViews(slots);
      for (const [v, parts] of views) if (parts[0].length && !(parts[0].length === 1 && parts[0][0] === 0)) fail(`${p} view ${v} has a body of value ${parts[0]}`);
    }
  } catch (e) { fail(`${p} (${e.message})`); }
}
for (const p of unpacked) {
  const ext = p.toLowerCase().split('.').pop();
  try {
    if (ext === 'pat') {
      const legs = S.mrReadPat(new TextDecoder('latin1').decode(bytesOf(p)));
      counts.pat++; counts.legs += legs.length;
      if (!legs.length || legs.some(l => l.points.length < 2)) fail(`${p} reads ${legs.length} legs`);
    }
  } catch (e) { fail(`${p} (${e.message})`); }
}

// archive.org's listing: rows as it serves them, made up here, with a
// folder, a name with spaces and an ampersand.
{
  const row = (p, n) => `<tr><td><a href="//archive.org/download/x/Zoombinis.iso/${p}">${p.split('/').pop()}</a><td><td>2001-09-25 17:02:14<td id="size">${n}</tr>`;
  const html = '<table>' + row('AUTORUN.INF', 157) + '<tr><td>Data<td><td>2001-09-25 17:17:54<td id="size"></tr>'
    + row('Data/Bmp/waterslide/pipes%20-%20blue/Pipe%20-%20hard%2001.rb', 7314) + row('Data/A&amp;B.wav', 2) + '</table>';
  const actual = S.mrArchiveListing(html, 'Zoombinis.iso');
  const expected = [['AUTORUN.INF', 157], ['Data/Bmp/waterslide/pipes - blue/Pipe - hard 01.rb', 7314], ['Data/A&B.wav', 2]];
  if (JSON.stringify(actual.map(f => [f.path, f.size])) !== JSON.stringify(expected)) fail(`the listing differs (${JSON.stringify(actual)})`);
}

// Each .anm's time a frame and each .an's timelines, read from the program's
// machine code, against zoombini-workbench's tools/mountain/mr_rates.py and
// mr_an_times.py, which read the decompile.
// BigZomb.anm's time is pushed from a register, so it is not in the page's list.
let timesNote = '';
{
  const exe = path.join(DISC, 'INSTALL', 'HD', 'zoombini2.exe');
  const decompile = path.join(MR, 'ghidra', 'zoombini2-full.c');
  const tools = path.join(process.env.ZB_TOOLS || path.join(ROOT, 'reference', 'tools'), 'mountain');
  if (fs.existsSync(exe) && fs.existsSync(decompile) && fs.existsSync(path.join(tools, 'mr_rates.py'))) {
    const r = spawnSync('python3', ['-I', path.join(tools, 'mr_rates.py'), decompile, exe], { encoding: 'utf8' });
    if (r.status !== 0) fail('mr_rates.py\n' + r.stderr);
    else {
      const expected = Object.entries(JSON.parse(r.stdout)).filter(([, ms]) => ms > 0);
      const actual = S.mrAnmFrameTimes(new Uint8Array(fs.readFileSync(exe)));
      for (const [p, ms] of expected) if (actual.get(p) !== ms) fail(`${p} is ${actual.get(p)} ms a frame, expected ${ms}`);
      if (actual.size !== expected.length) fail(`${actual.size} .anm frame times read, expected ${expected.length}`);
      timesNote = ` The ${actual.size} .anm frame times as mr_rates.py reads them.`;
    }
  } else timesNote = ' The .anm frame times not compared (no decompile or mr_rates.py).';
  // Each .an's timelines, from the machine code, against mr_an_times.py's
  // reading of the decompile, all of a name's timelines together.
  if (fs.existsSync(exe) && fs.existsSync(decompile) && fs.existsSync(path.join(tools, 'mr_an_times.py'))) {
    const r = spawnSync('python3', ['-I', path.join(tools, 'mr_an_times.py'), decompile, exe], { encoding: 'utf8', maxBuffer: 1 << 26 });
    if (r.status !== 0) fail('mr_an_times.py\n' + r.stderr);
    else {
      const group = (list, key) => { const g = new Map(); for (const x of list) { const k = key(x); if (!g.has(k)) g.set(k, []); g.get(k).push(JSON.stringify(x.frames)); } for (const v of g.values()) v.sort(); return g; };
      const lines = S.mrAnTimelines(new Uint8Array(fs.readFileSync(exe)));
      const actual = group(lines, x => x.name);
      const expected = group(JSON.parse(r.stdout), x => S.mrProgramPath(x.name).replace(/\.bmp$/, '.an'));
      for (const [k, v] of expected) if (JSON.stringify(actual.get(k) || []) !== JSON.stringify(v)) fail(`${k}'s timelines read ${JSON.stringify(actual.get(k) || [])}, expected ${JSON.stringify(v)}`.slice(0, 300));
      for (const k of actual.keys()) if (!expected.has(k)) fail(`${k} has a timeline mr_an_times.py does not`);
      const anKeys = [...game.keys()].filter(k => /\.an$/.test(k));
      timesNote += ` The ${lines.length} .an timelines of ${expected.size} names as mr_an_times.py reads them, for ${anKeys.filter(k => S.mrAnTimeline(lines, k)).length} of the ${anKeys.length} .an files.`;
    }
  }
  // The voices the program names, from its strings and their references,
  // against mr_voices.py's reading of the decompile, place by place.
  const split = path.join(MR, 'ghidra', 'split');
  if (fs.existsSync(exe) && fs.existsSync(split) && fs.existsSync(path.join(tools, 'mr_voices.py'))) {
    const r = spawnSync('python3', ['-I', path.join(tools, 'mr_voices.py'), split, exe, path.join(DISC, 'Data', 'Sounds'), '--json'], { encoding: 'utf8', maxBuffer: 1 << 26 });
    if (r.status !== 0) fail('mr_voices.py\n' + r.stderr);
    else {
      const expected = Object.entries(JSON.parse(r.stdout));
      const keys = expected.map(([f]) => 'sounds/' + f.toLowerCase());
      const actual = S.mrVoicesNamed(new Uint8Array(fs.readFileSync(exe)), keys);
      let named = 0;
      for (const [f, where] of expected) {
        const k = 'sounds/' + f.toLowerCase();
        if (where.length) named++;
        if (!!where.length !== actual.has(k)) fail(`${f} is ${actual.has(k) ? 'named' : 'not named'} by the page and ${where.length ? 'named' : 'not named'} by mr_voices.py`);
      }
      timesNote += ` ${named} of the ${expected.length} voices named by the program as mr_voices.py finds them.`;
    }
  }
}

// The preview of the 1996 look (zb-mountain-look.js): the walking
// Zoombini's 16 views a full circle in steps of 22.5 degrees, each
// direction the 1996 program has picked for some view, straight down,
// up, left and right as the 1996 walks go, and the traits by name, one
// 1996 value each, and stand-ins only for the white and pink noses.
{
  const L = site({ files: ['js/zb-puzzle.js', 'js/zb-snoid.js', 'js/zb-mountain-look.js'] });
  const key = [...game.keys()].find(k => /zombis\/littlezomb\.anm$/.test(k));
  const views = key ? [...S.mrAnmViews(S.mrAnmSlots(bytesOf(game.get(key).path))).keys()] : [];
  const angles = views.map(v => L.mrLookAngle(v)).sort((a, b) => a - b);
  if (views.length !== 16 || angles.some((a, i) => a !== i * 22.5)) fail(`littlezomb's views are at ${angles.join(', ')} degrees, not every 22.5`);
  const dirs = new Set(views.map(v => L.mrLookWalk(v, 1).dir));
  if (dirs.size !== 5) fail(`the views' walks are ${dirs.size} of the 1996 walk's 5 directions`);
  for (const [v, dir, facing] of [[22, 0, 0], [88, 4, 0], [66, 2, 0], [44, 2, 1]]) {
    const w = L.mrLookWalk(v, 1);
    if (w.dir !== dir || w.facing !== facing) fail(`view ${v} walks ${w.dir} facing ${w.facing}, not ${dir} facing ${facing}`);
  }
  const stands = [];
  for (const part of ['feet', 'nose', 'hair', 'eyes']) {
    const got = [1, 2, 3, 4, 5].map(v => L.mrLookTrait(part, v));
    if (new Set(got.map(t => t.value)).size !== 5) fail(`${part}: two Mountain Rescue values share a 1996 value`);
    got.forEach((t, i) => { if (t.stand) stands.push(L.MR_LOOK_NAMES[part][i]); });
  }
  if (stands.join() !== 'White,Pink') fail(`stand-ins for ${stands.join(', ')}, not the white and pink noses`);
  // every nose, and nothing else, drawn in Mountain Rescue's colors, each
  // 1996 shade taking the shade at its place from dark to light
  for (const part of ['feet', 'nose', 'hair', 'eyes']) {
    if ([1, 2, 3, 4, 5].some(v => L.mrLookTrait(part, v).recolor !== (part === 'nose'))) fail(`${part} is ${part === 'nose' ? 'not ' : ''}recolored`);
  }
  const pal = []; pal[10] = [0, 0, 0]; pal[11] = [120, 120, 120]; pal[12] = [250, 250, 250];
  const mapped = L.mrLookNoseColors(new Map([[12, 2], [10, 1], [11, 1]]), pal, [[255, 200, 220], [20, 0, 10], [200, 90, 140], [230, 150, 180]]);
  if (JSON.stringify([10, 11, 12].map(i => mapped.get(i))) !== JSON.stringify([[20, 0, 10], [200, 90, 140], [255, 200, 220]])) fail(`a nose's shades map to ${JSON.stringify([...mapped])}`);
  // the 1996 walk at the 1996 game's pace, a 102 ms tick over 50 ms frames
  const paced = [0, 1, 2, 3, 4, 5, 16, 17].map(i => L.mrLookTick(i, 50, 8, 102));
  if (paced.join() !== '0,0,0,1,1,2,7,0') fail(`the 1996 ticks over Mountain Rescue's frames are ${paced.join()}`);
  // the carried pose's loop from its third tick
  const looped = Array.from({ length: 10 }, (_, i) => L.mrLookTickFrom(i, 102, 5, 102, 2));
  if (looped.join() !== '0,1,2,3,4,2,3,4,2,3') fail(`a script looping from tick 2 plays ${looped.join()}`);
  // the other sets: every .anm but the Fleens' is a walk of 16 views or
  // a set in MR_LOOK_SETS, and every set is on the disc with one view (the
  // cannon's five)
  for (const k of game.keys()) {
    if (!/\.anm$/.test(k) || /^bmp\/fleens\//.test(k)) continue;
    const n = S.mrAnmViews(S.mrAnmSlots(bytesOf(game.get(k).path))).size, set = L.mrLookSet(k);
    if (!set && n !== 16) fail(`${k} has ${n} views and is no walk and no set`);
    if (set && n !== (set.tumble ? 5 : 1)) fail(`${k} has ${n} views`);
  }
  for (const set of L.MR_LOOK_SETS) if (![...game.keys()].some(k => k.endsWith(set.file))) fail(`${set.file} is not on the disc`);
  if (haveDisc()) {
    // in each proposed 1996 script there is a Zoombini, near or tumbling, and it fits
    // the feet it is proposed for; the body held still at the origin
    const arcs = {};
    const Z = site();
    let scripts = 0;
    for (const set of Z.MR_LOOK_SETS) {
      if (set.tumble || set.walk) continue;
      for (const feet of [1, 2, 3, 4, 5]) for (const m of set.scripts(feet)) {
        const a = (arcs[m.archive] ||= Z.openMohawk(archiveBytes(m.archive))), s = Z.parseScript(a.get('SCRS', m.id), 'SCRS');
        const kind = Z.ZB_SNOID_KIND_OF_LAYOUT[s.layout];
        if (kind !== 'zoombini' && kind !== 'tumble') { fail(`${m.archive} SCRS ${m.id} draws ${kind || 'no snoid'}`); continue; }
        const sheet = Z.zbSnoidSheet((arcs.ZOOMBINI ||= Z.openMohawk(archiveBytes('ZOOMBINI'))), kind), ticks = Z.zbSnoidTicks(s);
        if (!Z.zbSnoidFeetFor(sheet, ticks).includes(feet)) fail(`${m.archive} SCRS ${m.id}, proposed for feet ${feet}, does not fit them`);
        // held still, or with `rise`, the first body at the origin and a hop
        // rising from it
        const placed = Z.mrLookPlaced(sheet, { feet, nose: 1, hair: 1, eyes: 1 }, ticks, !!set.rise);
        const bodies = placed.map(t => t.find(p => p.part === 'body')).filter(Boolean).map(p => [p.x + sheet.xs[p.frame + 1], p.y + sheet.ys[p.frame + 1]]);
        if (bodies.length && (bodies[0][0] || bodies[0][1])) fail(`${m.archive} SCRS ${m.id}'s first body is not at the origin`);
        if (!set.rise && bodies.some(([x, y]) => x || y)) fail(`${m.archive} SCRS ${m.id}'s body is not held at the origin`);
        if (set.rise && Math.min(...bodies.map(b => b[1])) > -10) fail(`${m.archive} SCRS ${m.id} rises ${-Math.min(...bodies.map(b => b[1]))} pixels, not a hop`);
        if (m.from >= ticks.length) fail(`${m.archive} SCRS ${m.id} loops from tick ${m.from} of ${ticks.length}`);
        scripts++;
      }
    }
    // the cannon's views each beside a tumble pose whose head points
    // within 25 degrees of the way the view flies
    const tumble = Z.zbSnoidSheet(arcs.ZOOMBINI, 'tumble');
    for (const v of [4, 6, 7, 8, 9]) for (const feet of [1, 2, 3, 4, 5]) {
      const best = Z.mrLookTumblePose(tumble, { feet, nose: 1, hair: 1, eyes: 1 }, Z.mrLookAngle(v));
      if (!best || best.off > 25) fail(`cannon view ${v}: the nearest tumble pose's head is ${best ? best.off.toFixed(0) : '?'} degrees off`);
    }
    if (scripts < 40) fail(`only ${scripts} proposed scripts are readable`);
    // the mod (js/zb-mountain-mod.js): every set of MR_MOD_SETS written
    // and read back, with Mountain Rescue's views and, except for the walks,
    // its frame counts, every frame of a set the same size; the walk with
    // the 1996 walk's ticks and one more, a frame written again the same,
    // and the spring and the propeller lifted; the program patched once,
    // with a jump into the new section at each place and the big
    // Zoombini's name pushed as the new file's
    const zoom = arcs.ZOOMBINI, picker = Z.openMohawk(archiveBytes('PICKER'));
    const pal = Z.zbWindowsPalette(Z.zbPalette(Z.parsePaletteResource(picker.get('SHPL', 4000), 'SHPL')));
    const arcOf = a => arcs[a] || (arcs[a] = Z.openMohawk(archiveBytes(a)));
    const readMr = rel => game.get('bmp/' + rel) ? bytesOf(game.get('bmp/' + rel).path) : null;
    const groups = Z.mrModGroups(readMr, Z.zbSnoidSheet(zoom, 'zoombini'), Z.zbSnoidSheet(zoom, 'tumble'), pal, (a, id) => Z.parseScript(arcOf(a).get('SCRS', id), 'SCRS'));
    const alone = f => { const b = Z.mrAnmWrite(Array.from({ length: Z.MR_ANM_SLOTS }, (_, i) => (i ? null : [f]))); return Z.mrAnmFrame(b, Z.mrAnmSlots(b)[0][0]); };
    if (groups.length !== Z.MR_MOD_SETS.length) fail(`the mod has ${groups.length} of ${Z.MR_MOD_SETS.length} sets`);
    for (const g of groups) {
      const mrSlots = Z.mrAnmSlots(readMr(g.file)), mrViews = [...Z.mrAnmViews(mrSlots).keys()];
      if (g.sets.length !== (g.whole ? 1 : 5)) fail(`the mod's ${g.file} has ${g.sets.length} sets`);
      for (const s of g.sets) {
        const b = Z.mrAnmWrite(s.slots), slots = Z.mrAnmSlots(b), what = `the mod's ${g.file}${g.whole ? '' : ` for feet ${s.feet}`}`;
        const views = [...Z.mrAnmViews(slots).keys()];
        if (views.join() !== mrViews.join()) fail(`${what} has the views ${views.join()}, not ${mrViews.join()}`);
        if (g.walk && (s.limit !== s.ticks + 1 || s.ms !== 102)) fail(`${what} has the limit ${s.limit} for ${s.ticks} ticks at ${s.ms} ms`);
        slots.forEach((frames, i) => {
          if (!frames) return;
          const { name, part, view: v } = Z.mrAnmSlotName(i);
          const mrCount = Math.max(1, ...[0, 1, 2, 3, 4].flatMap(pp => [0, 1, 2, 3, 4, 5].map(val => (mrSlots[Z.mrAnmSlot(v, pp, val)] || []).length)));
          const want = g.whole || part === 1 ? 1 : g.walk ? s.limit : mrCount;
          if (frames.length !== want) fail(`${what} has ${frames.length} frames in ${name}, not ${want}`);
          if (frames.some(f => f.width !== s.width || f.height !== s.height)) fail(`${what} has a frame in ${name} not ${s.width}×${s.height}`);
        });
        if (g.file === 'zombis/littlezomb.anm') {
          const pic = Z.mrAnmFrame(b, slots[Z.mrAnmSlot(22, 3, 1)][2]), again = alone(Z.mrRbEncode(pic));
          if (pic.data.some((v, j) => v !== again.data[j])) fail(`${what} has a frame that differs when written again`);
        }
      }
    }
    const walkSets = groups[0].sets;
    if (walkSets[2].dy < 20 || walkSets[4].dy < 20) fail(`the walk mod lifts the spring ${walkSets[2].dy} and the propeller ${walkSets[4].dy}, too little for their rise`);
    const exe = bytesOf('INSTALL/hd/zoombini2.exe'), patched = Z.mrModExe(exe, groups);
    const P = Z.mrModPe(patched), zb = P.sections.find(s => s.name === '.zb96'), dvp = new DataView(patched.buffer);
    if (P.sections.length !== Z.mrModPe(exe).sections.length + 1 || !zb) fail('there is no new section in the patched program');
    for (const at of [Z.MR_MOD_EXE.loaderEntry.at, Z.MR_MOD_EXE.load.at, ...Z.MR_MOD_EXE.sites.map(s => s.at), Z.MR_MOD_EXE.limit.at, Z.MR_MOD_EXE.sprite.at]) {
      const o = Z.mrModFileOffset(P, at), to = at + 5 + dvp.getInt32(o + 1, true) - P.base;
      if (patched[o] !== 0xe9 || !zb || to < zb.va || to >= zb.va + 0x1000) fail(`there is no jump into the new code in the patched program at ${at.toString(16)}`);
    }
    for (const g of groups.filter(x => x.whole)) for (const p of Z.mrModNamePointers(exe).get(g.file)) {
      const to = dvp.getUint32(p.at, true) - P.base;
      if (to < zb.va || to >= zb.va + zb.vsize) fail(`the load of ${g.file} in the patched program is still by its old name at ${p.at.toString(16)}`);
    }
    let twice = false;
    try { Z.mrModExe(patched, groups); } catch { twice = true; }
    if (!twice) fail('the program was patched a second time');
  }
}

fs.closeSync(fd);
// The page, in headless Chrome (utilities/mountain_page.mjs).
const page = spawnSync('node', [path.join(ROOT, 'utilities', 'mountain_page.mjs')], { encoding: 'utf8', timeout: 600000 });
const pageOut = (page.stdout || '') + (page.stderr || '');
if (page.status !== 0) { bad++; console.log(pageOut.split('\n').filter(l => /FAIL|Error/.test(l)).slice(0, 20).join('\n') || 'FAIL the page check'); }
// The preview of the 1996 look, every set in it (utilities/mountain_look_page.mjs).
const look = spawnSync('node', [path.join(ROOT, 'utilities', 'mountain_look_page.mjs')], { encoding: 'utf8', timeout: 600000 });
const lookOut = (look.stdout || '') + (look.stderr || '');
if (look.status !== 0) { bad++; console.log(lookOut.split('\n').filter(l => /FAIL|Error/.test(l)).slice(0, 20).join('\n') || 'FAIL the look check'); }
const lookNote = /^SKIP/m.test(lookOut) ? ' The preview was not opened (' + lookOut.trim() + ').' : look.status === 0 ? ` The preview plays all ${(lookOut.match(/^ok /gm) || []).length} files beside their 1996 matches.` : '';
const pageNote = /^SKIP/m.test(pageOut) ? ' The page was not opened (' + pageOut.trim() + ').' : page.status === 0 ? ' In the page it opens, with every view shown, desktop and phone.' : '';
console.log(`${iso.length} files on the ISO in ${reads} reads (${sampled} compared byte for byte), ${game.size} of the game's. `
  + `${counts.bb} .bb, ${counts.rb} .rb, ${counts.an} .an and ${counts.anm} .anm, with ${counts.frames} frames, `
  + `${bad ? bad + ' wrong' : 'every one pixel for pixel as mr_bitmap.py'} (${counts.dropped} pixels past the width dropped). `
  + `${counts.bmt} .bmt as Pillow reads them, and ${counts.pat} .pat with ${counts.legs} legs.` + timesNote + pageNote + lookNote);
process.exit(bad ? 1 : 0);
