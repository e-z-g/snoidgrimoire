/* page-open.js -- taking the game's archives in.
   =========================================================================
   The picker, the folder picker, dropping files on the page, `?src=` for a
   page served over HTTP (comma-separated, archives or a CD image), and
   archive.org's copy, from which the page fetches every archive in turn,
   starting with the one for the open view. The Zomb's Lair bundle, picked,
   dropped, or fetched whole from archive.org (`?src=bundle`), is the 1996
   CD image and the installed ZOOMBINI.EXE (zb-7z.js).

   Every open archive, from files or from archive.org, is in this
   browser's IndexedDB as it was read, as in Cythera's grimoire. Edits stay out of the store, in the page, until the
   visitor saves them from Changes. A visit with no ?src opens the stored
   set immediately, offline too. A new set replaces it. The visitor
   clears it with the Forget link at the top of Data's list. Where
   IndexedDB is blocked (some file:// pages, a private window), nothing is
   kept, and all else is the same.

   ARCHIVES is a map with an entry for every archive in the page, by upper-case name:
   { name, size, bytes, arc, error, remote }. `arc` is openMohawk's result,
   made the first time the archive is used.

   The page's script: DOM here. LOAD ORDER: after js/zb-*.js, before
   js/page-browse.js, whose browseStart it calls. */

const ARCHIVES = new Map();
let SOURCE = '';

/* archive.org's copy: the Learning Company's release, whose CD image the
   Internet Archive serves a file at a time through /cors/, with a CORS
   header that lets any page read it. The file names on that disc are lower case.
   That release has no tunes as MIDI. Its MUSIC has one recording, of Zoombini
   Isle's tune. So MIDIMPC comes from the 1996 Windows disc's item, whose copy
   has the same bytes as the 1.1 disc's (compared on 4 November 2026). MIDIMAC
   is not in any item as a file by itself. */
const REMOTE = {
  label: "archive.org's copy of the 2001 release",
  item: 'https://archive.org/details/Zoombini_201806',
  url: name => name === 'MIDIMPC'
    ? 'https://archive.org/cors/logical-journey-of-the-zoombinis/Logical%20Journey%20of%20the%20Zoombinis.iso/DATA%2FMIDIMPC.MHK'
    : 'https://archive.org/cors/Zoombini_201806/Zoombini.iso/DATA%2F' + name.toLowerCase() + '.mhk',
  names: ['BASECAMP', 'BCTWO', 'BRIDGE', 'CAVES', 'FERRY', 'FLEENS', 'HELP', 'HOTEL', 'LILLY', 'MAZE2', 'MIDIMPC', 'MUSIC',
    'NET', 'NETDEMO', 'PICKER', 'PIZZA', 'RODMAP', 'SLIDES', 'SMOKE', 'TOWN', 'TUNNELS', 'XFER', 'ZOOMBINI'],
};

/* ---- remembered between visits ------------------------------------------- */

const MEMORY_DB = 'snoidgrimoire', MEMORY_STORE = 'archives', MEMORY_SOURCE = '#source';
let STORED_IN_BROWSER = false;
function memoryTx(mode, fn) {
  return new Promise((resolve, reject) => {
    let req;
    try { req = indexedDB.open(MEMORY_DB, 1); } catch (e) { reject(e); return; }
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(MEMORY_STORE)) req.result.createObjectStore(MEMORY_STORE); };
    req.onerror = () => reject(req.error || new Error('IndexedDB unavailable'));
    req.onblocked = () => reject(new Error('IndexedDB blocked'));
    req.onsuccess = () => {
      const db = req.result, tx = db.transaction(MEMORY_STORE, mode), r = fn(tx.objectStore(MEMORY_STORE));
      tx.oncomplete = () => { db.close(); resolve(r && r.result); };
      tx.onerror = tx.onabort = () => { db.close(); reject(tx.error || new Error('IndexedDB transaction failed')); };
    };
  });
}
/* A new set: what was remembered goes, and where it came from is kept. */
function memoryBegin(label, remote) {
  STORED_IN_BROWSER = false;
  return memoryTx('readwrite', s => { s.clear(); s.put({ label, remote, savedAt: Date.now() }, MEMORY_SOURCE); }).catch(() => {});
}
/* One archive as it was read: the archive's bytes alone, not the CD image they sit in. */
function memoryPut(entry) {
  const bytes = entry.bytes.slice();
  return memoryTx('readwrite', s => s.put({ name: entry.name, bytes }, entry.name))
    .then(() => { STORED_IN_BROWSER = true; })
    .catch(e => setStatus(`Not remembered in this browser (${e.message})`, true));
}
async function memoryRead() {
  const all = await memoryTx('readonly', s => s.getAll());
  const source = all.find(r => r.label), archives = all.filter(r => r.bytes);
  return source && archives.length ? { source, archives } : null;
}
function memoryClear() {
  STORED_IN_BROWSER = false;
  return memoryTx('readwrite', s => s.clear()).catch(() => {});
}
/* Run after the first store: a request that the browser keep the store
   when space runs short, which a browser may turn down. */
