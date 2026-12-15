/* zb-range.js -- files at a web address, read a piece at a time.
   The 2015 remake's Android asset pack is 1 GB, and only a few hundred
   kilobytes of it are in any one view. So a file at an address is read with HTTP
   range requests (Range: bytes=a-b, answered 206 with those bytes). A
   read is rounded out to blocks of 16 kB, which stay in memory up to
   64 MB, the oldest used going first, and in IndexedDB between visits
   (zbRangeKeptRead), so the many small reads of a Unity
   file's header and objects share requests. A run of blocks not yet read
   is one request. Opening the Android build reads about 1,400 headers
   spread over the asset pack, which is 21 MB in 1,300 requests at 16 kB,
   and 115 MB in 440 at 256 kB. With an index beside the files
   (zbAddressIndexRead), opening reads the index alone.
   ZbRangeFile, ZbJoinedFile and ZbLazyFile stand in for a File wherever
   one is read: size, name, slice(start, end), arrayBuffer() and
   stream(). A real Blob cannot be made from them, since its bytes would
   all have to come first.
   - ZbRangeFile: a span of a file at an address.
   - ZbJoinedFile: parts read one after another, as a split file's
     pieces join.
   - ZbLazyFile: a file whose bytes are only made at its first read, such as a zip
     entry that has to be inflated whole.
   WHERE IT CAME FROM
   RFC 9110 section 14 (range requests). For the size to be
   readable from a page on another origin, the server's answer must
   have Access-Control-Expose-Headers with Content-Length.
   =========================================================================
   Addresses in, bytes out. Used by zb-apk.js and page-unity.js, and by
   zoombini-workbench's tools/remake/address_index.mjs for the index. */

const ZB_RANGE_BLOCK = 1 << 14;
const ZB_RANGE_KEEP = 4096;
/* The blocks read, of every file, by address and number, the oldest used first. */
const ZB_RANGE_BLOCKS = new Map();

/* Start and end of a slice, as Blob.slice reads them. */
function zbSliceBounds(size, start, end) {
  const at = v => v < 0 ? Math.max(size + v, 0) : Math.min(v, size);
  const s = start === undefined ? 0 : at(start), e = end === undefined ? size : at(end);
  return [s, Math.max(s, e)];
}

/* A ReadableStream of a file-like's bytes, 1 MB a read. */
function zbSliceStream(file) {
  let at = 0;
  return new ReadableStream({
    async pull(ctl) {
      if (at >= file.size) { ctl.close(); return; }
      const n = Math.min(1 << 20, file.size - at);
      ctl.enqueue(new Uint8Array(await file.slice(at, at + n).arrayBuffer()));
      at += n;
    },
  });
}

/* A file at an address. The source has the address, the whole size and
   the blocks on their way. */
class ZbRangeFile {
  constructor(source, start, end, name = '') { this.source = source; this.start = start; this.end = end; this.name = name; this.type = ''; }
  get size() { return this.end - this.start; }
  slice(start, end) {
    const [s, e] = zbSliceBounds(this.size, start, end);
    return new ZbRangeFile(this.source, this.start + s, this.start + e);
  }
  async arrayBuffer() {
    const out = new Uint8Array(this.size);
    if (!out.length) return out.buffer;
    const first = Math.floor(this.start / ZB_RANGE_BLOCK), last = Math.floor((this.end - 1) / ZB_RANGE_BLOCK);
    const blocks = await zbRangeBlocks(this.source, first, last);
    for (let b = first; b <= last; b++) {
      const block = blocks[b - first], base = b * ZB_RANGE_BLOCK;
      const s = Math.max(this.start, base), e = Math.min(this.end, base + block.length);
      out.set(block.subarray(s - base, e - base), s - this.start);
    }
    return out.buffer;
  }
  stream() { return zbSliceStream(this); }
}

/* Blocks first to last of a source, each run of missing blocks fetched
   in one request. */
