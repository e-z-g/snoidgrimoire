// The 2015 remake's files in zb-unity.js's reading, against UnityPy
// (remake_oracle.py), and opened in the page in headless Chrome.
//
//   ZB_REMAKE=<the Data folder> node utilities/remake_check.mjs
//
// Without ZB_REMAKE the check runs once for each build on this Mac: the
// iPhone app's Data folder (in /Applications, or the copy on ADDL6TB when
// that drive is mounted), Steam's Mac build's, Steam's Windows build's in
// zoombini-reference/remake-windows, and the Android build's
// in zoombini-reference/remake-android. That folder has the APKs in apk/,
// and their files unzipped and joined by zoombini-workbench
// tools/remake/android.sh (Data/, and the libraries in unzipped/lib). The
// check is also a comparison of every file out of the APKs, opened with
// zb-apk.js, with the files joined there, from the files and again from an
// address, a piece at a time (zb-range.js). ZB_REMAKE_PY
// defaults to the venv in zoombini-reference/remake. Without a build or
// UnityPy, the check is a SKIP. It is a comparison of every file's object counts
// by class, every text asset's bytes, every sound's rate, channels and
// length, and every texture (plain, ASTC or PVRTC) pixel for pixel. It
// builds the scripts' field layouts from the build's global-metadata.dat and
// its binary (zb-il2cpp.js): UnityFramework, Steam's GameAssembly.dylib or
// Android's libil2cpp.so file. For the iPhone and Android builds, both 2.4.8, it
// compares them class by class with the table that zoombini-workbench
// tools/remake/layouts.py writes from Cpp2IL's dump of the iPhone build
// (zoombini-reference/remake/layouts.json, ZB_REMAKE_LAYOUTS). For every
// build it reads every MonoBehaviour's fields by them, each to exactly its
// size.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { ROOT, site } from './load.mjs';
import { checkLayouts } from './remake_lay.mjs';
import { serve, loadPage, pageErrors } from './browser.mjs';
import { rangeServer as rangeServerOf } from './range_server.mjs';
const rangeServer = (...a) => rangeServerOf(S, ...a);

const BUILDS = [
  '/Applications/Zoombinis.app/Wrapper/Zoombinis.app/Data',
  '/Volumes/ADDL6TB/e-z-g-offload/Zoombinis.app/Wrapper/Zoombinis.app/Data',
  path.join(os.homedir(), 'Library', 'Application Support', 'Steam', 'steamapps', 'common', 'Zoombinis', 'Zoombinis.app', 'Contents', 'Resources', 'Data'),
  path.join(ROOT, '..', 'zoombini-reference', 'remake-android', 'Data'),
  path.join(ROOT, '..', 'zoombini-reference', 'remake-windows', 'Zoombinis', 'Zoombinis_Data'),
];
if (!process.env.ZB_REMAKE) {
  const found = BUILDS.filter(b => fs.existsSync(b));
  if (!found.length) { console.log(`SKIP: needs the remake's Data folder (${BUILDS.join(' or ')})`); process.exit(0); }
  let status = 0;
  for (const b of found) {
    console.log(`${b}:`);
    status = spawnSync(process.execPath, [process.argv[1]], { env: { ...process.env, ZB_REMAKE: b }, stdio: 'inherit' }).status || status;
  }
  process.exit(status);
}
const DATA = process.env.ZB_REMAKE;
const PY = process.env.ZB_REMAKE_PY || path.join(ROOT, '..', 'zoombini-reference', 'remake', '.venv', 'bin', 'python');
if (!fs.existsSync(DATA) || !fs.existsSync(PY)) {
  console.log(`SKIP: needs the remake's Data folder (${DATA}) and UnityPy (${PY})`);
  process.exit(0);
}
// The iPhone build's app folder has Data and Frameworks. Steam's Mac build
// has Contents, with Resources/Data and Frameworks. The Android build's
// folder has apk/, Data/ and unzipped/lib. Steam's Windows build, copied
// off the PC into zoombini-reference/remake-windows, has Zoombinis_Data
// beside GameAssembly.dll and UnityPlayer.dll.
const WINDOWS = /_Data$/.test(path.basename(DATA));
const STEAM = WINDOWS || path.basename(path.dirname(DATA)) === 'Resources';
const ANDROID = fs.existsSync(path.join(path.dirname(DATA), 'apk'));
const APP = STEAM && !WINDOWS ? path.dirname(path.dirname(DATA)) : path.dirname(DATA);
const LIB = path.join(APP, 'unzipped', 'lib', 'arm64-v8a');
const METADATA = STEAM ? path.join(DATA, 'il2cpp_data', 'Metadata', 'global-metadata.dat') : path.join(DATA, 'Managed', 'Metadata', 'global-metadata.dat');
const BINARY = WINDOWS ? path.join(APP, 'GameAssembly.dll') : STEAM ? path.join(APP, 'Frameworks', 'GameAssembly.dylib') : ANDROID ? path.join(LIB, 'libil2cpp.so') : path.join(APP, 'Frameworks', 'UnityFramework.framework', 'UnityFramework');
const FMOD = WINDOWS ? path.join(APP, 'UnityPlayer.dll') : STEAM ? path.join(APP, 'Frameworks', 'UnityPlayer.dylib') : ANDROID ? path.join(LIB, 'libunity.so') : BINARY;
const LAYOUTS = process.env.ZB_REMAKE_LAYOUTS || (STEAM ? null : path.join(ROOT, '..', 'zoombini-reference', 'remake', 'layouts.json'));
for (const p of [METADATA, BINARY, FMOD, LAYOUTS].filter(Boolean)) if (!fs.existsSync(p)) { console.log(`SKIP: needs ${p}`); process.exit(0); }
const vorbis = [];
const S = site();
const sha1 = b => crypto.createHash('sha1').update(b).digest('hex');
const problems = [];
const fail = m => { if (problems.length < 30) problems.push(m); };

const APK_NAMES = ['base.apk', 'split_config.arm64_v8a.apk', 'split_UnityDataAssetPack.apk'];
// A build's folder as served from an address: the Android build's APKs, or
// the app folder's files that its index lists (zbAddressIndexWants).
const SERVED = ANDROID ? path.join(APP, 'apk') : APP;
const servedPaths = (function walk(dir, rel = '') {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(d => d.isDirectory() ? walk(path.join(dir, d.name), rel + d.name + '/') : S.zbAddressIndexWants(rel + d.name) ? [rel + d.name] : []);
})(SERVED);

