/* zb-shot-locate.js -- where the game's frame is in a picture of anything:
   a window on a desktop, a web page, a phone held upright, or a screen the
   frame is stretched over.
   =========================================================================
   Needs zb-shot.js.

   The search is for the places' pictures themselves, not for the edges of a
   window, since a page or a desktop can have any edges. First each picture
   is shrunk to 20 x 15, each color the mean of 32 x 32 frame pixels. For
   every scale the frame could have, the screenshot is averaged over boxes
   of the same size, half a box apart, and every picture is tried at every
   position on that grid. A position may put part of the frame off the
   screenshot. The measure is the correlation of the colors, which is quick
   and is the same for a picture darkened, brightened or tinted, as captures
   are, and nearly the same for both programs' colors. The best positions
   are then moved and rescaled by a closer measure until no move is better
   (zbShotLocateFine), and the best of those is the frame. */

/* The scales tried are ZB_SHOT_LOCATE_STEP apart. The smallest frame is 200
   pixels wide, or 15% of the screenshot's longer side where that is more. */
const ZB_SHOT_LOCATE_STEP = 1.07, ZB_SHOT_LOCATE_LEAST = 200, ZB_SHOT_LOCATE_LEAST_SHARE = 0.15;
/* The least part of the frame on the screenshot at any position tried. */
const ZB_SHOT_LOCATE_SHOWN = 0.45;
/* The most that a box's color difference (red, green and blue together)
   counts in the fine search, so that a Zoombini or a window over the
   picture counts no more than this. */
const ZB_SHOT_LOCATE_CLIP = 90;
/* A box this near to the picture's color matches it. */
const ZB_SHOT_LOCATE_NEAR = 30;
/* The least `alike` (zbShotLocateFine) of a frame found. */
const ZB_SHOT_LOCATE_ALIKE = 0.42;

/* The correlation of two lists of colors, [r, g, b] after [r, g, b], each
   minus its mean in red, green and blue. */
function zbShotCorrelation(a, b) {
  const n = a.length / 3, ma = [0, 0, 0], mb = [0, 0, 0];
  for (let i = 0; i < a.length; i++) { ma[i % 3] += a[i] / n; mb[i % 3] += b[i] / n; }
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { const x = a[i] - ma[i % 3], y = b[i] - mb[i % 3]; ab += x * y; aa += x * x; bb += y * y; }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
}

/* The pictures mostly under drawings that are on no picture of the
   archive: ZB_SHOT_LOCATE_COVERED[place] is a function of the opened archive
   and the picture's indices, and its result is the indices with the
   drawings on. Bubblewonder Abyss has the grid, which SCRB 12002 draws.
   The toads' pond has a pad at each of its 144 places. The pads differ from
   deal to deal, so each is another of the 60 looks here, and over a box of
   32 x 32 they come to about any deal's color. */
const ZB_SHOT_LOCATE_COVERED = {
  MAZE2(arc, pixels) {
    const script = parseScript(arc.get('SCRB', 12002), 'SCRB'), frames = decodeBitmapResource(arc.get('tBMP', zbFeatureSheet(arc, 12002, script).id)).frames;
    const out = Uint8Array.from(pixels);
    for (const p of zbFeaturePlaced(script, frames, regsFor(arc, frames.length)).ticks[0]) zbShotLocateDraw(out, frames[p.shape - 1], p.x, p.y);
    return out;
  },
  LILLY(arc, pixels) {
    const L = ZB_SHOT_LILLY, frames = decodeBitmapResource(arc.get('tBMP', L.sheet)).frames, regs = id => parseRegs(arc.get('REGS', id));
    const rowX = regs(L.rowX), rowY = regs(L.rowY), shapeX = regs(L.shapeX), shapeY = regs(L.shapeY), out = Uint8Array.from(pixels);
    for (let i = 0; i < 144; i++) {
      const row = (i / 12) | 0, col = i % 12, look = (i * 7) % 60;
      for (const shape of [1 + look % 4, 5 + (look >> 2)]) zbShotLocateDraw(out, frames[shape - 1], L.stepX * col + rowX[row + 1] - shapeX[shape], L.columnY[col] + rowY[row + 1] - shapeY[shape]);
    }
    return out;
  },
};
/* A sprite drawn on a 640 x 480 picture with its corner at (X, Y), index 0
   clear. */