function memoryKeep() { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); }

/* What was remembered, opened as it was taken in. */
async function openStoredArchives() {
  let saved;
  try { saved = await memoryRead(); } catch (e) { return false; }
  if (!saved) return false;
  ARCHIVES.clear();
  if (saved.source.remote) for (const n of REMOTE.names) ARCHIVES.set(n, { name: n, size: null, bytes: null, arc: null, error: null, remote: true });
  for (const r of saved.archives) {
    const bytes = new Uint8Array(r.bytes);
    ARCHIVES.set(r.name, { name: r.name, size: bytes.length, bytes, arc: null, error: null, remote: !!saved.source.remote });
  }
  STORED_IN_BROWSER = true;
  SOURCE = saved.source.label;
  setStatus(`Opened the archives in this browser's storage (${fmtBytes(saved.archives.reduce((n, r) => n + r.bytes.byteLength, 0))}).`);
  browseStart();
  if (saved.source.remote) fetchTheRest();
  return true;
}

function setStatus(text, bad) {
  const el = document.getElementById('status');
  el.textContent = text || '';
  el.title = text || '';
  el.classList.toggle('bad', !!bad);
}

function nextPaint() {
  return new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
}

function baseName(path) {
  return path.split(/[\\/]/).pop().replace(/\.mhk$/i, '').toUpperCase();
}

/* Take in [{ name, bytes }]: archives as they are, a CD image's DATA
   archives. The files not used are on the status line. */
async function takeFiles(picked, source) {
  const refused = [];
  let took = 0;
  for (const { name, bytes } of picked) {
    setStatus('Reading ' + name);
    await nextPaint();
    if (looksLikeMohawk(bytes)) {
      ARCHIVES.set(baseName(name), { name: baseName(name), size: bytes.length, bytes, arc: null, error: null, remote: false });
      took++;
    } else if (looksLikeIso(bytes)) {
      let files;
      try { files = isoFiles(bytes); } catch (e) { refused.push(name + ': ' + e.message); continue; }
      const mhk = files.filter(f => /^DATA\/[^/]+\.MHK$/i.test(f.path));
      if (!mhk.length) { refused.push(name + ' has no DATA/*.MHK'); continue; }
      // the intro movies beside them, for Components' Movies (page-movie.js)
      for (const f of files.filter(f => /^DATA\/[^/]+\.MOV$/i.test(f.path))) ZB_MOVIES.set(f.path.slice(5).toUpperCase(), bytes.subarray(f.offset, f.offset + f.size));
      for (const f of mhk) {
        const b = bytes.subarray(f.offset, f.offset + f.size);
        ARCHIVES.set(baseName(f.path), { name: baseName(f.path), size: f.size, bytes: b, arc: null, error: null, remote: false });
        took++;
      }
    } else if (!/^\./.test(name)) {
      refused.push(name);
    }
  }
  if (!took) {
    setStatus(refused.length ? 'Not a Mohawk archive or a CD image (' + refused.join(', ') + ')' : 'Nothing to read', true);
    return;
  }
  SOURCE = source;
  setStatus(refused.length ? `Read ${took} archives. Not used: ${refused.slice(0, 4).join(', ')}${refused.length > 4 ? '…' : ''}` : '');
  browseStart();
  memoryBegin(source, false).then(async () => {
    for (const e of ARCHIVES.values()) await memoryPut(e);
    memoryKeep();
  });
}