const VORBIS_DIR = path.join(path.dirname(PY), '..', '..', WINDOWS ? 'vorbis-oracle-windows' : STEAM ? 'vorbis-oracle-steam-mac' : ANDROID ? 'vorbis-oracle-android' : 'vorbis-oracle');

// The Android build's APKs: every file zb-apk.js reads out of them, against
// the same file unzipped and joined.
if (ANDROID) {
  const apkDir = path.join(APP, 'apk');
  const apks = await Promise.all(fs.readdirSync(apkDir).filter(n => n.endsWith('.apk')).map(async n => new File([await fs.openAsBlob(path.join(apkDir, n))], n)));
  const t0 = performance.now(), out = await S.zbApkFiles(apks), ms = performance.now() - t0;
  const where = n => n === 'global-metadata.dat' ? METADATA : n === path.basename(BINARY) ? BINARY : n === path.basename(FMOD) ? FMOD : path.join(DATA, n);
  let same = 0;
  for (const f of out) {
    if (!fs.existsSync(where(f.name))) { fail(`${f.name}, out of the APKs, is not among the files joined`); continue; }
    if (sha1(new Uint8Array(await f.arrayBuffer())) === sha1(fs.readFileSync(where(f.name)))) same++;
    else fail(`${f.name}: out of the APKs it differs from the file joined`);
  }
  const joined = fs.readdirSync(DATA).filter(n => fs.statSync(path.join(DATA, n)).isFile()).length + 3;
  if (out.length !== joined) fail(`${out.length} files out of the APKs, against ${joined} joined`);
  console.log(`${same.toLocaleString()} of ${out.length.toLocaleString()} files out of ${apks.length} APKs the same as those joined, read in ${Math.round(ms)} ms`);

  // The same APKs read from an address a piece at a time (zb-range.js).
  const remote = await rangeServer(apkDir, APK_NAMES);
  const far = await S.zbApkFiles(await Promise.all(APK_NAMES.map(n => S.zbRangeOpen(remote.base + n, n))));
  const opened = { ...remote.sent };
  let farSame = 0;
  for (const f of far) {
    if (!fs.existsSync(where(f.name))) { fail(`${f.name}, out of the APKs at an address, is not among the files joined`); continue; }
    if (sha1(new Uint8Array(await f.arrayBuffer())) === sha1(fs.readFileSync(where(f.name)))) farSame++;
    else fail(`${f.name}: out of the APKs at an address it differs from the file joined`);
  }
  if (far.length !== out.length) fail(`${far.length} files out of the APKs at an address, against ${out.length}`);
  console.log(`${farSame.toLocaleString()} of ${far.length.toLocaleString()} files out of the APKs at an address the same as those joined. Opening took ${opened.requests} requests and ${(opened.bytes / 1e6).toFixed(1)} MB`);
  remote.close();
}
fs.mkdirSync(VORBIS_DIR, { recursive: true });
const oracle = JSON.parse(spawnSync(PY, [path.join(ROOT, 'utilities', 'remake_oracle.py'), DATA, VORBIS_DIR], { encoding: 'utf8', maxBuffer: 1 << 28 }).stdout);
const fileBytes = new Map();
const bytesOf = name => { if (!fileBytes.has(name)) fileBytes.set(name, new Uint8Array(fs.readFileSync(path.join(DATA, name)))); return fileBytes.get(name); };
const side = (p, offset, size) => bytesOf(S.zbUnitySideName(p)).subarray(offset, offset + size);

