// The comparison of the 2015 remake's builds (js/zb-remake-diff.js),
// against UnityPy (remake_builds_oracle.py), and in the page in headless
// Chrome.
//
//   node utilities/builds_check.mjs
//
// The builds are those on this Mac that remake_check.mjs reads: the
// iPhone app's Data folder (in /Applications, or the copy on ADDL6TB),
// Steam's Mac build's, the Android build's files joined by the workbench's
// tools/remake/android.sh (zoombini-reference/remake-android/Data) and
// Steam's Windows build's (zoombini-reference/remake-windows). With fewer
// than two, or without UnityPy (ZB_REMAKE_PY, by default the venv in
// zoombini-reference/remake), the result is SKIP.
//
// For each build the catalog (the scenes and every Resources path with its
// file and object) and each object's size in bytes are UnityPy's, entry for
// entry. The comparison's counts are those of the same rule over UnityPy's
// lists. Then a server for range requests serves the builds under an index
// of builds, as the maintainer's bucket does, and the page's comparison
// (#remake/@builds) has the same counts, and one row read in each build.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { ROOT, site } from './load.mjs';
import { findChrome, serve, loadPage, pageErrors } from './browser.mjs';

let fails = 0;
const fail = m => { if (fails++ < 30) console.log('FAIL ' + m); };
const REFROOT = path.join(ROOT, '..', 'zoombini-reference');
const CANDIDATES = [
  ['iPhone', '/Applications/Zoombinis.app/Wrapper/Zoombinis.app/Data'],
  ['iPhone', '/Volumes/ADDL6TB/e-z-g-offload/Zoombinis.app/Wrapper/Zoombinis.app/Data'],
  ['Steam Mac', path.join(os.homedir(), 'Library', 'Application Support', 'Steam', 'steamapps', 'common', 'Zoombinis', 'Zoombinis.app', 'Contents', 'Resources', 'Data')],
  ['Android', path.join(REFROOT, 'remake-android', 'Data')],
  ['Steam Windows', path.join(REFROOT, 'remake-windows', 'Zoombinis', 'Zoombinis_Data')],
];
const BUILDS = [];
for (const [name, dir] of CANDIDATES) if (fs.existsSync(dir) && !BUILDS.some(b => b.name === name)) BUILDS.push({ name, dir });
const PY = process.env.ZB_REMAKE_PY || path.join(REFROOT, 'remake', '.venv', 'bin', 'python');
if (BUILDS.length < 2 || !fs.existsSync(PY)) {
  console.log(`SKIP: needs two of the remake's builds (${BUILDS.length} found) and UnityPy (${PY})`);
  process.exit(0);
}
const S = site();

// A build's Unity files, each { name, sf, path }, and its catalog.
async function readBuild(b) {
  const entries = new Map();
  for (const name of fs.readdirSync(b.dir)) {
    if (/^\./.test(name) || /\.(resS|resource)$/i.test(name)) continue;
    const p = path.join(b.dir, name);
    if (!fs.statSync(p).isFile()) continue;
    const fd = fs.openSync(p, 'r');
    const head = Buffer.alloc(48);
    fs.readSync(fd, head, 0, 48, 0);
    const n = S.zbUnityHeaderSize(new Uint8Array(head));
    if (n && n < fs.fstatSync(fd).size) {
      const bytes = Buffer.alloc(n);
      fs.readSync(fd, bytes, 0, n, 0);
      try { entries.set(name, { name, sf: S.zbUnityParse(new Uint8Array(bytes)), path: p }); } catch (e) { /* no SerializedFile */ }
    }
    fs.closeSync(fd);
  }
  const readObject = async (entry, obj) => {
    const fd = fs.openSync(entry.path, 'r'), bytes = Buffer.alloc(obj.size);
    fs.readSync(fd, bytes, 0, obj.size, entry.sf.dataOffset + obj.start);
    fs.closeSync(fd);
    return S.zbUnityRead(entry.sf, obj, new Uint8Array(bytes));
  };
  return { name: b.name, entries, readObject, catalog: await S.zbRemakeCatalogOf(entries, readObject) };
}

