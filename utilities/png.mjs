// A PNG read in node, for the checks that read screenshots.
import zlib from 'node:zlib';

// A PNG's pixels as RGBA: 8 bits a sample, any color type but gray with
// alpha, not interlaced. Enough for a screenshot.
export function readPng(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let o = 8, width = 0, height = 0, depth = 0, type = 0, plte = null, trns = null;
  const idat = [];
  while (o < bytes.length) {
    const len = dv.getUint32(o), tag = String.fromCharCode(...bytes.subarray(o + 4, o + 8)), body = bytes.subarray(o + 8, o + 8 + len);
    if (tag === 'IHDR') {
      width = dv.getUint32(o + 8); height = dv.getUint32(o + 12); depth = body[8]; type = body[9];
      if (body[12]) throw new Error('an interlaced PNG');
    } else if (tag === 'PLTE') plte = body;
    else if (tag === 'tRNS') trns = body;
    else if (tag === 'IDAT') idat.push(body);
    o += 12 + len;
  }
  if (depth !== 8) throw new Error(`a PNG of ${depth} bits a sample`);
  const channels = { 0: 1, 2: 3, 3: 1, 6: 4 }[type];
  if (!channels) throw new Error(`a PNG of color type ${type}`);
  const raw = zlib.inflateSync(Buffer.concat(idat.map(b => Buffer.from(b))));
  const stride = width * channels, rgba = new Uint8Array(width * height * 4);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), cur = new Uint8Array(stride);
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? cur[i - channels] : 0, b = prev[i], c = i >= channels ? prev[i - channels] : 0;
      let p = 0;
      if (f === 1) p = a; else if (f === 2) p = b; else if (f === 3) p = (a + b) >> 1;
      else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      cur[i] = (line[i] + p) & 255;
    }
    for (let x = 0; x < width; x++) {
      const d = 4 * (y * width + x), s = x * channels;
      if (type === 3) { const k = cur[s]; rgba[d] = plte[3 * k]; rgba[d + 1] = plte[3 * k + 1]; rgba[d + 2] = plte[3 * k + 2]; rgba[d + 3] = trns && k < trns.length ? trns[k] : 255; }
      else if (type === 0) { rgba[d] = rgba[d + 1] = rgba[d + 2] = cur[s]; rgba[d + 3] = 255; }
      else { rgba[d] = cur[s]; rgba[d + 1] = cur[s + 1]; rgba[d + 2] = cur[s + 2]; rgba[d + 3] = channels === 4 ? cur[s + 3] : 255; }
    }
    prev = cur;
  }
  return { width, height, rgba };
}

// RGBA pixels as a PNG of color type 6, 8 bits a sample, with every byte as given.
export function writePng(rgba, width, height) {
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = 0xffffffff; for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0); out.write(type, 4, 'latin1'); Buffer.from(data).copy(out, 8);
    out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = 6;
  const raw = Buffer.alloc(height * (1 + 4 * width));
  for (let y = 0; y < height; y++) Buffer.from(rgba.buffer, rgba.byteOffset + 4 * y * width, 4 * width).copy(raw, y * (1 + 4 * width) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