let objects = 0, texts = 0, sounds = 0, textures = 0, decodeMs = 0;
const parsed = new Map(), monos = [];
for (const name of fs.readdirSync(DATA).sort()) {
  const p = path.join(DATA, name);
  if (!fs.statSync(p).isFile()) continue;
  const bytes = bytesOf(name), hs = S.zbUnityHeaderSize(bytes.subarray(0, 48));
  if (!hs) continue;
  const sf = S.zbUnityParse(bytes.subarray(0, hs)), want = oracle[name];
  parsed.set(name, sf);
  if (!want) { fail(`${name}: UnityPy has no objects`); continue; }
  const classes = {};
  for (const o of sf.objects) classes[o.classId] = (classes[o.classId] || 0) + 1;
  if (JSON.stringify(Object.entries(classes).sort()) !== JSON.stringify(Object.entries(want.classes).map(([k, v]) => [k, v]).sort()))
    fail(`${name}: classes ${JSON.stringify(classes)} against ${JSON.stringify(want.classes)}`);
  for (const o of sf.objects) {
    let v;
    try { v = S.zbUnityRead(sf, o, bytes.subarray(sf.dataOffset + o.start, sf.dataOffset + o.start + o.size)); }
    catch (e) { fail(`${name} ${o.pathId}: ${e.message}`); continue; }
    objects++;
    const id = String(o.pathId);
    if (o.classId === 114) monos.push([name, o, v]);
    else if (o.classId === 49) {
      texts++;
      const [n, h] = want.text[id] || [];
      if (n !== v.m_Name || h !== sha1(v.m_Script)) fail(`${name} TextAsset ${id} ${v.m_Name}: differs`);
    } else if (o.classId === 83) {
      sounds++;
      const [n, rate, channels, length] = want.sounds[id] || [];
      const bank = S.zbFsbRead(side(v.m_Resource.m_Source, v.m_Resource.m_Offset, v.m_Resource.m_Size)), s = bank.samples[0];
      const got = [v.m_Name, s.rate, s.channels, Math.round(s.count / s.rate * 1000) / 1000];
      if (n !== got[0] || rate !== got[1] || channels !== got[2] || Math.abs(length - got[3]) > 0.002)
        fail(`${name} AudioClip ${id}: ${JSON.stringify(got)} against ${JSON.stringify(want.sounds[id])}`);
      if (bank.codec === 2 && !S.zbFsbWav(bank, s)) fail(`${name} AudioClip ${id}: no WAV`);
      if (bank.codec === 15) vorbis.push({ name, id, clip: v.m_Name, s });
    } else if (o.classId === 28 && want.textures[id]) {
      textures++;
      let data = v['image data'];
      if (!data.length && v.m_StreamData.size) data = side(v.m_StreamData.path, v.m_StreamData.offset, v.m_StreamData.size);
      const t0 = performance.now(), img = S.zbUnityTexturePixels(v.m_TextureFormat, v.m_Width, v.m_Height, data);
      decodeMs += performance.now() - t0;
      if (!img || sha1(img.rgba) !== want.textures[id][1]) fail(`${name} Texture2D ${id} ${v.m_Name}: pixels differ`);
    }
  }
}
// The Vorbis sounds: each one's setup header found in FMOD's binary, made
// into an Ogg file, decoded by ffmpeg and held to FMOD's decoding (written
// by the oracle as WAV), over the samples the sound has.
{
  const setups = S.zbVorbisSetups(new Uint8Array(fs.readFileSync(FMOD)), vorbis.map(v => v.s.setupCrc));
  const ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
  let matched = 0;
  for (const v of vorbis) {
    const setup = setups.get(v.s.setupCrc);
    if (!setup) { fail(`${v.name} AudioClip ${v.id} ${v.clip}: no setup header with CRC ${v.s.setupCrc}`); continue; }
    const ogg = S.zbFsbOgg(v.s, setup);
    if (!ffmpeg) continue;
    const dec = spawnSync('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-f', 's16le', '-acodec', 'pcm_s16le', 'pipe:1'], { input: Buffer.from(ogg), maxBuffer: 1 << 28 });
    const wav = fs.readFileSync(path.join(VORBIS_DIR, `${v.name}-${v.id}.wav`));
    const expected = new Int16Array(wav.buffer.slice(wav.byteOffset + 44, wav.byteOffset + wav.length - (wav.length - 44) % 2));
    const actual = new Int16Array(dec.stdout.buffer.slice(dec.stdout.byteOffset, dec.stdout.byteOffset + dec.stdout.length - dec.stdout.length % 2));
    const n = v.s.count * v.s.channels;
    if (dec.status || actual.length < n || expected.length < n) { fail(`${v.clip}: ffmpeg gave ${actual.length} samples of ${n} (${String(dec.stderr).slice(0, 80)})`); continue; }
    let err = 0, peak = 1;
    for (let i = 0; i < n; i++) { err += (expected[i] - actual[i]) ** 2; peak = Math.max(peak, Math.abs(expected[i])); }
    const rms = Math.sqrt(err / n) / peak;
    if (rms > 0.001) fail(`${v.clip}: differs from FMOD's decoding by ${rms.toFixed(5)} of its peak`);
    else matched++;
  }
  console.log(`${vorbis.length} Vorbis sounds, ${setups.size} setup headers found in ${path.basename(FMOD)}, ${ffmpeg ? matched + ' matching FMOD\'s decoding' : 'not decoded (no ffmpeg)'}`);
}
const plainWanted = Object.entries(oracle).filter(([n]) => fileBytes.has(n)).map(([, f]) => f).reduce((n, f) => n + Object.keys(f.textures).length, 0);
if (textures !== plainWanted) fail(`${textures} textures read, UnityPy has ${plainWanted}`);

// The layouts built from the metadata and the binary, against layouts.py's.
const binaryFd = fs.openSync(BINARY, 'r');
const readBinary = async (at, n) => { const b = new Uint8Array(n); fs.readSync(binaryFd, b, 0, n, at); return b; };
const t0 = performance.now();
const built = await S.zbIl2cppLayouts(new Uint8Array(fs.readFileSync(METADATA)), readBinary);
const buildMs = performance.now() - t0;
fs.closeSync(binaryFd);
const layouts = built.layouts, expectedLayouts = LAYOUTS ? JSON.parse(fs.readFileSync(LAYOUTS, 'utf8')) : {};
let layoutsSame = 0;
for (const [cls, expected] of Object.entries(expectedLayouts)) {
  if (JSON.stringify(layouts[cls]) === JSON.stringify(expected)) layoutsSame++;
  else fail(`layout ${cls}: ${JSON.stringify(layouts[cls])} against layouts.py's ${JSON.stringify(expected)}`);
}
console.log(`${LAYOUTS ? `${layoutsSame} of ${Object.keys(expectedLayouts).length} layouts as layouts.py has them, of ` : ''}${Object.keys(layouts).length} built in ${Math.round(buildMs)} ms (registration at 0x${built.registration.toString(16)}, ${built.typeCount.toLocaleString()} types)`);

// Each MonoBehaviour by its script's class, whose MonoScript may be in another file.
const scriptOf = (name, p) => {
  const target = p.m_FileID === 0 ? name : S.zbUnitySideName(parsed.get(name).externals[p.m_FileID - 1]);
  const sf = parsed.get(target), o = sf && sf.objects.find(x => x.pathId === p.m_PathID);
  if (!o) return null;
  const b = bytesOf(target), s = S.zbUnityRead(sf, o, b.subarray(sf.dataOffset + o.start, sf.dataOffset + o.start + o.size));
  return (s.m_Namespace ? s.m_Namespace + '.' : '') + s.m_ClassName;
};
let monoRead = 0;
const monoBad = new Map();
for (const [name, o, v] of monos) {
  const cls = scriptOf(name, v.m_Script);
  try {
    if (!cls) throw new Error('its MonoScript is not found');
    S.zbUnityScriptFields(layouts, cls, v.rest, parsed.get(name).little);
    monoRead++;
  } catch (e) {
    if (!monoBad.has(cls)) monoBad.set(cls, []);
    monoBad.get(cls).push(`${name} ${o.pathId}: ${e.message}`);
  }
}
for (const [cls, list] of monoBad) fail(`${list.length} ${cls} not read exactly, as ${list[0]}`);
console.log(`${monoRead.toLocaleString()} of ${monos.length.toLocaleString()} MonoBehaviours read by their scripts' layouts to exactly their size`);