function zbShotLocateDraw(out, sprite, X, Y) {
  for (let y = Math.max(0, -Y); y < sprite.height && Y + y < ZB_SHOT_H; y++) {
    for (let x = Math.max(0, -X); x < sprite.width && X + x < ZB_SHOT_W; x++) {
      const v = sprite.pixels[y * sprite.width + x];
      if (v) out[(Y + y) * ZB_SHOT_W + X + x] = v;
    }
  }
}

/* Every picture a screenshot may show, with a place's other looks:
   [{ place, picture, pixels, rgb, small, tiny }], `small` and `tiny`
   zbShotLevel's at 16 and 32. A look that is another one darkened is left
   out. */
function zbShotLocatePictures(archives) {
  const out = [];
  for (const p of ZB_SHOT_PLACES) {
    const arc = archives.get(p.key);
    if (!arc) continue;
    for (const pic of zbShotPictures(arc, p.key)) {
      const bare = decodeBitmapResource(arc.get('tBMP', pic.id)).frames[0].pixels, cover = ZB_SHOT_LOCATE_COVERED[p.key];
      const pixels = cover ? cover(arc, bare) : bare;
      const pal = zbPalette(parsePaletteResource(arc.get('SHPL', pic.palette), 'SHPL')), same = [];
      for (const v of [{ pixels, rgb: zbShotPaletteRgb(pal, true) }, ...zbShotOtherLooks(p.key, arc, pic.id, pal, true)]) {
        const tiny = zbShotLevel(v.pixels, v.rgb, 32);
        if (same.some(o => zbShotCorrelation(o.tiny.rgb, tiny.rgb) > 0.995)) continue;
        same.push({ place: p.key, picture: pic.id, pixels: v.pixels, rgb: v.rgb, small: zbShotLevel(v.pixels, v.rgb, 16), tiny });
      }
      out.push(...same);
    }
  }
  return out;
}

/* The screenshot averaged over boxes `box` wide and high, half a box apart:
   { w, h, rgb }, box (i, j) starting at (i * box / 2, j * box / 2). Only
   whole boxes are in it. */
function zbShotLocateGrid(sums, box) {
  const { s, W, width, height } = sums, step = box / 2;
  const w = Math.floor((width - box) / step + 1e-6) + 1, h = Math.floor((height - box) / step + 1e-6) + 1;
  if (w < 1 || h < 1) return null;
  const rgb = new Float32Array(3 * w * h);
  for (let j = 0; j < h; j++) {
    const y0 = Math.round(j * step), y1 = Math.min(height, Math.max(y0 + 1, Math.round(j * step + box)));
    for (let i = 0; i < w; i++) {
      const x0 = Math.round(i * step), x1 = Math.min(width, Math.max(x0 + 1, Math.round(i * step + box)));
      const a = 3 * (y0 * W + x0), b = 3 * (y0 * W + x1), c = 3 * (y1 * W + x0), d = 3 * (y1 * W + x1), area = (x1 - x0) * (y1 - y0);
      for (let k = 0; k < 3; k++) rgb[3 * (j * w + i) + k] = (s[d + k] - s[b + k] - s[c + k] + s[a + k]) / area;
    }
  }
  return { w, h, rgb };
}

/* 100 of the 20 x 15 boxes of the frame, [column, row], spread over it in
   an order where the first ZB_SHOT_LOCATE_FIRST are spread over it too. */
const ZB_SHOT_LOCATE_FIRST = 32;
function zbShotLocateCells() {
  const out = [];
  for (let i = 0; i < 100; i++) { const k = (i * 187) % 300; out.push([k % 20, (k / 20) | 0]); }
  return out;
}

