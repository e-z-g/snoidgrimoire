// A saved game and its roster (js/zb-save.js), read as ScummVM reads them,
// against a save the maintainer made in the 1996 US program (reference/saves/test-2026-10-01:
// a band of sixteen made on Zoombini Isle crossed the Allergic Cliffs, was
// given up in the Stone Cold Caves by going to the map, and the game was saved
// at the map as "Test"):
//
//   - every field of every layout begins where zoombini_state.h's comments
//     put it, and each layout ends at its file's length, so every byte is
//     some field's; the save reads to its last byte (the magic and TLC's
//     byte after twinGenStatus have no member in the header, so their
//     offsets are not checked);
//   - what the player did: the cliffs crossed at level 1, every Zoombini
//     back on the isle, the band empty, nothing at the camps or in town, the
//     map the current page, sixteen Zoombinis made and those sixteen;
//   - ScummVM's trait value names are the site's ZB_TRAIT_SHORT, value for
//     value, where the two use the same word;
//   - written back, the save and the roster are the bytes they were read
//     from, and so is a file of noise in every layout;
//   - the Mac layouts: each reads to its size, which is the header's
//     kStateFileSize, and the save
//     written as Mac v1.0, v1.1US and v1.1EU, and the roster written for the
//     Mac, read back the same;
//   - a save and roster made by the US v1.1 Mac program
//     (reference/saves/mac-2026-11-30) read as the Mac v1.1US layout, with
//     the one Zoombini made, and write back byte for byte.
import fs from 'node:fs';
import path from 'node:path';
import { site, REF } from './load.mjs';

let fails = 0;
const fail = m => { console.log('FAIL ' + m); fails++; };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) fail(`${m}: ${JSON.stringify(a)}, not ${JSON.stringify(b)}`); };
const DIR = path.join(REF, 'saves', 'test-2026-10-01');
const HDR = path.join(REF, 'scummvm-zoombini', 'engines', 'mohawk', 'zoombini_state.h');
if (!fs.existsSync(path.join(DIR, 'ZOOM0000.TXT'))) { console.log('SKIP: no reference/saves/test-2026-10-01'); process.exit(0); }
const S = site();
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

// ---- (a) the layouts, against the header's offsets ------------------------
// ZmbStateFile::sync writes the magic (kWindowsMagic, kMacintoshMagic) and
// skips TLC's byte after twinGenStatus, with no member for either.
const NO_MEMBER = ['magic', 'v2TwinGenStatusPad'];
let offsetsChecked = 0;
if (fs.existsSync(HDR)) {
  const h = fs.readFileSync(HDR, 'utf8');
  const body = h.slice(h.indexOf('struct ZmbStateFile {'), h.indexOf('struct ZmbRosterEntry {'));
  // In each doc comment, the "(release) 0xNNNN" lines are about the member declared next.
  const headerOffsets = {}, eof = {};
  let pending = null;
  for (const m of body.matchAll(/\/\*\*([\s\S]*?)\*\/|^\s*[\w:]+\s+_(\w+)\s*(?:\[\d+\])?\s*[=;]/gm)) {
    if (m[1] !== undefined) {
      const tags = {};
      for (const t of m[1].matchAll(/\((v[\d.]+[A-Z]+)([^)]*)\)\s+(0x[0-9A-Fa-f]+|absent)/g)) {
        const q = /small/.test(t[2]) ? ' small' : /current/.test(t[2]) ? ' current' : '';
        tags[t[1] + q] = t[3] === 'absent' ? null : parseInt(t[3], 16);
      }
      if (/EOF:/.test(m[1])) { Object.assign(eof, tags); break; }
      if (Object.keys(tags).length) pending = tags;
    } else if (pending) { headerOffsets[m[2]] = pending; pending = null; }
  }
  const tagFor = { 'v1.0BR': ['v1.0BR'], 'v1.1US': ['v1.1US'], 'v2.0TLC small': ['v2.0TLC small', 'v2.0TLC'], 'v2.0TLC': ['v2.0TLC current', 'v2.0TLC'] };
  // The header gives offsets for the Windows layouts only.
  for (const L of S.ZB_SAVE_LAYOUTS.filter(l => !l.mac)) {
    const { offsets, end } = S.zbSaveOffsets(L.name);
    const pick = tags => { for (const t of tagFor[L.name]) if (t in tags) return tags[t]; return undefined; };
    if (end !== L.size) fail(`${L.name} reads ${end} bytes, not ${L.size}`);
    if (pick(eof) !== L.size) fail(`${L.name}: the header's EOF is ${pick(eof)}, not ${L.size}`);
    for (const [k, tags] of Object.entries(headerOffsets)) {
      const w = pick(tags);
      if (w === undefined) continue;                  // the header gives this field no offset in this release
      const actual = k in offsets ? offsets[k] : null;
      if (actual !== w) fail(`${L.name} ${k} at ${actual === null ? 'nowhere' : '0x' + actual.toString(16)}, the header has ${w === null ? 'absent' : '0x' + w.toString(16)}`);
      offsetsChecked++;
    }
    for (const k of Object.keys(offsets)) if (!(k in headerOffsets) && !NO_MEMBER.includes(k)) fail(`${k} is not a ZmbStateFile member with an offset`);
  }
  if (Object.keys(headerOffsets).length < 60) fail(`only ${Object.keys(headerOffsets).length} fields in the header`);
} else console.log('SKIP the header offsets, no reference/scummvm-zoombini');

