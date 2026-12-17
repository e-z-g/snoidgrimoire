/* zb-7z.js -- 7-Zip archives with LZMA, for the Zomb's Lair bundle.
   =========================================================================

   The bundle (archive.org's LogicalJourneyOfTheZoombinis-ZombsLair, "Logical
   Journey of the Zoombinis.exe", 245,577,757 bytes) is a Windows program with
   a 7-Zip archive after it, at 2,323,989. The archive is one solid block of
   LZMA with an 8 MB dictionary (LZMA:23), 8,991 files and 663 MB unpacked.
   Its header is LZMA too (kEncodedHeader). Each piece of a file's path is
   base64 of UTF-16LE ("RwBhAG0AZQA=" is "Game"), apart from the placeholder
   "empty.empty" in empty folders (`zb7zBundlePath`).

   WHERE IT CAME FROM

   The container's layout is from 7-Zip's DOC/7zFormat.txt, and the decoder
   is a port of the LZMA SDK's LzmaDec (its Java Decoder, LzmaDecoder,
   RangeCoder's Decoder and BitTreeDecoder). Igor Pavlov placed both in the
   public domain. Only the methods in the bundle are here: LZMA (method 03 01
   01), copy (00) and the LZMA of the header. Any other method, and a block
   of more than one coder, is an error, with the method's id. In the check
   `bundle` the files taken out are compared with 7-Zip's (7zz), byte for
   byte.

   HOW IT IS USED

   An archive is a pair of functions over the file, `size` and `readAt(offset,
   length)` (a promise of bytes), so a 245 MB File is never read whole.
   `zb7zOpen(src)` is the header: the files in their order, each with its
   path, size, block and place in the block's output. `zb7zExtract(src,
   header, pick, onProgress)` is the bytes of each picked file, by path. Each
   block is unpacked only as far as the last picked file in it. The bundle's
   CD image ends 219 MB into the block's 663 MB, and the installed game's
   folder at 277 MB. */

const ZB7Z_SIGNATURE = [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c];

/* The archive's start: a signature header, whose CRC-32 is right, in the
   first `within` bytes (in a self-extracting program the stub is first).
   In the bundle's stub is a small archive too, at 1,025,688, so the start is
   that of the archive whose header ends at the file's end, or else the
   first. */
async function zb7zFindStart(src, within = 8 << 20) {
  const head = await src.readAt(0, Math.min(src.size, within + 32));
  let first = -1;
  for (let at = 0; at + 32 <= head.length; at++) {
    if (head[at] !== 0x37 || head[at + 1] !== 0x7a) continue;
    let sig = true;
    for (let i = 2; i < 6; i++) if (head[at + i] !== ZB7Z_SIGNATURE[i]) { sig = false; break; }
    if (!sig) continue;
    const crc = (head[at + 8] | head[at + 9] << 8 | head[at + 10] << 16 | head[at + 11] << 24) >>> 0;
    if (zb7zCrc32(head, at + 12, at + 32) !== crc) continue;
    const r = new Zb7zReader(head.subarray(at + 12, at + 32));
    if (at + 32 + r.u64() + r.u64() === src.size) return at;
    if (first < 0) first = at;
  }
  return first;
}

const ZB7Z_CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function zb7zCrc32(b, start = 0, end = b.length, crc = 0) {
  let c = ~crc >>> 0;
  for (let i = start; i < end; i++) c = ZB7Z_CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return ~c >>> 0;
}

/* The header's bytes, read in order. */
class Zb7zReader {
  constructor(b) { this.b = b; this.p = 0; }
  byte() { if (this.p >= this.b.length) throw new Error('7z header ends early'); return this.b[this.p++]; }
  u32() { const b = this.b, p = this.p; this.p += 4; return (b[p] | b[p + 1] << 8 | b[p + 2] << 16 | b[p + 3] << 24) >>> 0; }
  u64() { const lo = this.u32(), hi = this.u32(); return hi * 0x100000000 + lo; }
  // 7zFormat.txt's NUMBER: the first byte's leading ones are the count of bytes after it.
  num() {
    const first = this.byte();
    let mask = 0x80, value = 0;
    for (let i = 0; i < 8; i++) {
      if (!(first & mask)) return value + (first & (mask - 1)) * 2 ** (8 * i);
      value += this.byte() * 2 ** (8 * i);
      mask >>>= 1;
    }
    return value;
  }
  bits(n) {
    const out = new Array(n);
    let mask = 0, v = 0;
    for (let i = 0; i < n; i++) {
      if (!mask) { v = this.byte(); mask = 0x80; }
      out[i] = !!(v & mask); mask >>>= 1;
    }
    return out;
  }
  // All defined (a byte 1), or a bit for each.
  defined(n) { return this.byte() ? new Array(n).fill(true) : this.bits(n); }
  digests(n) { const d = this.defined(n); return d.map(x => (x ? this.u32() : null)); }
}