async function readPicked(files) {
  const out = [];
  for (const f of files) {
    if (!/\.(mhk|iso)$/i.test(f.name)) continue;
    out.push({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
  }
  return out;
}

/* The Zomb's Lair bundle (zb-7z.js): a picked or dropped .exe or .7z of
   more than 8 MB with a 7-Zip archive in it. The CD image in Game/Disc goes
   to takeFiles, and the installed ZOOMBINI.EXE to Mods (page-edit.js) and
   its ZOOMBINI.WHO to Saves. A File is read a slice at a time. */
const ZB_BUNDLE_URL = 'https://archive.org/cors/LogicalJourneyOfTheZoombinis-ZombsLair/Logical%20Journey%20of%20the%20Zoombinis.exe';
const ZB_BUNDLE_LABEL = "archive.org's Zomb's Lair bundle";
function bundleOfFiles(files) {
  return [...files].find(f => /\.(exe|7z)$/i.test(f.name) && f.size > 8 << 20) || null;
}
function bundleFileSource(file) {
  return { size: file.size, readAt: async (at, n) => new Uint8Array(await file.slice(at, at + n).arrayBuffer()) };
}
function bundleBytesSource(bytes) {
  return { size: bytes.length, readAt: async (at, n) => bytes.subarray(at, at + n) };
}
const bundleMB = n => (n / 1e6).toFixed(0) + ' MB';
async function bundleOpen(src, label) {
  setStatus('Reading the bundle’s list of files');
  await nextPaint();
  let out;
  try {
    const header = await zb7zOpen(src);
    const disc = f => /^Game\/Disc\/[^/]+\.iso$/i.test(f.path);
    const game = f => /^Game\/HDD\/ZOOMBINI\/(ZOOMBINI\.EXE|ZOOMBINI\.WHO)$/i.test(f.path);
    if (!header.files.some(disc)) throw new Error('no CD image in Game/Disc');
    out = await zb7zExtract(src, header, f => disc(f) || game(f),
      (done, total) => setStatus(`Unpacked ${bundleMB(done)} of the bundle’s ${bundleMB(total)}`));
  } catch (e) {
    setStatus(`Not the Zomb's Lair bundle (${e.message})`, true);
    return false;
  }
  const iso = [...out.keys()].find(p => /\.iso$/i.test(p));
  await takeFiles([{ name: iso.split('/').pop(), bytes: out.get(iso) }], label);
  for (const [p, bytes] of out) {
    if (/ZOOMBINI\.EXE$/i.test(p)) bundleProgram(bytes);
    else if (/ZOOMBINI\.WHO$/i.test(p)) {
      try { ROSTER = zbSaveRoster(bytes); } catch (e) { ROSTER = null; }
    }
  }
  return true;
}
// The installed program, in Mods, as if the visitor had picked it there.
function bundleProgram(bytes) {
  MOD_EXE = { name: 'ZOOMBINI.EXE', bytes };
  EXE_FLEEN = null; MOD_LEVEL4.clear(); MOD_PRACTICE_SEED = null;
  exeRebuild();
}
async function bundleTryFiles(files) {
  const file = bundleOfFiles(files);
  if (!file) return false;
  return bundleOpen(bundleFileSource(file), file.name);
}
// archive.org's copy, fetched whole (its /cors/ address ignores a range).
async function bundleOpenRemote() {
  setStatus('Fetching the bundle from archive.org');
  let bytes;
  try {
    const res = await fetch(ZB_BUNDLE_URL);
    if (!res.ok) throw new Error('archive.org answered ' + res.status);
    const total = +res.headers.get('content-length') || 245577757;
    bytes = new Uint8Array(total);
    const reader = res.body.getReader();
    let at = 0, shown = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (at + value.length > bytes.length) { const b = new Uint8Array(at + value.length); b.set(bytes); bytes = b; }
      bytes.set(value, at); at += value.length;
      if (at - shown > 1 << 20) { shown = at; setStatus(`Fetched ${bundleMB(at)} of the bundle’s ${bundleMB(total)} from archive.org`); }
    }
    bytes = bytes.subarray(0, at);
  } catch (e) {
    setStatus(`Could not fetch the bundle (${e.message})`, true);
    return false;
  }
  return bundleOpen(bundleBytesSource(bytes), ZB_BUNDLE_LABEL);
}

function useRemote() {
  ARCHIVES.clear();
  for (const n of REMOTE.names) ARCHIVES.set(n, { name: n, size: null, bytes: null, arc: null, error: null, remote: true });
  SOURCE = REMOTE.label;
  browseStart(location.hash ? null : 'journey');
  memoryBegin(REMOTE.label, true).then(() => { memoryKeep(); fetchTheRest(); });
}
/* Every archive archive.org has not sent yet, one after another, behind
   whatever is for the open view (ensureBytes shares a fetch already under way).
   The view showing is drawn again once the last is in. */
let FETCHING_REST = null;
function fetchTheRest() {
  if (FETCHING_REST) return FETCHING_REST;
  const left = () => sortedArchives().filter(e => !e.bytes && e.remote && !e.error);
  const total = left().length;
  if (!total) return Promise.resolve();
  FETCHING_REST = (async () => {
    for (let e; (e = left()[0]);) {
      await ensureBytes(e);
      if (e.error) break;
    }
    FETCHING_REST = null;
    if (!left().length) { setStatus(`Every archive is loaded and remembered in this browser.`); if (ARCHIVES.size && $('start').hidden) route(); }
  })();
  return FETCHING_REST;
}

/* An archive's bytes, fetched from archive.org the first time. */
const FETCHING = new Map();
function ensureBytes(entry) {
  if (entry.bytes || !entry.remote) return Promise.resolve(entry);
  if (FETCHING.has(entry.name)) return FETCHING.get(entry.name);
  const p = (async () => {
    const url = REMOTE.url(entry.name);
    setStatus(`Fetching ${entry.name.toLowerCase()}.mhk from archive.org…`);
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`archive.org returned ${res.status}`);
      const total = +res.headers.get('Content-Length') || 0;
      const reader = res.body.getReader();
      const parts = [];
      let received = 0, last = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        received += value.length;
        if (Date.now() - last > 250) {
          last = Date.now();
          setStatus(`Fetching ${entry.name.toLowerCase()}.mhk from archive.org (${fmtBytes(received)}${total ? ' of ' + fmtBytes(total) : ''})`);
        }
      }
      const bytes = new Uint8Array(received);
      let o = 0;
      for (const part of parts) { bytes.set(part, o); o += part.length; }
      if (!looksLikeMohawk(bytes)) throw new Error('the file fetched is not a Mohawk archive');
      entry.bytes = bytes;
      entry.size = bytes.length;
      const left = sortedArchives().filter(e => !e.bytes && e.remote).length;
      setStatus(left ? `${left} more archive${left === 1 ? ' is' : 's are'} still to come from archive.org.` : '');
      memoryPut(entry);
    } catch (e) {
      entry.error = `Could not fetch it from archive.org (${e.message}).`;
      setStatus(entry.error, true);
    } finally {
      FETCHING.delete(entry.name);
    }
    return entry;
  })();
  FETCHING.set(entry.name, p);
  return p;
}