// Scenario's reading of the remake: every .swf read to its last byte, with
// every clip's first frame and its atlases found by their Resources paths;
// every scene's sprites and clips, as they are in zbRemakeScene, found
// in the files; the town's four backdrops; and the trait names that the
// Snoids pane reads from Bubblewonder Abyss, against REMAKE.md's table.
const objAt = (name, id) => {
  const sf = parsed.get(name);
  if (!sf) return null;
  if (!sf.byId) sf.byId = new Map(sf.objects.map(o => [o.pathId, o]));
  return sf.byId.get(id) || null;
};
const readAt = (name, id) => { const sf = parsed.get(name), o = objAt(name, id), b = bytesOf(name); return S.zbUnityRead(sf, o, b.subarray(sf.dataOffset + o.start, sf.dataOffset + o.start + o.size)); };
const targetOf = (name, p) => {
  if (!p || (!p.m_FileID && !p.m_PathID)) return null;
  const t = p.m_FileID === 0 ? name : S.zbUnitySideName(parsed.get(name).externals[p.m_FileID - 1]);
  return objAt(t, p.m_PathID) ? { file: t, pathId: p.m_PathID } : null;
};
const sceneApi = {
  objects: n => parsed.get(n).objects,
  async read(n, id) {
    const v = readAt(n, id);
    if (objAt(n, id).classId !== 114) return v;
    const cls = scriptOf(n, v.m_Script);
    if (cls) try { Object.assign(v, S.zbUnityScriptFields(layouts, cls, v.rest, parsed.get(n).little)); } catch (e) { /* the header only */ }
    return v;
  },
  target: targetOf,
};
const byPath = new Map();
let sceneList = [], sortingLayers = [];
for (const o of parsed.get('globalgamemanagers').objects) {
  if (o.classId === 147) for (const [p, ptr] of readAt('globalgamemanagers', o.pathId).m_Container) {
    const t = targetOf('globalgamemanagers', ptr);
    if (!t) continue;
    if (!byPath.has(p)) byPath.set(p, []);
    byPath.get(p).push(t);
  }
  if (o.classId === 141) sceneList = readAt('globalgamemanagers', o.pathId).scenes;
  if (o.classId === 78) sortingLayers = readAt('globalgamemanagers', o.pathId).m_SortingLayers;
}
const atPath = (p, cls) => (byPath.get(p.toLowerCase()) || []).find(t => objAt(t.file, t.pathId).classId === cls) || null;
const swfs = new Map();
const swfAt = p => {
  const k = p.toLowerCase();
  if (!swfs.has(k)) { const t = atPath(k + '/' + k.split('/').pop(), 49); swfs.set(k, t ? S.zbUniSwfRead(readAt(t.file, t.pathId).m_Script) : null); }
  return swfs.get(k);
};
let swfCount = 0, clipCount = 0, swfBytes = 0;
for (const [p, list] of byPath) {
  if (!/\.swf$/.test(p)) continue;
  const swfPath = p.slice(0, p.lastIndexOf('/'));
  let swf;
  try { swf = swfAt(swfPath); swfBytes += readAt(list[0].file, list[0].pathId).m_Script.length; }
  catch (e) { fail(`${p}: ${e.message}`); continue; }
  swfCount++;
  for (const [name, clip] of Object.entries(swf.byClass)) {
    if (clip.kind !== 'clip') continue;
    clipCount++;
    try {
      for (const op of S.zbUniSwfFrame(swf, name, 0)) if (!atPath(swfPath + '/' + S.zbUniSwfAtlasName(swfPath, op.texture), 28)) throw new Error(`no atlas ${op.texture}`);
    } catch (e) { fail(`${p} ${name}: ${e.message}`); }
  }
}
console.log(`${swfCount} uniSWF files, each read to its last byte (${swfBytes.toLocaleString()} bytes), the first frames of ${clipCount.toLocaleString()} clips with their atlases`);
let sceneSprites = 0, sceneClips = 0, scenesRead = 0, ponds = 0, floors = 0, lairs = 0;
const sceneFiles = new Map();   // a scene with sprites -> the files its sprites and textures are in
for (let i = 0; i < sceneList.length; i++) {
  if (!parsed.has('level' + i)) continue;
  let scene;
  try { scene = await S.zbRemakeScene('level' + i, sceneApi, sortingLayers); } catch (e) { fail(`level${i}: ${e.message}`); continue; }
  scenesRead++;
  const files = new Set(['level' + i]);
  for (const it of scene.items) {
    if (it.kind === 'sprite') {
      const tex = targetOf(it.file, readAt(it.file, it.pathId).m_RD.texture);
      if (!tex) fail(`level${i} ${it.name}: its sprite's texture is not found`);
      else { sceneSprites++; files.add(it.file); files.add(tex.file); }
    } else {
      const swf = swfAt(it.swf);
      if (!swf || !swf.byClass[it.symbol]) fail(`level${i} ${it.name}: the clip ${it.symbol} of ${it.swf} is not found`);
      else sceneClips++;
    }
  }
  if (files.size > 1) sceneFiles.set(i, files);
  // Stone Rise's floor: a stone for each of the 117 cells of the 1996 field, a connector for each two
  // neighbors, and a field of every kind of cell read back from the drawing's sprites (zbRemakeStones).
  if (scene.floor) {
    floors++;
    const { floor } = scene, tiles = [...Array(117).keys()].map(c => S.zbRemakeFloorTile(floor, c));
    if (tiles.some(t => !t) || new Set(tiles).size !== 117) fail(`level${i}: there is no stone for a cell of the 1996 game`);
    else {
      const kindAt = c => ['stone', 'join', 'join', 'none', 'base', 'stone', 'join', null][c % 8], lookAt = c => (kindAt(c) == null ? null : kindAt(c) === 'none' ? 'none' : c % 3 ? 'gray' : 'red');
      const cells = tiles.map((t, c) => ({ look: lookAt(c), height: 0, icon: kindAt(c) === 'join' && c % 5 ? c % 4 : -1, arcs: [0, 1, 2].map(k => S.zbShotSlidesNeighbor(c, k) >= 0) }));
      const z = { traits: {} }, laid = S.zbRemakeStones(scene, { cells, kinds: tiles.map((t, c) => kindAt(c)), standing: [{ cell: 40, zoombini: z }] });
      const at = new Map(laid.scene.items.map(it => [it.go, `${it.file} ${it.pathId}`])), is = (go, name) => at.get(go) === (name ? `${floor.sprites[name].file} ${floor.sprites[name].pathId}` : undefined);
      let joined = 0, pairs = 0;
      tiles.forEach((t, c) => {
        const lit = lookAt(c) === 'red', kind = kindAt(c), icon = cells[c].icon >= 0 ? S.ZB_FLOOR_SYMBOLS[cells[c].icon] : null;
        const glow = kind === 'base' ? 'solid' : kind === 'stone' ? (lit ? 'glowLit' : 'glowEmpty') : kind === 'join' && lit ? 'glowLit' : null;
        if (!is(t.parts.glow.go, glow) || !is(t.parts.glyph.go, icon && icon + (lit ? 'Lit' : ''))) fail(`level${i}: cell ${c} (${kind}, ${lookAt(c)}, ${icon}) is not drawn as read`);
        for (let k = 0; k < 3; k++) {
          const n = S.zbShotSlidesNeighbor(c, k);
          if (n < 0) continue;
          pairs++;
          const both = lit && lookAt(n) === 'red' ? 'Lit' : '';
          for (const [from, to] of [[t, tiles[n]], [tiles[n], t]]) for (const e of S.ZB_FLOOR_EDGES) if (from.near[e] === to && is(from.parts[e].go, e + both)) joined++;
        }
      });
      if (joined !== pairs) fail(`level${i}: ${joined} connectors for ${pairs} pairs of neighbors`);
      const spot = laid.spots.get(z);
      if (!spot || spot[0] !== tiles[40].x || spot[1] !== tiles[40].y) fail(`level${i}: a Zoombini on a stone is not drawn there`);
    }
  }
  // The Lion's Lair: sixteen stones in a row, the first the nearest to the ledge where the band waits.
  if (scene.lair) {
    lairs++;
    const stones = scene.lair, far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), ledge = scene.arrival[4];
    if (stones.length !== 16 || stones.slice(1).some((p, k) => far(p, stones[k]) > 200)) fail(`level${i}: the lair's path is not sixteen stones in a row`);
    if (far(stones[0], ledge) > far(stones[15], ledge)) fail(`level${i}: the lair's first stone is not the one at the ledge`);
  }
  // The toads' pond: 144 pads, and a sprite or a part by name for each thing in a 1996 reading (zbRemakePond).
  if (scene.pond) {
    ponds++;
    const { pads, shapes, marks } = scene.pond, gos = new Set(scene.items.map(it => it.go));
    if (pads.length !== 144 || new Set(pads.map(p => p.row * 12 + p.col)).size !== 144 || !pads.every(p => p.row < 12 && p.col < 12 && gos.has(p.pad) && gos.has(p.mark))) fail(`level${i}: the pond is not 12 rows of 12 pads`);
    const names = shapes.map(at => at && readAt(at.file, at.pathId).m_Name).join();
    if (names !== 'lilypad1,lilypad2,lilypad3,lilypad4') fail(`level${i}: the pad shapes are ${names}`);
    for (const p of S.ZB_REMAKE_PATTERNS) for (const c of S.ZB_REMAKE_MARK_COLORS) if (!marks[`${p}_${c}`]) fail(`level${i}: there is no mark ${p}_${c}`);
    const toads = scene.items.filter(it => it.symbol === 'Toads'), parts = new Set();
    if (toads.length !== 12) fail(`level${i}: ${toads.length} toads on the bank`);
    else for (const op of S.zbUniSwfFrame(swfAt(toads[0].swf), 'Toads', 0)) for (const n of op.chain) parts.add(n);
    for (const t of S.ZB_REMAKE_TATTOOS) if (!parts.has(t)) fail(`level${i}: a toad has no part ${t}`);
    // A pond with a different look at each pad, one pad unread and one toad gone, read back from the drawing's sprites.
    const grid = f => Array.from({ length: 12 }, (_, r) => Array.from({ length: 12 }, (_, c) => (r === 3 && c === 5 ? null : f(12 * r + c))));
    const look = { shape: grid(k => k % 4), pattern: grid(k => k % 3), color: grid(k => k % 5) };
    const drawn = S.zbRemakePond(scene, { pond: { pads: look, unread: 1 }, toads: [...Array(11).keys()].map(k => ({ toad: k, tattoo: 11 - k })), wand: null }).scene.items;
    const nameOf = go => { const it = drawn.find(q => q.go === go); return it ? readAt(it.file, it.pathId).m_Name : null; };
    for (const p of pads) {
      const s = look.shape[p.row][p.col], m = s == null ? null : `lilypadflowers_${S.ZB_REMAKE_PATTERNS[look.pattern[p.row][p.col]]}_${S.ZB_REMAKE_MARK_COLORS[look.color[p.row][p.col]]}`;
      if (nameOf(p.pad) !== (s == null ? null : `lilypad${s + 1}`) || nameOf(p.mark) !== m) fail(`level${i}: the pad at row ${p.row}, column ${p.col} is drawn as ${nameOf(p.pad)} and ${nameOf(p.mark)}`);
    }
    const waiting = drawn.filter(it => it.symbol === 'Toads').sort((a, b) => b.matrix[5] - a.matrix[5]);
    if (waiting.length !== 11 || !waiting.every((it, k) => it.without.size === 11 && !it.without.has(S.ZB_REMAKE_TATTOOS[11 - k]))) fail(`level${i}: the toads' tattoos are not the ones given`);
    if (drawn.some(it => /^(ZoombiniDropTarget|(Under|Fill|Over)Layer)$/.test(it.name))) fail(`level${i}: a light or a wand is in a pond read without one`);
  }
}
if (ponds !== 1) fail(`${ponds} scenes with a pond`);
if (floors !== 1) fail(`${floors} scenes with Stone Rise's floor`);
if (lairs !== 1) fail(`${lairs} scenes with the lair's stones`);
// The other ten puzzles laid out from readings made up in remake_lay.mjs.
const laidOut = await checkLayouts(S, { sceneList, sceneApi, sortingLayers, atPath, swfAt, readAt, targetOf }, fail);
console.log(`${laidOut.count} readings of ${laidOut.places} puzzles laid out in their scenes`);
const towns = ['north', 'east', 'south', 'west'].map(d => atPath(`zoombiniville/zoombiniville_${d}_bg`, 1));
const townItems = [];
for (const t of towns) townItems.push(t ? (await S.zbRemakeScene(t.file, sceneApi, sortingLayers, t.pathId)).items.length : 0);
if (townItems.some(n => !n)) fail(`the town's backdrops draw ${townItems.join(', ')} things`);
console.log(`${scenesRead} scenes read, with ${sceneSprites.toLocaleString()} sprites and ${sceneClips} clips found, and the town's four backdrops with ${townItems.join(', ')}`);
const expectedNames = { hair: ['shaggy', 'polytail', 'tuft', 'buzz', 'hat'], eyes: ['dots', 'sleepy', 'sunglasses', 'glasses', 'single'],
  nose: ['yellow', 'purple', 'red', 'green', 'blue'], feet: ['wheels', 'propeller', 'spring', 'sneakers', 'skates'] };