const ZB7Z = { End: 0, Header: 1, ArchiveProperties: 2, AdditionalStreamsInfo: 3, MainStreamsInfo: 4,
  FilesInfo: 5, PackInfo: 6, UnPackInfo: 7, SubStreamsInfo: 8, Size: 9, CRC: 10, Folder: 11,
  CodersUnPackSize: 12, NumUnPackStream: 13, EmptyStream: 14, EmptyFile: 15, Name: 17, Attributes: 21,
  EncodedHeader: 23, Dummy: 25 };

function zb7zFolder(r) {
  const coders = [];
  let ins = 0, outs = 0;
  for (let n = r.num(), i = 0; i < n; i++) {
    const flags = r.byte(), idLen = flags & 0x0f;
    let id = '';
    for (let k = 0; k < idLen; k++) id += r.byte().toString(16).padStart(2, '0');
    const c = { id, ins: 1, outs: 1, props: null };
    if (flags & 0x10) { c.ins = r.num(); c.outs = r.num(); }
    if (flags & 0x20) { const len = r.num(); c.props = r.b.slice(r.p, r.p + len); r.p += len; }
    if (flags & 0x80) throw new Error('7z coder with alternative methods');
    coders.push(c); ins += c.ins; outs += c.outs;
  }
  const bindPairs = [];
  for (let i = 0; i < outs - 1; i++) bindPairs.push([r.num(), r.num()]);
  const packed = [];
  if (ins - bindPairs.length > 1) for (let i = 0; i < ins - bindPairs.length; i++) packed.push(r.num());
  return { coders, bindPairs, packed, sizes: [], crc: null };
}

function zb7zStreamsInfo(r) {
  const s = { packPos: 0, packSizes: [], folders: [], substreams: null };
  for (;;) {
    const id = r.byte();
    if (id === ZB7Z.End) break;
    if (id === ZB7Z.PackInfo) {
      s.packPos = r.num();
      const n = r.num();
      for (;;) {
        const t = r.byte();
        if (t === ZB7Z.End) break;
        if (t === ZB7Z.Size) for (let i = 0; i < n; i++) s.packSizes.push(r.num());
        else if (t === ZB7Z.CRC) r.digests(n);
        else throw new Error('7z PackInfo property ' + t);
      }
    } else if (id === ZB7Z.UnPackInfo) {
      if (r.byte() !== ZB7Z.Folder) throw new Error('7z UnPackInfo without folders');
      const n = r.num();
      if (r.byte()) throw new Error('7z folders kept elsewhere');
      for (let i = 0; i < n; i++) s.folders.push(zb7zFolder(r));
      if (r.byte() !== ZB7Z.CodersUnPackSize) throw new Error('7z folders without sizes');
      for (const f of s.folders) {
        const outs = f.coders.reduce((a, c) => a + c.outs, 0);
        for (let i = 0; i < outs; i++) f.sizes.push(r.num());
      }
      for (;;) {
        const t = r.byte();
        if (t === ZB7Z.End) break;
        if (t === ZB7Z.CRC) r.digests(n).forEach((d, i) => { s.folders[i].crc = d; });
        else throw new Error('7z UnPackInfo property ' + t);
      }
    } else if (id === ZB7Z.SubStreamsInfo) {
      const counts = s.folders.map(() => 1);
      let t = r.byte();
      if (t === ZB7Z.NumUnPackStream) { for (let i = 0; i < counts.length; i++) counts[i] = r.num(); t = r.byte(); }
      const sizes = [];
      const hasSizes = t === ZB7Z.Size;
      s.folders.forEach((f, i) => {
        let sum = 0;
        for (let k = 0; k < counts[i] - 1; k++) { const z = hasSizes ? r.num() : 0; sizes.push(z); sum += z; }
        if (counts[i]) sizes.push(zb7zFolderSize(f) - sum);
      });
      if (hasSizes) t = r.byte();
      while (t !== ZB7Z.End) {
        if (t === ZB7Z.CRC) {
          const unknown = s.folders.reduce((a, f, i) => a + (counts[i] === 1 && f.crc != null ? 0 : counts[i]), 0);
          r.digests(unknown);
        } else throw new Error('7z SubStreamsInfo property ' + t);
        t = r.byte();
      }
      s.substreams = { counts, sizes };
    } else throw new Error('7z StreamsInfo property ' + id);
  }
  if (!s.substreams) s.substreams = { counts: s.folders.map(() => 1), sizes: s.folders.map(zb7zFolderSize) };
  return s;
}