/* The archive, open, or null, with the reason in entry.error. */
function openedArchive(entry) {
  if (entry.arc || entry.error || !entry.bytes) return entry.arc;
  try { entry.arc = openMohawk(entry.bytes); } catch (e) { entry.error = e.message; }
  return entry.arc;
}

function wireOpening() {
  const drop = document.getElementById('drop');
  document.getElementById('pickFiles').addEventListener('change', async e => {
    // Mountain Rescue's image goes to page-mountain.js, which reads a piece at a time.
    if (await mountainTryFiles([...e.target.files])) { e.target.value = ''; return; }
    // So does Island Odyssey's, to page-odyssey.js.
    if (await odysseyTryFiles([...e.target.files])) { e.target.value = ''; return; }
    // And the Zomb's Lair bundle, read a slice at a time.
    if (bundleOfFiles(e.target.files)) { const files = [...e.target.files]; e.target.value = ''; await bundleTryFiles(files); return; }
    const picked = await readPicked(e.target.files);
    e.target.value = '';
    await takeFiles(picked, picked.length === 1 ? picked[0].name : `${picked.length} files`);
  });
  document.getElementById('pickFolder').addEventListener('change', async e => {
    if (await mountainTryFiles([...e.target.files])) { e.target.value = ''; return; }
    if (await odysseyTryFiles([...e.target.files])) { e.target.value = ''; return; }
    const picked = await readPicked(e.target.files);
    e.target.value = '';
    await takeFiles(picked, 'the DATA folder');
  });
  document.getElementById('useRemote').addEventListener('click', useRemote);
  document.getElementById('useBundleRemote').addEventListener('click', () => bundleOpenRemote());
  document.getElementById('useMountainRemote').addEventListener('click', () => mountainOpenRemote());
  document.getElementById('useOdysseyRemote').addEventListener('click', () => odysseyOpenRemote());
  for (const ev of ['dragenter', 'dragover']) document.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); });
  document.addEventListener('dragleave', e => { if (!e.relatedTarget) drop.classList.remove('over'); });
  document.addEventListener('drop', async e => {
    e.preventDefault();
    drop.classList.remove('over');
    const files = [];
    const walk = async entry => {
      if (entry.isFile) {
        const f = await new Promise((res, rej) => entry.file(res, rej));
        f.remakePath = entry.fullPath;
        files.push(f);
      }
      else if (entry.isDirectory) {
        const reader = entry.createReader();
        for (;;) {
          const batch = await new Promise((res, rej) => reader.readEntries(res, rej));
          if (!batch.length) break;
          for (const x of batch) await walk(x);
        }
      }
    };
    const items = [...(e.dataTransfer.items || [])].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
    if (items.length) for (const it of items) await walk(it);
    else files.push(...e.dataTransfer.files);
    // The 2015 remake's app or APKs go to page-unity.js, which reads a piece at a time.
    if (isRemakeDrop(files)) { await remakeOpen(files); return; }
    // So do Mountain Rescue's image and folders, to page-mountain.js.
    if (await mountainTryFiles(files)) return;
    if (await odysseyTryFiles(files)) return;
    if (bundleOfFiles(files)) { await bundleTryFiles(files); return; }
    const picked = await readPicked(files);
    await takeFiles(picked, picked.length === 1 ? picked[0].name : `${picked.length} files`);
  });
  document.getElementById('brand').addEventListener('click', () => {
    if (!ARCHIVES.size && !zbEditionsOpen().length) return;
    history.replaceState(null, '', location.pathname + location.search);
    if (ARCHIVES.size) browseStart(); else showStart();
  });
  // A link to the start page, from a view of the 1996 game with nothing open.
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('[data-start]');
    if (!a) return;
    e.preventDefault();
    history.replaceState(null, '', location.pathname + location.search);
    showStart();
  });

  // Once every script is in: the map and the town are the last to load,
  // and an address such as #place=PIZZA or #town goes straight to them.
  const start = async () => {
    const src = new URLSearchParams(location.search).get('src');
    if (src === 'archive.org') useRemote();
    else if (src === 'bundle') await bundleOpenRemote();
    else if (src === 'mountain') await mountainOpenRemote(true);
    else if (src === 'odyssey') await odysseyOpenRemote(true);
    else if (src) openFromUrls(src.split(','));
    else await openStoredArchives();
    // Mountain Rescue from archive.org, where an earlier visit opened it.
    if (src !== 'mountain') await mountainOpenSaved();
    // Island Odyssey likewise.
    if (src !== 'odyssey') await odysseyOpenSaved();
    // The remake's APKs at an address saved on an earlier visit.
    if (typeof remakeOpenSaved === 'function') await remakeOpenSaved();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
}

/* The start page, with its pickers and archive.org's buttons, over a
   game already open: the way to open the 1996 game beside Mountain
   Rescue, Island Odyssey or the remake. The bar stays, so the visitor
   goes back by a tab (route() hides the start page). */
function showStart() {
  for (const id of ['journey', 'town', 'solve', 'app']) document.getElementById(id).hidden = true;
  document.getElementById('start').hidden = false;
  window.scrollTo(0, 0);
}

async function openFromUrls(urls) {
  const picked = [];
  for (const u of urls) {
    setStatus('Fetching ' + u);
    try {
      const res = await fetch(u);
      if (!res.ok) throw new Error(res.status);
      picked.push({ name: u.split('/').pop(), bytes: new Uint8Array(await res.arrayBuffer()) });
    } catch (e) {
      setStatus(`Could not fetch ${u} (${e.message})`, true);
      return;
    }
  }
  await takeFiles(picked, urls.length === 1 ? urls[0].split('/').pop() : `${urls.length} files`);
}