async function zbRangeBlocks(source, first, last) {
  const runs = [];
  for (let b = first; b <= last; b++) {
    if (ZB_RANGE_BLOCKS.has(source.url + '#' + b) || source.coming.has(b)) continue;
    if (runs.length && runs[runs.length - 1][1] === b - 1) runs[runs.length - 1][1] = b;
    else runs.push([b, b]);
  }
  for (const [a, z] of runs) {
    const p = zbRangeRun(source, a, z).then(() => {
      for (let b = a; b <= z; b++) source.coming.delete(b);
    }, err => { for (let b = a; b <= z; b++) source.coming.delete(b); throw err; });
    for (let b = a; b <= z; b++) source.coming.set(b, p);
  }
  for (let b = first; b <= last; b++) if (source.coming.has(b)) await source.coming.get(b);
  // The blocks just used move to the back, and past the limit the oldest are dropped.
  const out = [];
  for (let b = first; b <= last; b++) { const k = source.url + '#' + b, v = ZB_RANGE_BLOCKS.get(k); ZB_RANGE_BLOCKS.delete(k); ZB_RANGE_BLOCKS.set(k, v); out.push(v); }
  while (ZB_RANGE_BLOCKS.size > ZB_RANGE_KEEP) ZB_RANGE_BLOCKS.delete(ZB_RANGE_BLOCKS.keys().next().value);
  return out;
}

/* Blocks a to z of a source into ZB_RANGE_BLOCKS: those kept in the
   browser from an earlier visit, and each run of the rest fetched in one
   request and kept. */
async function zbRangeRun(source, a, z) {
  const kept = await zbRangeKeptRead(source.url, a, z);
  for (const [b, bytes] of kept) ZB_RANGE_BLOCKS.set(source.url + '#' + b, bytes);
  const runs = [];
  for (let b = a; b <= z; b++) {
    if (kept.has(b)) continue;
    if (runs.length && runs[runs.length - 1][1] === b - 1) runs[runs.length - 1][1] = b;
    else runs.push([b, b]);
  }
  await Promise.all(runs.map(async ([s, e]) => {
    const bytes = await zbRangeFetch(source, s * ZB_RANGE_BLOCK, Math.min((e + 1) * ZB_RANGE_BLOCK, source.size));
    const fetched = [];
    for (let b = s; b <= e; b++) {
      const block = bytes.slice((b - s) * ZB_RANGE_BLOCK, (b - s + 1) * ZB_RANGE_BLOCK);
      ZB_RANGE_BLOCKS.set(source.url + '#' + b, block);
      fetched.push({ url: source.url, b, bytes: block });
    }
    zbRangeKeptWrite(fetched);
  }));
}

/* The blocks kept in the browser, in IndexedDB, so that a second visit
   reads a scene without the network. A block is keyed by its address and
   number. The files at an address never change, since a new build is a
   new folder. Where IndexedDB is missing or full, nothing is kept and
   every block is fetched. */