// A folder's output is the coder's output that is in no bind pair.
function zb7zFolderSize(f) {
  for (let i = f.sizes.length - 1; i >= 0; i--) if (!f.bindPairs.some(([, out]) => out === i)) return f.sizes[i];
  return 0;
}

function zb7zFilesInfo(r) {
  const n = r.num();
  const files = Array.from({ length: n }, () => ({ name: '', empty: false, dir: false, attrib: null }));
  let empty = null;
  for (;;) {
    const t = r.byte();
    if (t === ZB7Z.End) break;
    const size = r.num(), end = r.p + size;
    if (t === ZB7Z.EmptyStream) {
      empty = r.bits(n);
      files.forEach((f, i) => { f.empty = empty[i]; f.dir = empty[i]; });
    } else if (t === ZB7Z.EmptyFile) {
      const k = empty ? empty.filter(Boolean).length : 0, bits = r.bits(k);
      let j = 0;
      files.forEach(f => { if (f.empty) f.dir = !bits[j++]; });
    } else if (t === ZB7Z.Name) {
      if (r.byte()) throw new Error('7z names kept elsewhere');
      let i = 0, s = '';
      for (let p = r.p; p + 1 < end; p += 2) {
        const c = r.b[p] | r.b[p + 1] << 8;
        if (c === 0) { files[i++].name = s; s = ''; } else s += String.fromCharCode(c);
      }
    } else if (t === ZB7Z.Attributes) {
      const d = r.defined(n);
      if (r.byte()) throw new Error('7z attributes kept elsewhere');
      files.forEach((f, i) => { if (d[i]) f.attrib = r.u32(); });
      // A directory is attribute 0x10 where the attribute is given.
      files.forEach(f => { if (f.attrib != null && f.empty) f.dir = !!(f.attrib & 0x10); });
    }
    r.p = end;
  }
  return files;
}

/* The header: { start, folders, files }, each file { name, path, size,
   folder, offset (in the folder's output), dir }. */
async function zb7zOpen(src) {
  const start = await zb7zFindStart(src);
  if (start < 0) throw new Error('no 7-Zip archive in the first 8 MB');
  const sh = new Zb7zReader(await src.readAt(start, 32));
  sh.p = 12;
  const nextOffset = sh.u64(), nextSize = sh.u64(), nextCrc = sh.u32();
  let bytes = await src.readAt(start + 32 + nextOffset, nextSize);
  if (zb7zCrc32(bytes) !== nextCrc) throw new Error('7z header CRC-32 is wrong');
  let r = new Zb7zReader(bytes), id = r.byte();
  while (id === ZB7Z.EncodedHeader) {
    const si = zb7zStreamsInfo(r);
    const packed = await src.readAt(start + 32 + si.packPos, si.packSizes[0]);
    bytes = zb7zUnpackWhole(si.folders[0], packed);
    r = new Zb7zReader(bytes); id = r.byte();
  }
  if (id !== ZB7Z.Header) throw new Error('7z header begins with ' + id);
  let streams = null, files = [];
  for (;;) {
    const t = r.byte();
    if (t === ZB7Z.End) break;
    if (t === ZB7Z.ArchiveProperties) { for (let p = r.byte(); p; p = r.byte()) r.p += r.num(); }
    else if (t === ZB7Z.AdditionalStreamsInfo) zb7zStreamsInfo(r);
    else if (t === ZB7Z.MainStreamsInfo) streams = zb7zStreamsInfo(r);
    else if (t === ZB7Z.FilesInfo) files = zb7zFilesInfo(r);
    else throw new Error('7z Header property ' + t);
  }
  const folders = streams ? streams.folders : [];
  let packAt = start + 32 + (streams ? streams.packPos : 0), packIndex = 0;
  for (const f of folders) {
    f.packStart = packAt;
    f.packSize = streams.packSizes[packIndex];
    for (let k = 0; k < Math.max(1, f.packed.length); k++) packAt += streams.packSizes[packIndex++];
  }
  // The substreams are the files with a stream, in order, folder by folder.
  let fi = 0, si = 0, inFolder = 0, offset = 0;
  for (const file of files) {
    file.path = zb7zBundlePath(file.name);
    if (file.empty) { file.size = 0; file.folder = -1; file.offset = 0; continue; }
    while (inFolder >= streams.substreams.counts[fi]) { fi++; inFolder = 0; offset = 0; }
    file.folder = fi; file.offset = offset; file.size = streams.substreams.sizes[si++];
    offset += file.size; inFolder++;
  }
  return { start, folders, files };
}