/* One picture moved and rescaled from `start` ({ sx, sy, x, y }, the frame's
   corner at the screenshot's (x, y)) until no move is better, with the
   picture and the screenshot averaged over boxes of `f` frame pixels. Returns
   { sx, sy, x, y, alike }. `alike` is 1 minus the mean color difference
   over the picture's contrast, with the capture's tint fitted first. It is 1
   for the same picture and about 0 for any other. The correlation is not
   the measure here, since a band standing on the picture lowers it more
   than a wrong place does. With `free`, the two scales may differ. With 0
   `rounds` it is `start` with its `alike`. */
function zbShotLocateFine(sums, picture, start, f, free, rounds = 7) {
  const level = f === 16 ? picture.small : zbShotLevel(picture.pixels, picture.rgb, f), { w, h, rgb } = level;
  const { s, W, width, height } = sums, pts = [];
  // 300 boxes of the small picture or 600 of a larger one, a fixed spread of them
  for (let i = 0, n = w * h, step = Math.max(1, Math.floor(n / (f === 16 ? 300 : 600))) | 1; i < n; i += step) pts.push(i % w, (i / w) | 0);
  const total = pts.length / 2;
  const seen = new Float32Array(3 * total), drawn = new Float32Array(3 * total), clip = ZB_SHOT_LOCATE_CLIP;
  const at = p => {
    const bx = p.sx * f, by = p.sy * f;
    let n = 0;
    for (let i = 0; i < pts.length; i += 2) {
      const x0 = Math.round(p.x + pts[i] * bx), y0 = Math.round(p.y + pts[i + 1] * by);
      const x1 = Math.max(x0 + 1, Math.round(p.x + (pts[i] + 1) * bx)), y1 = Math.max(y0 + 1, Math.round(p.y + (pts[i + 1] + 1) * by));
      if (x0 < 0 || y0 < 0 || x1 > width || y1 > height) continue;
      const a = 3 * (y0 * W + x0), b = 3 * (y0 * W + x1), c = 3 * (y1 * W + x0), d = 3 * (y1 * W + x1), area = (x1 - x0) * (y1 - y0), o = 3 * (pts[i + 1] * w + pts[i]);
      for (let k = 0; k < 3; k++) { seen[3 * n + k] = (s[d + k] - s[b + k] - s[c + k] + s[a + k]) / area; drawn[3 * n + k] = rgb[o + k]; }
      n++;
    }
    if (n < ZB_SHOT_LOCATE_SHOWN * total) return -1;
    /* The capture's tint, a line a channel, fitted on every box and then on
       those within the clip. A slope under 0.4 is a flat area that any
       picture would fit, so the slope is from 0.4 to 1.6. */
    let line = null, off = 0, spread = 0;
    for (let round = 0; round < 2; round++) {
      const m = new Float64Array(12);
      let count = 0;
      for (let i = 0; i < n; i++) {
        const o = 3 * i;
        if (line && Math.abs(seen[o] - line[0] * drawn[o] - line[1]) + Math.abs(seen[o + 1] - line[2] * drawn[o + 1] - line[3]) + Math.abs(seen[o + 2] - line[4] * drawn[o + 2] - line[5]) > clip) continue;
        count++;
        for (let k = 0; k < 3; k++) { const x = drawn[o + k], y = seen[o + k]; m[4 * k] += x; m[4 * k + 1] += y; m[4 * k + 2] += x * x; m[4 * k + 3] += x * y; }
      }
      if (count < 0.3 * n) return -1;
      line = [0, 1, 2].flatMap(k => {
        const [x, y, xx, xy] = m.subarray(4 * k, 4 * k + 4), a = Math.min(1.6, Math.max(0.4, (xy - x * y / count) / (xx - x * x / count || 1)));
        return [a, (y - a * x) / count];
      });
      spread = m;
      off = count;
    }
    const mean = [0, 1, 2].map(k => line[2 * k] * spread[4 * k] / off + line[2 * k + 1]);
    let e = 0, contrast = 0, near = 0, flat = 0;
    for (let i = 0; i < n; i++) {
      let t = 0, u = 0;
      for (let k = 0; k < 3; k++) { const v = line[2 * k] * drawn[3 * i + k] + line[2 * k + 1]; t += Math.abs(seen[3 * i + k] - v); u += Math.abs(v - mean[k]); }
      e += t < clip ? t : clip; contrast += u < clip ? u : clip;
      if (t < ZB_SHOT_LOCATE_NEAR) near++;
      if (u < ZB_SHOT_LOCATE_NEAR) flat++;
    }
    p.near = (near - flat) / (n - flat || 1);
    return 1 - e / contrast;
  };
  // Each of the four numbers moves alone. At a new scale the frame's middle
  // is where it was.
  const moved = (p, k, d) => {
    if (k === 'x' || k === 'y') return { ...p, [k]: p[k] + d };
    const q = { ...p };
    if (k !== 'sy') { q.sx = p.sx + d; q.x = p.x - d * ZB_SHOT_W / 2; }
    if (k !== 'sx') { const e = d * p.sy / p.sx; q.sy = p.sy + e; q.y = p.y - e * ZB_SHOT_H / 2; }
    return q;
  };
  let p = { sx: start.sx, sy: start.sy, x: start.x, y: start.y };
  p.alike = at(p);
  const steps = { x: f * p.sx / 2, y: f * p.sy / 2, s: 0.02 * p.sx, ...(free ? { sx: 0.02 * p.sx, sy: 0.02 * p.sx } : {}) };
  for (let round = 0; round < rounds; round++) {
    let better = true;
    while (better) {
      better = false;
      for (const k in steps) {
        for (const sign of [1, -1]) {
          const q = moved(p, k, sign * steps[k]);
          q.alike = at(q);
          if (q.alike > p.alike) { p = q; better = true; }
        }
      }
    }
    for (const k in steps) steps[k] /= 2;
  }
  return p;
}