let zbRangeKeptDb;
function zbRangeKept() {
  if (zbRangeKeptDb === undefined) {
    zbRangeKeptDb = new Promise(done => {
      if (typeof indexedDB === 'undefined') { done(null); return; }
      const req = indexedDB.open('snoidgrimoire-blocks', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('blocks', { keyPath: ['url', 'b'] });
      req.onsuccess = () => done(req.result);
      req.onerror = () => done(null);
    });
  }
  return zbRangeKeptDb;
}

/* Blocks a to z of an address kept in the browser, by number. */
async function zbRangeKeptRead(url, a, z) {
  const out = new Map(), db = await zbRangeKept();
  if (!db) return out;
  return new Promise(done => {
    try {
      const req = db.transaction('blocks').objectStore('blocks').getAll(IDBKeyRange.bound([url, a], [url, z]));
      req.onsuccess = () => { for (const r of req.result) out.set(r.b, new Uint8Array(r.bytes)); done(out); };
      req.onerror = () => done(out);
    } catch { done(out); }
  });
}

async function zbRangeKeptWrite(blocks) {
  const db = await zbRangeKept();
  if (!db || !blocks.length) return;
  try {
    const t = db.transaction('blocks', 'readwrite'), store = t.objectStore('blocks');
    for (const r of blocks) store.put(r);
    t.onerror = e => e.preventDefault();
  } catch { /* full or closed: the blocks are fetched again next time */ }
}

async function zbRangeFetch(source, start, end) {
  const res = await fetch(source.url, { headers: { Range: `bytes=${start}-${end - 1}` } });
  if (res.status !== 206 && !(res.status === 200 && start === 0 && end === source.size)) {
    throw new Error(`${source.url} answered ${res.status} to a request for bytes ${start} to ${end - 1}.`);
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length !== end - start) throw new Error(`${source.url} sent ${bytes.length} bytes for a request of ${end - start}.`);
  return bytes;
}

/* The file at an address, its size read with a HEAD request. */
async function zbRangeOpen(url, name) {
  const res = await fetch(url, { method: 'HEAD' });
  if (!res.ok) throw new Error(`${url} answered ${res.status}.`);
  const size = +res.headers.get('Content-Length');
  if (!size) throw new Error(`${url} gave no size.`);
  return zbRangeFileAt(url, size, name);
}

/* The file at an address whose size is known. Its path in the folder,
   if given, is kept as remakePath, as it is for a dropped folder's files. */
function zbRangeFileAt(url, size, name, path) {
  const f = new ZbRangeFile({ url, size, coming: new Map() }, 0, size, name);
  if (path) f.remakePath = path;
  return f;
}

/* An index of a folder at an address, beside its files as
   snoidgrimoire-index.bin. There is no list of a folder from a web server, so the
   index is a list of the files' paths and sizes. In it too are the first
   bytes of each Unity file, up to the end of its SerializedFile header,
   cut out of the files as they are, so that opening reads one file and
   not every Unity file's header, a request each. Of the remake's Android
   build that is about 1,400 headers, under 1 MB, spread over the 1 GB
   asset pack. The layout: "ZBAX", the length of a JSON text as 4 bytes
   little-endian, the text, { files: [[path, size]], heads: [[name, file
   size, length]], builds: [[name, path]] }, and then the heads' bytes in
   order. In an index at the top of several builds is `builds`, each a
   folder under it with an index, and its files are those the builds
   share, such as the soundtrack. */
const ZB_ADDRESS_INDEX = 'snoidgrimoire-index.bin';
/* An MP3 of the soundtrack that comes with Steam's copies, in
   "_Zoombinis Original Soundtrack". */
const ZB_SOUNDTRACK_FILE = /Soundtrack\/[^/]+\.mp3$/i;
function zbAddressIndexWrite(files, heads, builds = []) {
  const text = new TextEncoder().encode(JSON.stringify({ files, heads: heads.map(([n, size, bytes]) => [n, size, bytes.length]), ...(builds.length ? { builds } : {}) }));
  const out = new Uint8Array(8 + text.length + heads.reduce((t, h) => t + h[2].length, 0));
  out.set([0x5a, 0x42, 0x41, 0x58]);
  new DataView(out.buffer).setUint32(4, text.length, true);
  out.set(text, 8);
  let at = 8 + text.length;
  for (const [, , bytes] of heads) { out.set(bytes, at); at += bytes.length; }
  return out;
}
function zbAddressIndexRead(bytes) {
  if (String.fromCharCode(...bytes.subarray(0, 4)) !== 'ZBAX') throw new Error('This is not an index of SnoidGrimoire\'s.');
  const n = new DataView(bytes.buffer, bytes.byteOffset).getUint32(4, true);
  const { files, heads, builds } = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + n)));
  const out = new Map();
  let at = 8 + n;
  for (const [name, size, length] of heads) { out.set(name, { size, bytes: bytes.slice(at, at + length) }); at += length; }
  return { files, heads: out, builds: builds || [] };
}