/* A path with each piece that is base64 of UTF-16LE text written out, as the
   bundle's names are. Any other piece is as it is. */
function zb7zBundlePath(name) {
  return name.split(/[\\/]/).map(piece => {
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(piece) || piece.length % 4) return piece;
    let bin;
    try { bin = atob(piece); } catch (e) { return piece; }
    if (bin.length % 2) return piece;
    let s = '';
    for (let i = 0; i < bin.length; i += 2) {
      const c = bin.charCodeAt(i) | bin.charCodeAt(i + 1) << 8;
      if (c < 0x20) return piece;
      s += String.fromCharCode(c);
    }
    return s;
  }).join('/');
}

function zb7zCoder(f) {
  if (f.coders.length !== 1) throw new Error('7z block of ' + f.coders.length + ' coders (' + f.coders.map(c => c.id).join(', ') + ')');
  const c = f.coders[0];
  if (c.id !== '030101' && c.id !== '00') throw new Error('7z method ' + c.id + ' (only LZMA, 030101, and copy, 00, are read)');
  return c;
}

// A small block unpacked whole (the encoded header).
function zb7zUnpackWhole(f, packed) {
  const c = zb7zCoder(f), size = zb7zFolderSize(f);
  if (c.id === '00') return packed.slice(0, size);
  const out = new Uint8Array(size);
  let at = 0;
  const d = new ZbLzma(c.props, (b, s, e) => { out.set(b.subarray(s, e), at); at += e - s; });
  d.input(packed, 0, packed.length);
  d.decode(size);
  d.flush();
  return out;
}

/* The picked files' bytes, a Map of path to Uint8Array. `pick(file)` is true
   for each file to take, and each block is unpacked up to the end of its
   last picked file. `onProgress(done, total)` is called with the bytes
   unpacked so far, and between steps there is a turn for the page. */
async function zb7zExtract(src, header, pick, onProgress = () => {}) {
  const out = new Map();
  const picks = header.files.filter(f => !f.dir && pick(f));
  for (const f of picks.filter(f => f.folder < 0)) out.set(f.path, new Uint8Array(0));
  const byFolder = new Map();
  for (const f of picks.filter(f => f.folder >= 0)) {
    if (!byFolder.has(f.folder)) byFolder.set(f.folder, []);
    byFolder.get(f.folder).push(f);
  }
  const total = [...byFolder.values()].reduce((a, fs) => a + Math.max(...fs.map(f => f.offset + f.size)), 0);
  let doneBefore = 0;
  for (const [fi, fs] of byFolder) {
    const folder = header.folders[fi], c = zb7zCoder(folder);
    fs.sort((a, b) => a.offset - b.offset);
    const end = Math.max(...fs.map(f => f.offset + f.size));
    for (const f of fs) out.set(f.path, new Uint8Array(f.size));
    // Each picked file is given its part of the bytes at `pos` in the folder's output.
    let pos = 0, k = 0;
    const take = (b, s, e) => {
      const from = pos, to = pos + (e - s);
      while (k < fs.length && fs[k].offset + fs[k].size <= from) k++;
      for (let j = k; j < fs.length && fs[j].offset < to; j++) {
        const f = fs[j], a = Math.max(from, f.offset), z = Math.min(to, f.offset + f.size);
        if (a < z) out.get(f.path).set(b.subarray(s + a - from, s + z - from), a - f.offset);
      }
      pos = to;
    };
    const STEP_IN = 8 << 20, STEP_OUT = 4 << 20;
    let readTo = folder.packStart;
    const packEnd = folder.packStart + folder.packSize;
    if (c.id === '00') {
      while (pos < end) {
        const n = Math.min(STEP_IN, end - pos);
        take(await src.readAt(readTo, n), 0, n); readTo += n;
        onProgress(doneBefore + pos, total); await zb7zYield();
      }
    } else {
      const d = new ZbLzma(c.props, take);
      let produced = 0;
      while (produced < end) {
        // The input ahead is kept above one step's need, since LZMA's input
        // is never much more than a byte for each byte of output.
        while (d.inEnd - d.inPos < STEP_OUT + 65536 && readTo < packEnd) {
          const n = Math.min(STEP_IN, packEnd - readTo);
          d.input(await src.readAt(readTo, n), 0, n); readTo += n;
        }
        produced = d.decode(Math.min(end, produced + STEP_OUT));
        onProgress(doneBefore + produced, total);
        await zb7zYield();
      }
      d.flush();
    }
    doneBefore += end;
  }
  return out;
}