const abyss = sceneList.findIndex(p => /bubblewonder/i.test(p));
let traitNames = null;
for (const o of (parsed.get('level' + abyss) || { objects: [] }).objects) {
  if (o.classId !== 114) continue;
  const v = await sceneApi.read('level' + abyss, o.pathId);
  if (!v._zoombiniHair) continue;
  traitNames = {};
  for (const [t, f] of [['hair', '_zoombiniHair'], ['eyes', '_zoombiniEyes'], ['nose', '_zoombiniNose'], ['feet', '_zoombiniFeet']])
    traitNames[t] = v[f].map(p => { const at = targetOf('level' + abyss, p); return at ? readAt(at.file, at.pathId).m_Name.replace(/^[a-z]+_/, '') : ''; });
}
if (JSON.stringify(traitNames) !== JSON.stringify(expectedNames)) fail(`the trait names read ${JSON.stringify(traitNames)}`);
else console.log('the twenty trait names read from BubblewonderAbyssGrid as REMAKE.md has them');
console.log(`${objects.toLocaleString()} objects read, ${texts} text assets, ${sounds} sounds and ${textures} textures as UnityPy has them (decoded in ${(decodeMs / 1000).toFixed(1)} s)`);

// The tunes found in the soundtrack that comes with Steam's copies, by
// zb-tunes.js against remake_tunes_oracle.py, both on the tunes as UnityPy
// decodes them and the MP3 files as ffmpeg decodes them. Only the Windows
// build's folder, as copied off the PC, has the soundtrack beside it.
const SOUNDTRACK = path.join(APP, '_Zoombinis Original Soundtrack');
let tunesExpected = null;
if (WINDOWS && fs.existsSync(SOUNDTRACK)) {
  const out = path.join(path.dirname(PY), '..', '..', 'tunes-oracle-windows');
  tunesExpected = JSON.parse(spawnSync(PY, [path.join(ROOT, 'utilities', 'remake_tunes_oracle.py'), DATA, SOUNDTRACK, out], { encoding: 'utf8', maxBuffer: 1 << 26 }).stdout);
  const pcm = f => { const b = spawnSync('ffmpeg', ['-v', 'quiet', '-i', f, '-ac', '1', '-ar', '8000', '-f', 'f32le', '-'], { maxBuffer: 1 << 30 }).stdout; return new Float32Array(b.buffer, b.byteOffset, b.length / 4); };
  const names = fs.readdirSync(SOUNDTRACK).filter(n => /\.mp3$/i.test(n)).sort();
  const t0 = performance.now(), tracks = names.map(n => S.zbChroma(pcm(path.join(SOUNDTRACK, n))));
  let found = 0;
  for (const [tune, want] of Object.entries(tunesExpected)) {
    const r = S.zbTuneFind(S.zbChroma(pcm(path.join(out, tune + '.wav'))), tracks);
    const got = r && [names[r.track], r.at];
    if (!want !== !got || (want && (want[0] !== got[0] || Math.abs(want[1] - got[1]) > 0.5))) fail(`tune ${tune}: ${JSON.stringify(got)} against ${JSON.stringify(want)}`);
    if (got) found++;
  }
  console.log(`${found} of ${Object.keys(tunesExpected).length} tunes found in the ${names.length} tracks of the soundtrack as numpy finds them, in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
}

// The page: the files handed to it, then a view of each kind.
const handedPath = n => n === 'global-metadata.dat' ? METADATA : n === path.basename(BINARY) ? BINARY : n === path.basename(FMOD) ? FMOD : path.join(DATA, n);
const files = http.createServer((req, res) => {
  const name = decodeURIComponent(req.url.slice(1));
  const p = handedPath(name);
  if (!p.startsWith(APP) || !fs.existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Access-Control-Allow-Origin': '*', 'Content-Length': fs.statSync(p).size });
  fs.createReadStream(p).on("error", e => console.log("serve", name, e.message)).pipe(res).on("error", e => console.log("send", name, e.message));
});
await new Promise(r => files.listen(0, '127.0.0.1', r));
const filesBase = `http://127.0.0.1:${files.address().port}/`;
const names = fs.readdirSync(DATA).filter(n => fs.statSync(path.join(DATA, n)).isFile());
// Each view is from the smallest file with one, counted with its
// side files, so that the files handed to the page are as few as possible.
const weight = n => names.filter(m => m === n || m.startsWith(n + '.')).reduce((t, m) => t + fs.statSync(path.join(DATA, m)).size, 0);
const byWeight = [...names].sort((a, b) => weight(a) - weight(b));
const pick = (cls, pred) => {
  for (const name of byWeight) {
    const b = bytesOf(name), hs = S.zbUnityHeaderSize(b.subarray(0, 48));
    if (!hs) continue;
    const sf = S.zbUnityParse(b.subarray(0, hs));
    for (const o of sf.objects) if (o.classId === cls && (!pred || pred(name, o))) return [name, o.pathId];
  }
  return null;
};
// The texture is one with pixels: an empty one's SHA-1 is that of no bytes.
const textureView = pick(28, (n, o) => oracle[n] && oracle[n].textures[String(o.pathId)] && oracle[n].textures[String(o.pathId)][1] !== sha1(new Uint8Array(0))), spriteView = pick(213);
const views = [
  textureView, pick(49), pick(83), spriteView, pick(1), pick(114),
  vorbis.length ? pick(83, (n, o) => vorbis.some(v => v.name === n && v.id === String(o.pathId))) : null,
].filter(Boolean);
const vorbisView = vorbis.length ? views[views.length - 1].join('/') : null;
// The files handed to the page are the views' files, not the whole folder, since a
// headless page has limited room for blobs. The texture and the sprite
// read their pixels from the .resS beside their file, and the sounds from
// resources.resource. In the Android build each file named by a hex id
// has its pixels and sounds in the .resource beside it. The MonoBehaviour's scripts are in
// globalgamemanagers.assets, and for its fields the metadata and the
// binary are handed over too, as from the app folder.
const pixelFiles = [textureView, spriteView].filter(Boolean).map(([f]) => f + '.resS');
// The scene drawn in the page is the one whose sprites' files weigh least.
const sceneWeight = files => [...files].reduce((t, f) => t + weight(f), 0);
const [sceneShown, sceneShownFiles] = [...sceneFiles].sort((a, b) => sceneWeight(a[1]) - sceneWeight(b[1]))[0] || [null, new Set()];
for (const f of sceneShownFiles) pixelFiles.push(f, f + '.resS', f + '.resource');
const handed = names.filter(n => views.some(([f]) => n === f || n === f + '.resource') || pixelFiles.includes(n) || sceneShownFiles.has(n) || /^(resources\.resource|globalgamemanagers|globalgamemanagers\.assets)$/.test(n))
  .concat([...new Set(['global-metadata.dat', path.basename(BINARY), path.basename(FMOD)])]);
fileBytes.clear();
console.log(`the page is handed ${handed.length} files, ${Math.round(handed.reduce((t, n) => t + fs.statSync(handedPath(n)).size, 0) / 1e6)} MB (${handed.join(', ')})`);
const srv = await serve();
for (const device of [null, { width: 390, height: 844, scale: 2, mobile: true }]) {
  const r = await loadPage(srv.base + 'index.html', 'typeof remakeTake === "function" && document.readyState === "complete"', 240000, {
    device: device || undefined,
    then: async ({ evaluate }) => {
      const out = [];
      await evaluate('window.REMAKE_TEST = []');
      for (const n of handed) await evaluate(`(async () => { REMAKE_TEST.push(new File([await (await fetch(${JSON.stringify(filesBase)} + encodeURIComponent(${JSON.stringify(n)}))).arrayBuffer()], ${JSON.stringify(n)})); })()`);
      await evaluate(`(async () => {
        await remakeTake(REMAKE_TEST);
        document.getElementById('start').hidden = true; document.getElementById('views').hidden = false;
        location.hash = '#remake';
      })()`);
      const wait = async (test, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await evaluate(test)) return true; await new Promise(r => setTimeout(r, 200)); } return false; };
      if (!await wait(`/objects/.test(document.getElementById('view').textContent)`)) out.push('#remake shows no files');
      for (const [file, id] of views) {
        await evaluate(`location.hash = ${JSON.stringify('#remake/' + encodeURIComponent(file) + '/' + id)}`);
        if (!await wait(`!!document.querySelector('#view pre.fields') && !/could not be shown/.test(document.getElementById('view').textContent)`)) out.push(`${file} ${id} did not show`);
        else if (await evaluate(`/could not be read|not open|Only its header/.test(document.getElementById('view').textContent)`)) out.push(`${file} ${id}: its script's fields were not read`);
        else if (`${file}/${id}` === vorbisView && !await wait(`!!document.querySelector('#view audio')`, 90000)) out.push(`${file} ${id}: the Vorbis sound did not play`);
      }
      out.push({ layoutMs: await evaluate('(async () => { await remakeLayouts(); return REMAKE_IL2CPP.ms; })()') });
      const shown = await evaluate(`[!!document.querySelector('#view canvas, #view audio, #view pre')]`);
      out.push(...(shown[0] ? [] : ['the last view is empty']));
      // The remake in Scenario, Components and the Resources list, from the
      // catalog in globalgamemanagers.
      const shows = async (hash, test, what) => {
        await evaluate(`location.hash = ${JSON.stringify(hash)}`);
        if (!await wait(test)) out.push(`${hash}: ${what}`);
      };
      await shows('#scenario/places', `/Allergic Cliffs/.test(document.getElementById('view').textContent) && document.querySelectorAll('#view tr').length >= 24`, 'the scenes are not listed by name');
      await shows('#remake/@resources', `document.querySelectorAll('#view .ids a').length >= 1000`, 'the Resources paths are not listed');
      await shows('#components/text', `document.querySelectorAll('#view details a').length >= 1`, 'the text assets are not in the gallery');
      await shows('#scenario/puzzles', `document.querySelectorAll('#view details').length === 12`, 'the twelve puzzles are not listed');
      if (sceneShown != null) await shows(`#scenario/places/${sceneShown}`, `(() => { const c = document.querySelector('#view canvas.scene'); if (!c) return false; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] !== 0x33 || d[i + 1] !== 0x33 || d[i + 2] !== 0x44) n++; return n > 1000 && document.querySelectorAll('#view tr').length > 1; })()`, 'the scene is not drawn');
      await shows('#components/sounds', `document.querySelectorAll('#view button.play').length >= 1`, 'the sounds are not in the gallery');
      await evaluate(`(() => { window.Audio = function () { return { play() {} }; }; const b = document.querySelector('#view button.play'); b.closest('details').open = true; b.click(); })()`);
      if (!await wait(`/Hz/.test(document.querySelector('#view td.note').textContent)`)) out.push('no sound in the gallery was heard');
      return out;
    },
  });
  for (const e of pageErrors(r.console)) fail(`page${device ? ' (phone)' : ''}: ${e.text}`);
  if (!r.met) fail('the page is not loaded');
  for (const m of r.more || []) {
    if (m && m.layoutMs !== undefined) console.log(`the layouts' build time in the page is ${Math.round(m.layoutMs)} ms${device ? ' (phone)' : ''}`);
    else fail(`page${device ? ' (phone)' : ''}: ${m}`);
  }
}
// The build in the page from an address, as from Cloudflare R2,
// read a piece at a time (zb-range.js): with an index of the folder
// (snoidgrimoire-index.bin), and for the Android build without one too,
// from the three APKs alone. Each time a MonoBehaviour of level0 shows its
// script's fields, and a scene is drawn.
const indexBytes = await S.zbAddressIndexBuild(await Promise.all(servedPaths.map(async p => ({ path: p, file: new File([await fs.openAsBlob(path.join(SERVED, p))], path.basename(p)) }))));
console.log(`the index of ${servedPaths.length} files, ${(indexBytes.length / 1e6).toFixed(2)} MB`);
for (const withIndex of ANDROID ? [false, true] : [true]) {
  const how = withIndex ? 'with its index' : 'from the APKs alone';
  // The Windows build is from an index of builds above it, with
  // its soundtrack as a shared file, as in the bucket's top folder.
  const top = WINDOWS && withIndex ? {
    path: 'windows/',
    index: S.zbAddressIndexWrite(servedPaths.filter(p => S.ZB_SOUNDTRACK_FILE.test(p)).map(p => ['windows/' + p, fs.statSync(path.join(SERVED, p)).size]), [], [['Another build', 'other/'], ['Windows', 'windows/']]),
  } : null;
  const remote = await rangeServer(SERVED, servedPaths, withIndex ? indexBytes : null, top);
  const level0 = parsed.get('level0'), mono = level0 && level0.objects.find(o => o.classId === 114);
  const r = await loadPage(srv.base + 'index.html', 'typeof remakeOpenAddress === "function" && document.readyState === "complete"', 240000, {
    then: async ({ evaluate }) => {
      const out = [];
      const wait = async (test, ms = 60000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await evaluate(test)) return true; await new Promise(res => setTimeout(res, 200)); } return false; };
      const took = await evaluate(`(async () => {
        ${top ? `localStorage.setItem(REMAKE_BUILD_KEY, 'windows/');` : ''}
        await remakeOpenAddress(${JSON.stringify(remote.base)});
        return [REMAKE_FILES.size, !!REMAKE_IL2CPP.binary, !!REMAKE_IL2CPP.fmod, !!REMAKE_IL2CPP.metadata, localStorage.getItem(REMAKE_ADDRESS_KEY), REMAKE_SOUNDTRACK.length, REMAKE_BUILDS.open];
      })()`);
      out.push({ took, opened: { ...remote.sent } });
      if (mono) {
        await evaluate(`location.hash = ${JSON.stringify('#remake/level0/' + mono.pathId)}`);
        if (!await wait(`!!document.querySelector('#view pre.fields')`, 120000)) out.push('the MonoBehaviour of level0 did not show');
        else if (await evaluate(`/could not be read|not open|Only its header/.test(document.getElementById('view').textContent)`)) out.push('the MonoBehaviour of level0 did not show its fields');
      }
      if (sceneShown != null) {
        await evaluate(`location.hash = ${JSON.stringify('#scenario/places/' + sceneShown)}`);
        if (!await wait(`(() => { const c = document.querySelector('#view canvas.scene'); if (!c) return false; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] !== 0x33 || d[i + 1] !== 0x33 || d[i + 2] !== 0x44) n++; return n > 1000; })()`, 120000)) out.push(`scene ${sceneShown} is not drawn`);
      }
      out.push({ after: { ...remote.sent } });
      // The tunes named from the soundtrack, with the oracle's names.
      if (tunesExpected) {
        await evaluate(`localStorage.removeItem('snoidgrimoire-remake-tunes'); location.hash = '#components/music'`);
        const done = await wait(`document.querySelectorAll('#view td.track').length > 0 && [...document.querySelectorAll('#view td.track')].every(td => td.textContent)`, 240000);
        const rows = await evaluate(`[...document.querySelectorAll('#view tr[data-tune]')].map(tr => [tr.dataset.tune, tr.querySelector('td.track').textContent])`);
        if (!done) out.push(`the tunes were not named, ${await evaluate(`(document.querySelector('#view p.note') || {}).textContent`)}`);
        else for (const [tune, text] of rows) {
          const want = tunesExpected[tune], title = want && S.zbTrackTitle(want[0]);
          if (want ? !text.startsWith(title + ', from ') : text !== 'not in the soundtrack') out.push(`tune ${tune} named "${text}", against ${JSON.stringify(want)}`);
        }
        out.push({ tunes: rows.length });
      }
      return out;
    },
  });
  for (const e of pageErrors(r.console)) if (withIndex || !/snoidgrimoire-index\.bin|404/.test(e.text)) fail(`page at an address ${how}, ${e.text}`);
  if (!r.met) fail(`the page is not loaded (at an address, ${how})`);
  for (const m of r.more || []) {
    if (m && m.took) {
      const [n, binary, fmod, metadata, saved, soundtrack, build] = m.took;
      if (top && (build !== top.path || soundtrack !== servedPaths.filter(p => S.ZB_SOUNDTRACK_FILE.test(p)).length)) fail(`page at an address ${how}, build ${build} with ${soundtrack} soundtrack files`);
      if (!n || !binary || !fmod || !metadata) fail(`page at an address ${how}, ${n} files, binary ${binary}, FMOD ${fmod}, metadata ${metadata}`);
      else if (saved !== remote.base) fail(`page at an address ${how}, the address saved is ${saved}`);
      else console.log(`the build at an address ${how} is open in the page, ${n} Unity files with the metadata and the code, in ${m.opened.requests} requests and ${(m.opened.bytes / 1e6).toFixed(1)} MB`);
    } else if (m && m.tunes) console.log(`  the page named the ${m.tunes} tunes from the soundtrack at the address as the oracle does`);
    else if (m && m.after) console.log(`  with level0's MonoBehaviour and scene ${sceneShown} shown, ${m.after.requests} requests and ${(m.after.bytes / 1e6).toFixed(1)} MB in all`);
    else fail(`page at an address ${how}, ${m}`);
  }
  remote.close();
}
srv.close();
files.close();
console.log(`the files are open in the page, with ${views.length} objects shown, at a desktop's and a phone's width`);
if (problems.length) { console.log('FAIL\n' + problems.join('\n')); process.exit(1); }
console.log('OK');