let threw = 0;
for (const n of [0, 44558, 44560, 1606]) try { S.zbSaveRead(new Uint8Array(n)); } catch { threw++; }
if (threw !== 4) fail('a size no layout has was read');

// ---- (b) what the player did ---------------------------------------------
const bytes = new Uint8Array(fs.readFileSync(path.join(DIR, 'ZOOM0000.TXT')));
const whoBytes = new Uint8Array(fs.readFileSync(path.join(DIR, 'ZOOMBINI.WHO')));
const f = S.zbSaveRead(bytes), who = S.zbSaveRoster(whoBytes);

eq(who.map(e => [e.name, e.file]), [['Test', 'ZOOM0000']], 'the roster');
eq([who.magic, who.next, who.count], [0x6b, 1, 1], 'the roster\'s header');
eq([f.layout.name, f.magic, f.autoStickyDelay], ['v1.1US', 0x6b, 30], 'the layout, magic and delay');

// The places visited: the isle, the cliffs, the caves, once each.
eq(f.visits.filter(v => v.raw).map(v => [v.key, v.visits]), [['PICKER', 1], ['BRIDGE', 1], ['TUNNELS', 1]], 'the places visited');
// The cliffs left at level 1 with every Zoombini across; the caves left at
// level 1 too (given up: in routeNonOccupiedToRestingPack the place left is
// marked whether the band crossed or not), and not with every one across.
const bbh = f.routes[0], at = k => bbh.places.find(p => p.key === k);
eq([at('BRIDGE').left, at('BRIDGE').perfect], [[1], [1]], 'the Allergic Cliffs');
eq([at('TUNNELS').left, at('TUNNELS').perfect], [[1], []], 'the Stone Cold Caves');
eq(f.routes.flatMap(r => r.places.filter(p => p.raw).map(p => p.key)), ['BRIDGE', 'TUNNELS'], 'the places with level flags');
eq(f.routes.map(r => r.places.map(p => p.map)), [[1, 1, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], 'the map\'s colors');
eq(f.routes.map(r => [r.level, r.crossed, r.perfectCount]), [[1, [], 0], [1, [], 0], [1, [], 0], [1, [], 0]], 'the routes');
eq(f.pageLevelFlags.slice(0, 3), [0, 0, 0], 'the three reserved level bytes');
// An empty band, with all sixteen back on the isle and nothing at the camps or in town.
eq(f.band.length, 0, 'the band');
eq(f.where.map(z => z.where), new Array(16).fill('PICKER'), 'where the Zoombinis are');
eq([f.zmbStoredBC1Count, f.zmbStoredBC2Count, f.zmbStoredTownCount, f.population, f.rewards.length, f.townDevelopLevel], [0, 0, 0, 0, 0, 0], 'the camps and the town');
for (const k of ['storedChunkBC1', 'storedChunkBC2', 'storedChunkTown']) if (f[k].entries.some(e => e.nameBytes.some(Boolean) || Object.values(e.traits).some(Boolean))) fail(`${k} is not empty`);
for (const k of ['zmbPackBC1', 'zmbPackBC2']) if (f[k].wPackZmbCount || f[k].entries.some(e => Object.values(e.traits).some(Boolean))) fail(`${k} is not empty`);
// The isle's sixteen are the band's: the active pack's count is 0 but its
// sixteen entries are still there, unoccupied, where they stood in the caves.
const isle = f.zmbPackIsle.entries.slice(0, 16), left = f.zmbPackActive.entries.slice(0, 16);
eq(isle.map(e => [e.traits, e.name]), left.map(e => [e.traits, e.name]), 'the isle\'s Zoombinis against the band given up');
eq([isle.every(e => e.bIsOccupied === 1), left.every(e => e.bIsOccupied === 0), left.every(e => e.posX && e.posY)], [true, true, true], 'occupied on the isle, not in the band');
if (new Set(isle.map(e => e.name)).size !== 16 || isle.some(e => !e.name)) fail('the sixteen do not each have a name');
// Sixteen made, and twinGenStatus marks exactly those sixteen.
const ids = isle.map(e => S.zbSaveSnoidId(e.traits)).sort((a, b) => a - b);
const marked = [...f.twinGenStatus].map((v, i) => v ? i : -1).filter(i => i >= 0);
eq([f.zmbGeneratedCount, f.twinGenStatus.reduce((a, b) => a + b, 0)], [16, 16], 'the Zoombinis made');
eq(marked, ids, 'twinGenStatus against the sixteen\'s snoid ids');
// At the map, having left the caves.
eq([f.page.key, f.lastPage.key], ['MAP', 'TUNNELS'], 'the page and the last page');
eq(f.routeLevels, [0, 0, 0, 0], 'the route levels');
eq(f.v1FleensTraitValRotations.concat(f.v1FleensTraitDestSlots), new Array(8).fill(0), 'the Fleens tables, untouched');
eq([f.flagSfxEnable, f.flagBgmEnable, f.flagStickyMouseEnable, f.flagHideCursorDuringDrag, f.flagDebug, f.flagAutoStickyMouse], [1, 1, 1, 1, 0, 0], 'the options');

// ---- (c) the trait order ---------------------------------------------------
if (fs.existsSync(HDR)) {
  const h = fs.readFileSync(HDR, 'utf8');
  const arr = /kZoombiniTraitNames\[4\]\[5\] = \{([\s\S]*?)\};/.exec(h);
  const sv = arr ? [...arr[1].matchAll(/\{([^}]*)\}/g)].map(m => [...m[1].matchAll(/"([^"]*)"/g)].map(x => x[1])) : null;
  if (!sv || sv.length !== 4) fail('ScummVM\'s trait names not found');
  else {
    // The byte order is the struct's: hair, eyes, nose, feet.
    const order = /TraitKind : byte \{([\s\S]*?)\};/.exec(h)[1];
    eq([...order.matchAll(/kTrait(\w+) = (\d)/g)].map(m => [m[1].toLowerCase(), +m[2]]), S.ZB_TRAIT_KINDS.map((k, i) => [k, i]), 'the trait kinds\' order');
    const norm = s => s.toLowerCase().replace(/[^a-z]/g, '').replace(/eyed$/, 'eyes').replace(/^roller/, '').replace(/^green(?=cap)/, '');
    let matched = 0;
    S.ZB_TRAIT_KINDS.forEach((kind, k) => {
      const site = S.ZB_TRAIT_SHORT[kind].map(norm), scummNames = sv[k].map(norm);
      scummNames.forEach((n, v) => {
        const i = site.indexOf(n);
        if (i >= 0) { matched++; if (i !== v) fail(`${kind}: ScummVM's ${sv[k][v]} is ${v + 1}, the site's ${S.ZB_TRAIT_SHORT[kind][i]} ${i + 1}`); }
      });
    });
    if (matched < 15) fail(`only ${matched} of ScummVM's trait names are the site's words`);
  }
}

// ---- (d) written back -----------------------------------------------------
if (!same(S.zbSaveWrite(f), bytes)) fail('the save does not write back to the bytes it was read from');
if (!same(S.zbSaveRosterWrite(who), whoBytes)) fail('the roster does not write back to the bytes it was read from');
let seed = 1;
const noise = n => Uint8Array.from({ length: n }, () => (seed = (seed * 1103515245 + 12345) >>> 0) >>> 24);
for (const L of S.ZB_SAVE_LAYOUTS) {
  const b = noise(L.size);
  b[0] = 0; b[1] = L.mac ? 0x6a : 0x6b;   // the magic, which picks between TLC's two platforms
  const r = S.zbSaveRead(b);
  if (r.layout.name !== L.name || !same(S.zbSaveWrite(r), b)) fail(`noise in the ${L.name} layout does not write back`);
}
// A changed field is a change in that field's bytes only: the cliffs at level 2 too.
const g = S.zbSaveRead(bytes); g.pageLevelFlags[3] |= 2;
const w = S.zbSaveWrite(g), diff = [...w].map((v, i) => v !== bytes[i] ? i : -1).filter(i => i >= 0);
eq(diff, [0x56], 'the bytes a level-flag change changes');

// ---- (e) the Mac layouts -------------------------------------------------
// Every layout reads to its size, and with ScummVM on disk the sizes are the
// header's.
for (const L of S.ZB_SAVE_LAYOUTS) if (S.zbSaveOffsets(L.name).end !== L.size) fail(`${L.name} reads ${S.zbSaveOffsets(L.name).end} bytes, not ${L.size}`);
let tipSizes = 0;
if (fs.existsSync(HDR)) {
  const h = fs.readFileSync(HDR, 'utf8'), size = k => +(new RegExp(`kStateFileSize${k} = (\\d+)`).exec(h) || [])[1];
  const expected = { 'v1.0BR': 'WinV10', 'v1.1US': 'WinV11', 'v2.0TLC small': 'TlcV20Compat', 'v2.0TLC': 'TlcV20', 'Mac v1.0': 'MacV10',
    'Mac v1.1US': 'MacV11US', 'Mac v1.1EU': 'MacV11EU', 'Mac v2.0TLC small': 'TlcV20Compat', 'Mac v2.0TLC': 'TlcV20' };
  for (const L of S.ZB_SAVE_LAYOUTS) { tipSizes++; if (size(expected[L.name]) !== L.size) fail(`${L.name} is ${L.size} bytes, the header's ${expected[L.name]} ${size(expected[L.name])}`); }
} else console.log('SKIP the Mac sizes against ScummVM, no reference/scummvm-zoombini');
// The test save written as each Mac layout of its fields (the magic 0x006A,
// the pads added) reads back to the same Zoombinis, places and levels, with
// its words big-endian, and writes back to the same bytes.
const asMac = (name, from = f) => {
  const g = structuredClone(Object.fromEntries(Object.entries(from).filter(([k]) => !['band', 'where', 'visits', 'routes', 'rewards', 'page', 'lastPage', 'layout'].includes(k))));
  const L = S.ZB_SAVE_LAYOUTS.find(l => l.name === name);
  g.layout = L; g.magic = 0x6a;
  for (const k of ['zmbPackIsle', 'zmbPackBC1', 'zmbPackBC2', 'zmbPackActive']) for (const e of g[k].entries) e.tlcPad = new Uint8Array(1);
  if (L.eu) { g.macEuChunkPad = new Uint8Array(2); g.macTwinGenStatusPad = new Uint8Array(3); for (const k of ['storedChunkBC1', 'storedChunkBC2', 'storedChunkTown']) for (const e of g[k].entries) e.tlcPad = new Uint8Array(2); }
  else g.macTwinGenStatusPad = 0;
  if (L.counters && !g.routePerfectCounters) { g.routePerfectCounters = [0, 0, 0, 0]; g.townDevelopLevel = 0; }
  return g;
};
// Mac v1.0 and v1.1EU have no perfect-crossing counters, so the routes are compared without them.
const view = r => JSON.stringify([r.where, r.routes.map(({ perfectCount, ...rest }) => rest), r.page, r.lastPage, r.rewards, r.zmbGeneratedCount, [...r.twinGenStatus]]);
for (const name of ['Mac v1.0', 'Mac v1.1US', 'Mac v1.1EU']) {
  const b = S.zbSaveWrite(asMac(name)), r = S.zbSaveRead(b);
  if (r.layout.name !== name) fail(`the test save as ${name} reads as ${r.layout.name}`);
  if (view(r) !== view(f)) fail(`the test save as ${name} reads back otherwise`);
  if (!same(S.zbSaveWrite(r), b)) fail(`the test save as ${name} does not write back`);
  const at = S.zbSaveOffsets(name).offsets.zmbGeneratedCount;
  if (b[at] !== 0 || b[at + 1] !== 16) fail(`${name}: zmbGeneratedCount is not 16 big-endian at 0x${at.toString(16)}`);
}
// The roster written for the Mac: its magic and words big-endian, read back the same.
const macWho = S.zbSaveRoster(S.zbSaveRosterWrite(Object.assign([...who], { mac: true, magic: 0x6a, next: who.next, count: who.count, entries: who.entries })));
eq([macWho.mac, macWho.magic, macWho.next, macWho.count, macWho.map(e => [e.name, e.file])], [true, 0x6a, 1, 1, [['Test', 'ZOOM0000']]], 'the roster as the Mac writes it');

// ---- (f) a save made by the Mac program ----------------------------------
// reference/saves/mac-2026-11-30 (or $ZB_SAVES/mac-2026-11-30): the US v1.1
// Mac program in SheepShaver. The dice on Zoombini Isle built one Zoombini,
// VOUTA, the arrow sent it toward the boat, and Command-Q saved the game.
const MACDIR = path.join(process.env.ZB_SAVES || path.join(REF, 'saves'), 'mac-2026-11-30');
let macRead = false;
if (fs.existsSync(path.join(MACDIR, 'ZOOM0000.txt'))) {
  const mb = new Uint8Array(fs.readFileSync(path.join(MACDIR, 'ZOOM0000.txt')));
  const mwb = new Uint8Array(fs.readFileSync(path.join(MACDIR, 'Zoombini.who')));
  const m = S.zbSaveRead(mb), mw = S.zbSaveRoster(mwb);
  eq([m.layout.name, m.magic, m.zmbGeneratedCount, m.page.key, m.band.length], ['Mac v1.1US', 0x6a, 1, 'PICKER', 0], 'the Mac save\'s layout, magic, count, page and band');
  eq(m.where.map(z => [z.where, z.name, z.traits, z.x ?? null]), [['PICKER', 'vouta', { hair: 3, eyes: 2, nose: 3, feet: 1 }, null]], 'the Mac save\'s Zoombinis');
  eq([m.zmbPackIsle.entries[0].posX, m.zmbPackIsle.entries[0].posY], [542, 446], 'where VOUTA stands');
  eq(m.routes.map(r => [r.level, r.crossed.length]), [[1, 0], [1, 0], [1, 0], [1, 0]], 'the Mac save\'s routes');
  eq([mw.mac, mw.magic, mw.next, mw.count, mw.map(e => [e.name, e.file])], [true, 0x6a, 1, 1, [['UntitledMacone', 'ZOOM0000']]], 'the Mac roster');
  if (!same(S.zbSaveWrite(m), mb)) fail('the Mac save does not write back');
  if (!same(S.zbSaveRosterWrite(mw), mwb)) fail('the Mac roster does not write back');
  macRead = true;
} else console.log('SKIP the save made by the Mac program, no reference/saves/mac-2026-11-30');

const names = f.where.map(z => z.name).join(', ');
if (fails) { console.log(`${fails} failure(s)`); process.exit(1); }
console.log(`ok: ${offsetsChecked} field offsets over 4 Windows layouts as zoombini_state.h has them, ${S.ZB_SAVE_LAYOUTS.length} layouts reading to their sizes${tipSizes ? ', which are the header\'s' : ''}, the save as 3 Mac layouts read back the same${macRead ? ', the Mac program\'s save read and written back' : ''}. "${who[0].name}" (${who[0].file}, ${f.layout.name}) at the map, the Allergic Cliffs crossed at level 1 by all, the band given up in the caves and its 16 back on the isle (${names}). Nothing at the camps or in town. Traits in the site's order. Save, roster and noise in ${S.ZB_SAVE_LAYOUTS.length} layouts write back byte for byte`);