function zb7zYield() { return new Promise(r => setTimeout(r, 0)); }

/* LZMA, as in the LZMA SDK's decoder. The output is in a window of the
   dictionary's size, and each time the window is full, and at flush(), its
   new bytes are passed to `sink(bytes, start, end)`. */
class ZbLzma {
  constructor(props, sink) {
    let d = props[0];
    this.lc = d % 9; d = (d / 9) | 0;
    this.lp = d % 5; this.pb = (d / 5) | 0;
    const dict = (props[1] | props[2] << 8 | props[3] << 16 | props[4] << 24) >>> 0;
    this.winSize = Math.max(dict, 1 << 16);
    this.win = new Uint8Array(this.winSize);
    this.winPos = 0; this.flushed = 0; this.full = false;
    this.sink = sink;
    this.pos = 0;          // bytes of output so far
    this.state = 0; this.rep0 = this.rep1 = this.rep2 = this.rep3 = 0;
    this.pending = 0;      // a match's bytes still to copy
    this.ended = false;
    const P = n => new Uint16Array(n).fill(1024);
    this.isMatch = P(192); this.isRep = P(12); this.isRepG0 = P(12); this.isRepG1 = P(12);
    this.isRepG2 = P(12); this.isRep0Long = P(192);
    this.posSlot = P(4 * 64); this.posDecoders = P(115); this.align = P(16);
    this.lenProbs = P(514); this.repLenProbs = P(514);
    this.literal = P(0x300 << (this.lc + this.lp));
    this.inBuf = new Uint8Array(0); this.inPos = 0; this.inEnd = 0;
    this.range = 0xffffffff; this.code = 0; this.started = false;
  }
  // More input, after what is left.
  input(b, s, e) {
    const left = this.inEnd - this.inPos;
    const buf = new Uint8Array(left + (e - s));
    buf.set(this.inBuf.subarray(this.inPos, this.inEnd), 0);
    buf.set(b.subarray(s, e), left);
    this.inBuf = buf; this.inPos = 0; this.inEnd = buf.length;
  }
  flush() {
    if (this.winPos > this.flushed) this.sink(this.win, this.flushed, this.winPos);
    this.flushed = this.winPos;
  }
  put(b) {
    this.win[this.winPos++] = b;
    if (this.winPos === this.winSize) { this.flush(); this.winPos = 0; this.flushed = 0; this.full = true; }
  }
  back(dist) { // the byte dist + 1 back
    let i = this.winPos - dist - 1;
    if (i < 0) i += this.winSize;
    return this.win[i];
  }
  bit(probs, i) {
    const p = probs[i], bound = (this.range >>> 11) * p >>> 0;
    let b;
    if (this.code < bound) { this.range = bound; probs[i] = p + ((2048 - p) >>> 5); b = 0; }
    else { this.range = (this.range - bound) >>> 0; this.code = (this.code - bound) >>> 0; probs[i] = p - (p >>> 5); b = 1; }
    if (this.range < 0x1000000) {
      this.range = (this.range << 8) >>> 0;
      this.code = ((this.code << 8) | this.inBuf[this.inPos++]) >>> 0;
    }
    return b;
  }
  tree(probs, base, bits) {
    let m = 1;
    for (let i = 0; i < bits; i++) m = (m << 1) | this.bit(probs, base + m);
    return m - (1 << bits);
  }
  reverse(probs, base, bits) {
    let m = 1, sym = 0;
    for (let i = 0; i < bits; i++) { const b = this.bit(probs, base + m); m = (m << 1) | b; sym |= b << i; }
    return sym;
  }
  direct(bits) {
    let r = 0;
    for (let i = 0; i < bits; i++) {
      this.range >>>= 1;
      let b = 0;
      if (this.code >= this.range) { this.code = (this.code - this.range) >>> 0; b = 1; }
      r = ((r << 1) | b) >>> 0;
      if (this.range < 0x1000000) {
        this.range = (this.range << 8) >>> 0;
        this.code = ((this.code << 8) | this.inBuf[this.inPos++]) >>> 0;
      }
    }
    return r;
  }
  // The length coder's layout: choice 0, choice2 1, low 2 + posState x 8,
  // mid 130 + posState x 8, high 258.
  len(probs, posState) {
    if (!this.bit(probs, 0)) return this.tree(probs, 2 + (posState << 3), 3);
    if (!this.bit(probs, 1)) return 8 + this.tree(probs, 130 + (posState << 3), 3);
    return 16 + this.tree(probs, 258, 8);
  }
  /* Output up to `target` bytes in all (or to the end marker). The result is
     the count of bytes of output so far. */
  decode(target) {
    if (!this.started) {
      this.inPos++; // the first byte is always 0
      for (let i = 0; i < 4; i++) this.code = ((this.code << 8) | this.inBuf[this.inPos++]) >>> 0;
      this.started = true;
    }
    const pbMask = (1 << this.pb) - 1, lpMask = (1 << this.lp) - 1, lc = this.lc;
    while (this.pos < target && !this.ended) {
      if (this.pending) {
        const n = Math.min(this.pending, target - this.pos);
        for (let i = 0; i < n; i++) this.put(this.back(this.rep0));
        this.pending -= n; this.pos += n;
        continue;
      }
      const posState = this.pos & pbMask;
      if (!this.bit(this.isMatch, (this.state << 4) + posState)) {
        const prev = this.pos > 0 ? this.back(0) : 0;
        const base = 0x300 * (((this.pos & lpMask) << lc) + (prev >>> (8 - lc)));
        let sym = 1;
        if (this.state >= 7) {
          let match = this.back(this.rep0);
          do {
            const mb = (match >>> 7) & 1; match <<= 1;
            const b = this.bit(this.literal, base + ((1 + mb) << 8) + sym);
            sym = (sym << 1) | b;
            if (mb !== b) { while (sym < 0x100) sym = (sym << 1) | this.bit(this.literal, base + sym); break; }
          } while (sym < 0x100);
        } else {
          while (sym < 0x100) sym = (sym << 1) | this.bit(this.literal, base + sym);
        }
        this.put(sym & 0xff); this.pos++;
        this.state = this.state < 4 ? 0 : this.state < 10 ? this.state - 3 : this.state - 6;
        continue;
      }
      let len;
      if (this.bit(this.isRep, this.state)) {
        if (!this.bit(this.isRepG0, this.state)) {
          if (!this.bit(this.isRep0Long, (this.state << 4) + posState)) {
            this.state = this.state < 7 ? 9 : 11;
            this.put(this.back(this.rep0)); this.pos++;
            continue;
          }
        } else {
          let dist;
          if (!this.bit(this.isRepG1, this.state)) dist = this.rep1;
          else {
            if (!this.bit(this.isRepG2, this.state)) dist = this.rep2;
            else { dist = this.rep3; this.rep3 = this.rep2; }
            this.rep2 = this.rep1;
          }
          this.rep1 = this.rep0; this.rep0 = dist;
        }
        len = 2 + this.len(this.repLenProbs, posState);
        this.state = this.state < 7 ? 8 : 11;
      } else {
        this.rep3 = this.rep2; this.rep2 = this.rep1; this.rep1 = this.rep0;
        len = 2 + this.len(this.lenProbs, posState);
        this.state = this.state < 7 ? 7 : 10;
        const slot = this.tree(this.posSlot, Math.min(len - 2, 3) << 6, 6);
        if (slot >= 4) {
          const bits = (slot >>> 1) - 1;
          let dist = (2 | (slot & 1)) * 2 ** bits;
          if (slot < 14) dist += this.reverse(this.posDecoders, dist - slot - 1, bits);
          else {
            dist += this.direct(bits - 4) * 16;
            dist += this.reverse(this.align, 0, 4);
            if (dist >= 0xffffffff) { this.ended = true; break; }
          }
          this.rep0 = dist;
        } else this.rep0 = slot;
        if (this.rep0 >= this.pos && !this.full) throw new Error('LZMA distance past the start');
      }
      this.pending = len;
    }
    return this.pos;
  }
}