/* The frame found in a screenshot: { place, picture, x, y, sx, sy, alike },
   the frame's corner at the screenshot's (x, y), which is negative where
   the frame starts off its edge, `sx` and `sy` screenshot pixels to a
   frame pixel, and `alike` zbShotLocateFine's. Null where the best is
   under `atLeast`. */
function zbShotLocate(rgba, width, height, archives, atLeast = ZB_SHOT_LOCATE_ALIKE) {
  const sums = zbShotSums(rgba, width, height), cells = zbShotLocateCells(), N = cells.length, least = ZB_SHOT_LOCATE_SHOWN;
  const templates = zbShotLocatePictures(archives).map(of => {
    const v = new Float32Array(3 * N);
    cells.forEach(([c, r], i) => { for (let k = 0; k < 3; k++) v[3 * i + k] = of.tiny.rgb[3 * (r * 20 + c) + k]; });
    return { of, v, best: [] };
  });
  const add = (list, c) => {
    const near = list.findIndex(o => Math.abs(Math.log(o.sx / c.sx)) < 0.15 && Math.abs(o.x - c.x) < 40 * c.sx && Math.abs(o.y - c.y) < 40 * c.sy);
    if (near >= 0) { if (list[near].alike >= c.alike) return; list.splice(near, 1); }
    list.push(c);
    list.sort((a, b) => b.alike - a.alike);
    if (list.length > 6) list.pop();
  };
  const sMax = Math.min(12, Math.max(width / ZB_SHOT_W, height / ZB_SHOT_H) * 1.35, width / ZB_SHOT_W / least, height / ZB_SHOT_H / least);
  const sMin = Math.min(sMax, Math.max(ZB_SHOT_LOCATE_LEAST, ZB_SHOT_LOCATE_LEAST_SHARE * Math.max(width, height)) / ZB_SHOT_W);
  const shown = new Float32Array(3 * N), index = new Int32Array(N);
  for (let scale = sMin; scale <= sMax; scale *= ZB_SHOT_LOCATE_STEP) {
    const grid = zbShotLocateGrid(sums, 32 * scale);
    if (!grid) break;
    const { w, h, rgb } = grid;
    // The frame is 39 x 29 half boxes, and at least `least` of each side is on the screenshot.
    for (let j = -Math.floor(29 * (1 - least)); j + 29 * least <= h; j++) {
      for (let i = -Math.floor(39 * (1 - least)); i + 39 * least <= w; i++) {
        let n = 0, r = 0, g = 0, b = 0;
        for (let q = 0; q < N; q++) {
          const a = i + 2 * cells[q][0], c = j + 2 * cells[q][1];
          if (a < 0 || c < 0 || a >= w || c >= h) continue;
          const o = 3 * (c * w + a);
          index[n] = 3 * q;
          r += shown[3 * n] = rgb[o]; g += shown[3 * n + 1] = rgb[o + 1]; b += shown[3 * n + 2] = rgb[o + 2];
          n++;
        }
        if (n < least * N) continue;
        r /= n; g /= n; b /= n;
        const first = Math.min(ZB_SHOT_LOCATE_FIRST, n);
        let ss = 0, s1 = 0, r1 = 0, g1 = 0, b1 = 0;
        for (let q = 0; q < n; q++) {
          const x = shown[3 * q] -= r, y = shown[3 * q + 1] -= g, z = shown[3 * q + 2] -= b;
          ss += x * x + y * y + z * z;
          if (q < first) { s1 += x * x + y * y + z * z; r1 += x; g1 += y; b1 += z; }
        }
        // Nothing to match in an area of almost one color.
        if (ss < 20 * n) continue;
        const spread = s1 - (r1 * r1 + g1 * g1 + b1 * b1) / first;
        for (const t of templates) {
          const v = t.v;
          let st = 0, tt = 0, mr = 0, mg = 0, mb = 0, q = 0;
          for (; q < first; q++) {
            const o = index[q], x = v[o], y = v[o + 1], z = v[o + 2];
            st += shown[3 * q] * x + shown[3 * q + 1] * y + shown[3 * q + 2] * z;
            tt += x * x + y * y + z * z;
            mr += x; mg += y; mb += z;
          }
          // the correlation over the first boxes alone, which rules out most positions
          const early = (st - (r1 * mr + g1 * mg + b1 * mb) / first) / Math.sqrt(spread * (tt - (mr * mr + mg * mg + mb * mb) / first));
          if (!(early > 0.35)) continue;
          for (; q < n; q++) {
            const o = index[q], x = v[o], y = v[o + 1], z = v[o + 2];
            st += shown[3 * q] * x + shown[3 * q + 1] * y + shown[3 * q + 2] * z;
            tt += x * x + y * y + z * z;
            mr += x; mg += y; mb += z;
          }
          // A frame partly off the screenshot has fewer points to match, so it counts a little less.
          // An area with under a tenth of the picture's variance is flatter than any capture of it.
          const own = tt - (mr * mr + mg * mg + mb * mb) / n;
          if (ss < 0.1 * own) continue;
          const alike = st / Math.sqrt(ss * own) * (0.9 + 0.1 * n / N);
          if (alike > 0.4 && (t.best.length < 6 || alike > t.best[5].alike)) add(t.best, { sx: scale, sy: scale, x: i * 16 * scale, y: j * 16 * scale, alike });
        }
      }
    }
  }
  /* The fine search. The 10 best positions by the correlation and the 10
     best by `alike` are moved, then the best few of those again on a larger
     picture. Where the screenshot has another
     shape than the game's, one more position for each picture is the frame
     stretched over all of it. */
  const fx = width / ZB_SHOT_W, fy = height / ZB_SHOT_H, other = Math.abs(fx / fy - 1) > 0.02;
  const starts = [];
  for (const { of, best } of templates) {
    for (const c of best) starts.push({ of, stretched: false, ...zbShotLocateFine(sums, of, c, 16, false, 2) });
    if (other) starts.push({ of, stretched: true, ...zbShotLocateFine(sums, of, { sx: fx, sy: fy, x: 0, y: 0 }, 16, false, 0) });
  }
  const better = (a, b) => b.alike - a.alike;
  const found = starts.sort(better).slice(0, 10).map(c => ({ ...c, ...zbShotLocateFine(sums, c.of, c, 16, c.stretched) })).sort(better);
  // The larger pictures are the smallest boxes of 2.5 screenshot pixels or more.
  const closer = c => {
    let p = c;
    for (const f of [8, 4, 2]) if (f * c.sx >= 2.5 || f === 8) p = zbShotLocateFine(sums, c.of, p, f, c.stretched || f < 8);
    return { ...c, ...p };
  };
  const fine = found.slice(0, 4).map(closer).sort(better);
  if (!fine.length || fine[0].alike < atLeast) return null;
  const { of, sx, sy, x, y, alike, near } = fine[0];
  return { place: of.place, picture: of.picture, sx, sy, x, y, alike, near };
}