/* Whether a file of a build's folder goes in its index: an APK, a file
   directly in a folder named Data or <name>_Data, the metadata, the code,
   or an MP3 of a folder named for the soundtrack. */
function zbAddressIndexWants(path) {
  if (/(^|\/)\./.test(path)) return false;
  return /\.apk$/i.test(path) || /(^|\/)([^/]+_)?Data\/[^/]+$/.test(path) || ZB_SOUNDTRACK_FILE.test(path) || /(^|\/)(global-metadata\.dat|UnityFramework|GameAssembly\.(dylib|dll)|UnityPlayer\.(dylib|dll))$/.test(path);
}

/* The index of a folder's files, given as [{ path, file }]: the APKs, or
   an app's Unity files (those directly in a folder named Data or
   <name>_Data), its
   metadata and its code. The heads are those of the Unity files, out of
   the APKs where the folder has APKs. */
async function zbAddressIndexBuild(entries) {
  const apks = entries.filter(e => /\.apk$/i.test(e.path));
  const unity = apks.length ? await zbApkFiles(apks.map(e => e.file)) : entries.filter(e => /(^|\/)([^/]+_)?Data\/[^/]+$/.test(e.path)).map(e => e.file);
  const heads = [];
  for (const f of unity) {
    if (/\.(resS|resource)$/i.test(f.name)) continue;
    const n = zbUnityHeaderSize(new Uint8Array(await f.slice(0, 48).arrayBuffer()));
    if (n && n < f.size) heads.push([f.name, f.size, new Uint8Array(await f.slice(0, n).arrayBuffer())]);
  }
  return zbAddressIndexWrite(entries.map(e => [e.path, e.file.size]), heads);
}

/* Parts read one after another. A part is a Blob or a file-like. */
class ZbJoinedFile {
  constructor(parts, name = '') {
    this.parts = parts; this.name = name; this.type = '';
    this.size = parts.reduce((n, p) => n + p.size, 0);
  }
  slice(start, end) {
    const [s, e] = zbSliceBounds(this.size, start, end), out = [];
    let at = 0;
    for (const p of this.parts) {
      const a = Math.max(s, at), z = Math.min(e, at + p.size);
      if (a < z) out.push(p.slice(a - at, z - at));
      at += p.size;
    }
    return new ZbJoinedFile(out);
  }
  async arrayBuffer() {
    const out = new Uint8Array(this.size);
    let at = 0;
    for (const bytes of await Promise.all(this.parts.map(p => p.arrayBuffer()))) { out.set(new Uint8Array(bytes), at); at += bytes.byteLength; }
    return out.buffer;
  }
  stream() { return zbSliceStream(this); }
}

/* A file whose bytes are only made at its first read: make() gives a Blob or a
   file-like of the size given. */
class ZbLazyFile {
  constructor(make, size, name = '') { this.make = make; this.size = size; this.name = name; this.type = ''; this.made = null; }
  whole() { return this.made || (this.made = this.make()); }
  slice(start, end) {
    const [s, e] = zbSliceBounds(this.size, start, end);
    return new ZbLazyFile(async () => (await this.whole()).slice(s, e), e - s);
  }
  async arrayBuffer() { return (await this.whole()).arrayBuffer(); }
  stream() { return zbSliceStream(this); }
}

/* A file in parts: a real File where every part is a Blob. */
function zbFileOf(parts, name) {
  return parts.every(p => typeof Blob !== 'undefined' && p instanceof Blob) ? new File(parts, name) : new ZbJoinedFile(parts, name);
}

if (typeof module !== 'undefined') module.exports = { ZbRangeFile, ZbJoinedFile, ZbLazyFile, zbRangeOpen, zbRangeFileAt, zbFileOf, zbSliceBounds, zbAddressIndexWrite, zbAddressIndexRead, zbAddressIndexBuild, zbAddressIndexWants, ZB_RANGE_BLOCK, ZB_ADDRESS_INDEX, ZB_SOUNDTRACK_FILE };