const built = [], oracles = [];
for (const b of BUILDS) {
  const t = Date.now();
  const mine = await readBuild(b);
  const r = spawnSync(PY, [path.join(ROOT, 'utilities', 'remake_builds_oracle.py'), b.dir], { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) { fail(`${b.name}: UnityPy stopped (${String(r.stderr).trim().split('\n').pop()})`); continue; }
  const o = JSON.parse(r.stdout);
  built.push(mine); oracles.push(o);
  const c = mine.catalog;
  if (JSON.stringify(c.scenes) !== JSON.stringify(o.scenes)) fail(`${b.name}: the scenes are not UnityPy's`);
  if (c.container.length !== o.container.length) fail(`${b.name}: ${c.container.length} container entries, and UnityPy's are ${o.container.length}`);
  let wrong = 0;
  c.container.forEach(([p, file, pathId], i) => {
    const e = mine.entries.get(file), obj = e && e.sf.objects.find(x => x.pathId === pathId);
    const row = [p, file, pathId, obj ? obj.classId : -1, obj ? obj.size : null];
    if (JSON.stringify(row) !== JSON.stringify(o.container[i]) && wrong++ < 3) fail(`${b.name}: container entry ${i} is ${JSON.stringify(row)}, and UnityPy's is ${JSON.stringify(o.container[i])}`);
  });
  for (const [lv, [count, size]] of Object.entries(o.levels)) {
    const e = mine.entries.get(lv), objs = e ? e.sf.objects : [];
    if (objs.length !== count || objs.reduce((t, x) => t + x.size, 0) !== size) fail(`${b.name}: ${lv} is ${objs.length} objects, and UnityPy's are ${count}`);
  }
  console.log(`${b.name}: ${c.scenes.length} scenes, ${c.container.length} Resources entries, ${mine.entries.size} Unity files, ${Date.now() - t} ms`);
}

// The comparison, and the same rule over UnityPy's lists.
const diff = S.zbRemakeBuildsDiff(built);
const expected = (() => {
  const rows = new Map();
  oracles.forEach((o, i) => {
    const seen = new Map();
    for (const [p, , , cls, size] of o.container) {
      const k0 = p + '\t' + cls, n = seen.get(k0) || 0;
      seen.set(k0, n + 1);
      const k = k0 + '\t' + n;
      if (!rows.has(k)) rows.set(k, oracles.map(() => undefined));
      rows.get(k)[i] = size;
    }
  });
  const counts = { same: 0, differs: 0, absent: 0 };
  for (const sizes of rows.values()) counts[sizes.includes(undefined) ? 'absent' : new Set(sizes).size > 1 ? 'differs' : 'same']++;
  return counts;
})();
if (JSON.stringify(diff.counts) !== JSON.stringify(expected)) fail(`the counts are ${JSON.stringify(diff.counts)}, and over UnityPy's lists ${JSON.stringify(expected)}`);
const sceneStatus = { same: 0, differs: 0, absent: 0 };
for (const s of diff.scenes) sceneStatus[s.status]++;
console.log(`${diff.names.join(', ')}: ${diff.assets.length} assets, ${diff.counts.same} the same size, ${diff.counts.differs} of differing sizes, ${diff.counts.absent} absent from a build. ${diff.scenes.length} scenes, ${sceneStatus.same} the same size, ${sceneStatus.differs} differing, ${sceneStatus.absent} absent`);

// The fields of every object under ZB_REMAKE_FIELDS_MAX bytes, as the page's "Compare the fields" reads them.
const keys = built.map(() => new Map());
for (const a of diff.assets) {
  if (a.status === 'absent' || a.cells.some(c => c.size == null || c.size > S.ZB_REMAKE_FIELDS_MAX)) continue;
  for (const [i, c] of a.cells.entries()) {
    const e = built[i].entries.get(c.file), obj = e.sf.objects.find(o => o.pathId === c.pathId);
    keys[i].set(c.file + '/' + c.pathId, S.zbRemakeFieldsKey(await built[i].readObject(e, obj)));
  }
}
const byFields = S.zbRemakeBuildsDiff(built, keys);
const tally = {};
for (const a of byFields.assets) { const k = `${S.zbUnityClassName(a.cls)} ${a.status} by ${a.by}`; tally[k] = (tally[k] || 0) + 1; }
console.log(`by fields: ${byFields.counts.same} the same, ${byFields.counts.differs} differing, ${byFields.counts.absent} absent. ${Object.entries(tally).sort().map(([k, n]) => `${k} ${n}`).join(', ')}`);
// A sound alike in every field is the same in the comparison, whatever its stream file's name.
if (!byFields.assets.some(a => a.cls === 83 && a.by === 'fields' && a.status === 'same')) fail('no sound is the same by its fields');

// The page: the builds under an index of builds, and #remake/@builds.
const chrome = findChrome();
if (!chrome) { console.log('SKIP the page: no Chrome'); }
else {
  const folders = BUILDS.map((b, i) => ({ ...b, path: `b${i}/` }));
  const indexes = new Map();
  for (const f of folders) {
    const names = fs.readdirSync(f.dir).filter(n => !/^\./.test(n) && fs.statSync(path.join(f.dir, n)).isFile());
    const heads = [];
    for (const n of names) {
      if (/\.(resS|resource)$/i.test(n)) continue;
      const p = path.join(f.dir, n), fd = fs.openSync(p, 'r'), head = Buffer.alloc(48);
      fs.readSync(fd, head, 0, 48, 0);
      const k = S.zbUnityHeaderSize(new Uint8Array(head)), size = fs.fstatSync(fd).size;
      if (k && k < size) { const bytes = Buffer.alloc(k); fs.readSync(fd, bytes, 0, k, 0); heads.push([n, size, new Uint8Array(bytes)]); }
      fs.closeSync(fd);
    }
    indexes.set(f.path, S.zbAddressIndexWrite(names.map(n => [n, fs.statSync(path.join(f.dir, n)).size]), heads));
  }
  const top = S.zbAddressIndexWrite([], [], folders.map(f => [f.name, f.path]));
  const sent = { requests: 0, bytes: 0 };
  const server = http.createServer((req, res) => {
    const name = decodeURIComponent(req.url.slice(1).split('?')[0]);
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Range', 'Access-Control-Expose-Headers': 'Content-Length, Content-Range', 'Accept-Ranges': 'bytes' };
    if (req.method === 'OPTIONS') { res.writeHead(204, headers); res.end(); return; }
    const f = folders.find(x => name.startsWith(x.path)), rest = f ? name.slice(f.path.length) : name;
    const served = name === S.ZB_ADDRESS_INDEX ? top : f && rest === S.ZB_ADDRESS_INDEX ? indexes.get(f.path) : null;
    const file = !served && f && rest && !rest.includes('/') ? path.join(f.dir, rest) : null;
    if (!served && !(file && fs.existsSync(file))) { res.writeHead(404, headers); res.end(); return; }
    const size = served ? served.length : fs.statSync(file).size;
    const m = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range || '');
    sent.requests++;
    const a = m ? +m[1] : 0, z = m ? Math.min(+m[2], size - 1) : size - 1;
    sent.bytes += z - a + 1;
    res.writeHead(m ? 206 : 200, { ...headers, 'Content-Length': z - a + 1, ...(m ? { 'Content-Range': `bytes ${a}-${z}/${size}` } : {}) });
    if (served) res.end(Buffer.from(served.subarray(a, z + 1)));
    else fs.createReadStream(file, { start: a, end: z }).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const srv = await serve();
  // With the CD image there too, Both's marks are counted at the end.
  const disc = fs.existsSync(path.join(ROOT, 'reference', 'disc', 'ZOOMBINI.ISO'));
  const r = await loadPage(srv.base + (disc ? 'index.html?src=reference/disc/ZOOMBINI.ISO' : 'index.html'), disc ? "location.hash === '#journey' && typeof remakeOpenAddress === 'function'" : "document.readyState === 'complete' && typeof remakeOpenAddress === 'function'", 120000, {
    chrome,
    then: async p => {
      await p.evaluate(`remakeOpenAddress(${JSON.stringify(base)}, true)`);
      await p.evaluate(`location.hash = '#remake/@builds'`);
      const t = Date.now();
      let state = null;
      while (Date.now() - t < 240000) {
        state = await p.evaluate(`(() => { const t = document.querySelector('#view table.builds'); return t ? { rows: t.querySelectorAll('tbody tr').length, counts: JSON.parse(t.dataset.counts || '{}'), heads: [...t.querySelectorAll('thead th')].map(th => th.textContent) } : null; })()`);
        if (state) break;
        await new Promise(res => setTimeout(res, 500));
      }
      if (!state) return { state: null, text: await p.evaluate(`document.getElementById('view').innerText.slice(0, 300)`) };
      state.secs = (Date.now() - t) / 1000;
      state.sent = { ...sent };
      // "Compare the fields", pressed.
      await p.evaluate(`document.getElementById('buildsFields').click()`);
      const t3 = Date.now();
      while (Date.now() - t3 < 300000) {
        state.fields = await p.evaluate(`(() => { const t = document.querySelector('#view table.builds[data-by=fields]'); return t ? JSON.parse(t.dataset.counts) : null; })()`);
        if (state.fields) break;
        await new Promise(res => setTimeout(res, 500));
      }
      state.fieldsSecs = (Date.now() - t3) / 1000;
      state.fieldsSent = { requests: sent.requests - state.sent.requests, bytes: sent.bytes - state.sent.bytes };
      // One row that differs, read in each build.
      await p.evaluate(`(() => { const b = document.querySelector('#view table.builds tr.differs [data-read]'); if (b) b.click(); })()`);
      const t2 = Date.now();
      let read = null;
      while (Date.now() - t2 < 60000) {
        read = await p.evaluate(`(() => { const r = document.querySelector('#view table.builds tr.read'); return r ? r.textContent : null; })()`);
        if (read && !/Reading/.test(read)) break;
        await new Promise(res => setTimeout(res, 300));
      }
      state.read = read;
      if (disc) {
        // Both: a row for each level, with one mark where the rule or the chances are not the same in the other game.
        await p.evaluate(`localStorage.setItem('snoidgrimoire-compare', '1')`);
        const pane = async (hash, expr) => {
          await p.evaluate(`location.hash = ${JSON.stringify(hash)}`);
          const t4 = Date.now();
          while (Date.now() - t4 < 60000) {
            const v = await p.evaluate(`(() => { const c = document.querySelector('.compare'); return c && c.querySelector('h1') ? (${expr}) : null; })()`);
            if (v) return v;
            await new Promise(res => setTimeout(res, 300));
          }
          return null;
        };
        state.levelMarks = await pane('#scenario/puzzles', `(() => { const folds = [...c.querySelectorAll('details[data-puzzle]')]; if (folds.length < ZB_PUZZLES.size) return null; for (const d of folds) d.open = true; if (folds.some(d => d.children.length < 2)) return null; return { puzzles: folds.length, levels: [...c.querySelectorAll('.pair-title')].length, sides: [...c.querySelectorAll('.pair-title + .pair > section')].filter(s => s.textContent.length > 20).length, marks: c.querySelectorAll('.pair-title .differs-mark').length }; })()`);
        state.placeMarks = await pane('#scenario/places', `(() => { const rows = [...c.querySelectorAll('.pair:not(.heads)')]; return rows.length < ZB_PLACES.length + 1 ? null : [1, 0].map(k => rows.filter(r => r.children[k].querySelector('.differs-mark')).map(r => r.children[1 - k].querySelector('a').textContent)); })()`);
        state.side = await pane('#components/sounds', `[...document.querySelectorAll('#side .arc')].map(a => a.textContent)`);
      }
      return { state };
    },
  });
  srv.close(); server.close();
  for (const e of pageErrors(r.console)) fail(`page: ${e.text} ${e.where || ''}`);
  const st = r.more && r.more.state;
  if (!st) fail(`page: no table of the builds (${r.more ? r.more.text : 'no page'})`);
  else {
    console.log(`page: ${st.rows} rows over ${st.heads.length - 3} builds in ${st.secs.toFixed(1)} s, after ${st.sent.requests} requests and ${(st.sent.bytes / 1e6).toFixed(1)} MB in all. Read: ${String(st.read).slice(0, 160)}`);
    if (JSON.stringify(st.counts) !== JSON.stringify(diff.counts)) fail(`page: the counts are ${JSON.stringify(st.counts)}, not ${JSON.stringify(diff.counts)}`);
    console.log(`page: by fields after ${st.fieldsSecs.toFixed(1)} s, ${st.fieldsSent.requests} requests and ${(st.fieldsSent.bytes / 1e6).toFixed(1)} MB, ${JSON.stringify(st.fields)}`);
    if (JSON.stringify(st.fields) !== JSON.stringify(byFields.counts)) fail(`page: by fields the counts are ${JSON.stringify(st.fields)}, not ${JSON.stringify(byFields.counts)}`);
    if (!st.read || /Reading|unread/.test(st.read)) fail(`page: the row read is ${st.read}`);
    if (disc) {
      const levels = Object.values(S.ZB_REMAKE_PUZZLES).reduce((n, P) => n + P.same.filter(([a, b]) => a !== true || b !== true).length, 0);
      console.log(`Both, levels marked ${JSON.stringify(st.levelMarks)} of ${levels} expected. Places and scenes marked ${JSON.stringify(st.placeMarks)}. Components ${JSON.stringify(st.side)}`);
      const rows = 4 * Object.keys(S.ZB_REMAKE_PUZZLES).length;
      if (!st.levelMarks || st.levelMarks.marks !== levels || st.levelMarks.levels < rows || st.levelMarks.sides < 2 * rows) fail(`Both: the levels are ${JSON.stringify(st.levelMarks)}, not ${rows} rows with both games and ${levels} marks`);
      if (!st.placeMarks || st.placeMarks[0].length || st.placeMarks[1].includes('Creator') || !st.placeMarks[1].length) fail(`Both: the places marked are ${JSON.stringify(st.placeMarks)}`);
      if (!st.side || !st.side.some(t => /·/.test(t))) fail(`Both: no count in the side list is of both games (${JSON.stringify(st.side)})`);
    }
  }
}

if (fails) process.exit(1);
console.log('ok');