/* A cut (zbShotCut) with the program's colors put back, or null. A Mac's
   screenshot is in its screen's color profile, where each of the palette's
   colors is one other color. The cut's pixels are
   counted by the picture's color at their place. Where nearly every color of
   the picture has a color of the cut to itself (ZB_SHOT_RESTORE), each goes back
   to the palette's. The colors on no part of the picture, as a red nose may
   be, go to the palette's color nearest a curve through the known ones. In a
   GIF of fewer colors than the palette, two of the picture's colors are often one,
   so it is not one of these. */
const ZB_SHOT_RESTORE = 0.85;
function zbShotRestored(cut, archives) {
  const { rgba, width, height, start } = cut, arc = archives.get(cut.place), W = ZB_SHOT_W, H = ZB_SHOT_H;
  const pic = zbShotPictures(arc, cut.place).find(p => p.id === cut.picture);
  const bare = decodeBitmapResource(arc.get('tBMP', pic.id)).frames[0].pixels, pal = zbPalette(parsePaletteResource(arc.get('SHPL', pic.palette), 'SHPL'));
  const looks = [true, false].flatMap(windows => [{ pixels: bare, rgb: zbShotPaletteRgb(pal, windows) }, ...zbShotOtherLooks(cut.place, arc, pic.id, pal, windows)]);
  const code = o => (rgba[o] << 16) | (rgba[o + 1] << 8) | rgba[o + 2];
  /* the commonest color of the cut for each of the picture's, with the frame moved by (mx, my) */
  const count = (pixels, mx, my, step) => {
    const by = new Map();
    let shown = 0, top = 0;
    for (let y = 0; y < height; y += step) {
      const Y = Math.floor((y + 0.5) / start.sy + start.dy + my);
      if (Y < 0 || Y >= H) continue;
      for (let x = 0; x < width; x += step) {
        const X = Math.floor((x + 0.5) / start.sx + start.dx + mx);
        if (X < 0 || X >= W) continue;
        const v = pixels[Y * W + X], c = code(4 * (y * width + x));
        if (!by.has(v)) by.set(v, new Map());
        by.get(v).set(c, (by.get(v).get(c) || 0) + 1);
        shown++;
      }
    }
    const pairs = [];
    for (const [v, colors] of by) {
      const [c, n] = [...colors].reduce((a, b) => (b[1] > a[1] ? b : a));
      top += n;
      let all = 0;
      for (const k of colors.values()) all += k;
      if (all * step * step >= 100 && n >= 0.3 * all) pairs.push([v, [c >> 16, (c >> 8) & 255, c & 255], n]);
    }
    return { share: shown ? top / shown : 0, pairs };
  };
  let best = null;
  for (const pixels of new Set(looks.map(l => l.pixels))) {
    for (let my = -1; my <= 1; my += 0.5) for (let mx = -1; mx <= 1; mx += 0.5) {
      const c = count(pixels, mx, my, 3);
      if (!best || c.share > best.share) best = { ...c, pixels, mx, my };
    }
  }
  const { pairs, share } = count(best.pixels, best.mx, best.my, 1);
  if (share < 0.4 || pairs.length < 30 || new Set(pairs.map(p => p[1].join())).size < ZB_SHOT_RESTORE * pairs.length) return null;
  /* the look and the program whose colors are nearest the cut's */
  const apart = l => pairs.reduce((e, [v, c, n]) => e + n * (Math.abs(l.rgb[v][0] - c[0]) + Math.abs(l.rgb[v][1] - c[1]) + Math.abs(l.rgb[v][2] - c[2])), 0);
  const { rgb } = looks.filter(l => l.pixels === best.pixels).map(l => ({ rgb: l.rgb, e: apart(l) })).reduce((a, b) => (b.e < a.e ? b : a));
  /* the curve: each of the palette's three channels as a quadratic in the cut's three, by least squares */
  const terms = c => { const [r, g, b] = c.map(x => x / 255); return [1, r, g, b, r * r, g * g, b * b, r * g, r * b, g * b]; }, T = 10;
  const curve = list => {
    const M = Array.from({ length: T }, () => new Float64Array(T + 3));
    for (const [v, c] of list) {
      const t = terms(c);
      for (let i = 0; i < T; i++) { for (let j = 0; j < T; j++) M[i][j] += t[i] * t[j]; for (let k = 0; k < 3; k++) M[i][T + k] += t[i] * (rgb[v][k] - c[k]); }
    }
    /* The curve is of the change from the cut's color, held near no change,
       so that a color unlike any on the picture is not moved far. */
    for (let i = 0; i < T; i++) M[i][i] += (i < 4 ? 0.0002 : 0.002) * list.length;
    for (let i = 0; i < T; i++) {
      let p = i;
      for (let j = i + 1; j < T; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
      [M[i], M[p]] = [M[p], M[i]];
      for (let j = 0; j < T; j++) if (j !== i) { const f = M[j][i] / M[i][i]; for (let k = i; k < T + 3; k++) M[j][k] -= f * M[i][k]; }
    }
    return c => { const t = terms(c); return [0, 1, 2].map(k => t.reduce((s, x, i) => s + x * M[i][T + k] / M[i][i], c[k])); };
  };
  /* A color of the picture mostly under other things is paired with one of
     theirs. Such a pair is far off the curve through the rest, so the
     farthest are left out, three times over. */
  let kept = pairs, back = curve(kept);
  for (const far of [60, 30, 15]) {
    kept = pairs.filter(([v, c]) => { const b = back(c); return Math.abs(b[0] - rgb[v][0]) + Math.abs(b[1] - rgb[v][1]) + Math.abs(b[2] - rgb[v][2]) <= far; });
    if (kept.length < 30) return null;
    back = curve(kept);
  }
  /* of two pairs with one color, the one of more pixels */
  kept.sort((a, b) => a[2] - b[2]);
  const known = new Map(kept.map(([v, c]) => [(c[0] << 16) | (c[1] << 8) | c[2], rgb[v]])), out = new Uint8Array(rgba);
  for (let o = 0; o < out.length; o += 4) {
    const at = code(o);
    if (!known.has(at)) {
      const c = back([at >> 16, (at >> 8) & 255, at & 255]);
      let near = null, least = 100;
      for (let v = 0; v < 256; v++) { const d = Math.abs(rgb[v][0] - c[0]) + Math.abs(rgb[v][1] - c[1]) + Math.abs(rgb[v][2] - c[2]); if (d < least) { least = d; near = rgb[v]; } }
      known.set(at, near);
    }
    const c = known.get(at);
    if (c) { out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; }
  }
  return out;
}

/* The part of a screenshot inside the frame found, for reading it:
   { rgba, width, height, left, top, place, picture, start }. Only whole
   pixels of the frame are in it. `start` is zbShotSmoothAlign's, where the
   cut lies on the frame. The cut is the whole screenshot, unchanged, where
   the frame reaches within 1.5 pixels of its edges. */
function zbShotCut(rgba, width, height, found) {
  const { sx, sy, x, y, place, picture } = found, near = 1.5;
  const x0 = x < near ? 0 : Math.ceil(x + 0.3), x1 = x + ZB_SHOT_W * sx > width - near ? width : Math.floor(x + ZB_SHOT_W * sx - 0.3);
  const y0 = y < near ? 0 : Math.ceil(y + 0.3), y1 = y + ZB_SHOT_H * sy > height - near ? height : Math.floor(y + ZB_SHOT_H * sy - 0.3);
  const w = x1 - x0, h = y1 - y0;
  let out = rgba;
  if (w < width || h < height) {
    out = new Uint8Array(w * h * 4);
    for (let r = 0; r < h; r++) out.set(rgba.subarray(4 * ((y0 + r) * width + x0), 4 * ((y0 + r) * width + x1)), 4 * r * w);
  }
  return { rgba: out, width: w, height: h, left: x0, top: y0, place, picture, start: { sx, sy, dx: (x0 - x) / sx, dy: (y0 - y) / sy } };
}
