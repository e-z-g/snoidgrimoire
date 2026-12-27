/* zb-shot-remake-sight.js -- the 2015 remake's scene at a screenshot's size,
   for the reading of a puzzle's pieces (js/zb-shot-remake-pieces.js).
   =========================================================================
   A piece's place is known from the remake's files, and so are the few looks
   possible for it. Every look is drawn there, and the one nearest the
   screenshot is the reading (ZbRemakeSight.choose). Only the pixels where
   the looks are unlike are compared, each difference up to a limit, so a
   thing in front of the piece counts the same against every look.
   =========================================================================
   Pure: no DOM. LOAD ORDER: after zb-remake-pieces.js, zb-raster.js and
   zb-shot-remake.js. */

/* `stage` is a ZbRemakeStage, `shot` the trimmed screenshot, `fit` its
   placement in the scene's drawing ({ x0, y0, scale }), `view` the matrix
   from the world to that drawing and `stepsOf(items)` a Promise of each
   item's steps in the world (zb-raster.js). */
class ZbRemakeSight {
  constructor(stage, { shot, fit, view, stepsOf }) {
    Object.assign(this, { stage, shot, view, stepsOf, hidden: null, cap: 150 });
    this.place(fit);
  }
  place(fit) {
    this.fit = fit;
    this.base = zbRasterMul([1 / fit.scale, 0, 0, 1 / fit.scale, -fit.x0 / fit.scale, -fit.y0 / fit.scale], this.view);
    this.world = zbSceneInverse(this.base);
  }
  /* A point of the screenshot in the world, and one of the world in the screenshot. */
  toWorld(x, y) { const m = this.world; return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }
  toShot(x, y) { const m = this.base; return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }

  /* Draw the stage's items, the scene under the pieces still to read, and
     fit the screenshot's colors to it. */
  async open() {
    this.pic = zbRasterNew(this.shot.width, this.shot.height, [0x33, 0x33, 0x44]);
    for (const s of await this.stepsOf(zbRemakeSorted([...this.stage.items]))) zbRasterSteps(this.pic, s, this.base);
    this.back = zbRemakeShotBackdrop(this.shot, zbRasterPixels(this.pic), { x0: 0, y0: 0, scale: 1 });
    this.gain = this.back.gain;
    return this;
  }

  /* The looks a piece can have, ranked by their distance from the screenshot.
     A look is { items, ... }, its items drawn over the scene as it is so
     far. Returns [{ look, off, steps }], off the mean difference at the
     pixels where the looks are unlike, with `seen` how many of those there
     are and `lead` how much further the second is than the first. With
     `flat`, a number of pixels, the middle difference that far around a
     pixel is taken off first, so smooth light over the piece is left out. */
  async choose(looks, { least = 8, flat = 0 } = {}) {
    const { width: W, height: H } = this.shot, all = [];
    let x0 = W, y0 = H, x1 = 0, y1 = 0;
    for (const look of looks) {
      const steps = look.steps || (await this.stepsOf(zbRemakeSorted([...look.items]))).flat();
      all.push(steps);
      for (const s of steps) {
        const m = zbRasterMul(this.base, s.matrix);
        for (const [u, v] of [[0, 0], [s.src.w, 0], [0, s.src.h], [s.src.w, s.src.h]]) {
          const x = m[0] * u + m[2] * v + m[4], y = m[1] * u + m[3] * v + m[5];
          x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        }
      }
    }
    x0 = Math.max(0, Math.floor(x0) - 1); y0 = Math.max(0, Math.floor(y0) - 1); x1 = Math.min(W, Math.ceil(x1) + 1); y1 = Math.min(H, Math.ceil(y1) + 1);
    const w = x1 - x0, h = y1 - y0, out = looks.map((look, i) => ({ look, steps: all[i], off: 0 }));
    if (w < 2 || h < 2) return Object.assign(out, { seen: 0, lead: 0 });
    const under = zbRasterNew(w, h);
    for (let y = 0; y < h; y++) under.acc.set(this.pic.acc.subarray(4 * ((y0 + y) * W + x0), 4 * ((y0 + y) * W + x1)), 4 * y * w);
    const shift = zbRasterMul([1, 0, 0, 1, -x0, -y0], this.base);
    const drawn = all.map(steps => { const p = zbRasterNew(w, h); p.acc.set(under.acc); zbRasterSteps(p, steps, shift); return p.acc; });
    const px = this.shot.rgba, [[ra, rb], [ga, gb], [ba, bb]] = this.gain, first = drawn[0], cap = this.cap;
    let seen = 0;
    if (flat) {
      seen = this.flatly(drawn, out, { x0, y0, w, h, least, flat });
    } else for (let i = 0; i < w * h; i++) {
      const o = 4 * i, at = (y0 + ((i / w) | 0)) * W + x0 + i % w;
      if (this.hidden && this.hidden[at]) continue;
      let unlike = 0;
      for (let k = 1; k < drawn.length; k++) {
        const d = drawn[k], u = Math.abs(d[o] - first[o]) + Math.abs(d[o + 1] - first[o + 1]) + Math.abs(d[o + 2] - first[o + 2]);
        if (u > unlike) unlike = u;
      }
      if (unlike <= least) continue;
      seen++;
      const r = px[4 * at], g = px[4 * at + 1], b = px[4 * at + 2];
      for (let k = 0; k < drawn.length; k++) {
        const d = drawn[k], e = Math.abs(ra * d[o] + rb - r) + Math.abs(ga * d[o + 1] + gb - g) + Math.abs(ba * d[o + 2] + bb - b);
        out[k].off += e < cap ? e : cap;
      }
    }
    for (const q of out) q.off /= seen || 1;
    out.sort((a, b) => a.off - b.off);
    return Object.assign(out, { seen, lead: out.length > 1 ? out[1].off - out[0].off : 0 });
  }

  /* The sums of `choose` with `flat`. */
  flatly(drawn, out, { x0, y0, w, h, least, flat }) {
    const px = this.shot.rgba, W = this.shot.width, on = new Uint8Array(w * h), first = drawn[0];
    let seen = 0;
    for (let i = 0; i < w * h; i++) {
      if (this.hidden && this.hidden[(y0 + ((i / w) | 0)) * W + x0 + i % w]) continue;
      for (let k = 1; k < drawn.length && !on[i]; k++) if (Math.abs(drawn[k][4 * i] - first[4 * i]) + Math.abs(drawn[k][4 * i + 1] - first[4 * i + 1]) + Math.abs(drawn[k][4 * i + 2] - first[4 * i + 2]) > least) on[i] = 1;
      seen += on[i];
    }
    const sum = new Float64Array((w + 1) * (h + 1)), e = new Float32Array(w * h);
    for (let k = 0; k < drawn.length; k++) for (let c = 0; c < 3; c++) {
      const [a, b] = this.gain[c], d = drawn[k];
      for (let y = 0; y < h; y++) for (let x = 0, row = 0; x < w; x++) {
        const i = y * w + x;
        row += e[i] = a * d[4 * i + c] + b - px[4 * ((y0 + y) * W + x0 + x) + c];
        sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row;
      }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!on[i]) continue;
        const xa = Math.max(0, x - flat), xb = Math.min(w, x + flat + 1), ya = Math.max(0, y - flat), yb = Math.min(h, y + flat + 1);
        const mid = (sum[yb * (w + 1) + xb] - sum[ya * (w + 1) + xb] - sum[yb * (w + 1) + xa] + sum[ya * (w + 1) + xa]) / ((xb - xa) * (yb - ya)), v = Math.abs(e[i] - mid);
        out[k].off += v < this.cap / 3 ? v : this.cap / 3;
      }
    }
    return seen;
  }

  /* Put a look into the scene. */
  settle({ look, steps }) {
    zbRasterSteps(this.pic, steps, this.base);
    this.stage.items.push(...look.items);
    return look;
  }
  /* The nearest look, put into the scene. */
  async read(looks, options) {
    const ranked = await this.choose(looks, options), look = this.settle(ranked[0]);
    return { look, ranked, seen: ranked.seen, lead: ranked.lead };
  }
}

/* A screenshot's placement in a scene's drawing, mended. The one from
   zbRemakeShotPlace is found on a picture 256 wide, so it can be some pixels
   off. The screenshot is compared with the drawing at about 20,000 places as
   it is moved and resized, by 6 pixels at first and then by less, and the
   nearest fit is the result. */
function zbRemakeShotMend(shot, full, fit, gain) {
  const W = shot.width, H = shot.height, step = Math.max(1, Math.round(Math.sqrt(W * H / 20000))), px = shot.rgba, r = full.rgba, d = 4 * full.width;
  const off = f => {
    let sum = 0, n = 0;
    for (let y = step >> 1; y < H; y += step) for (let x = step >> 1; x < W; x += step) {
      const sx = f.x0 + (x + 0.5) * f.scale - 0.5, sy = f.y0 + (y + 0.5) * f.scale - 0.5, ix = Math.floor(sx), iy = Math.floor(sy);
      n++;
      if (ix < 0 || iy < 0 || ix >= full.width - 1 || iy >= full.height - 1) { sum += 60; continue; }
      const fx = sx - ix, fy = sy - iy, o = iy * d + 4 * ix, q = 4 * (y * W + x);
      let e = 0;
      for (let c = 0; c < 3; c++) {
        const v = (r[o + c] * (1 - fx) + r[o + 4 + c] * fx) * (1 - fy) + (r[o + d + c] * (1 - fx) + r[o + d + 4 + c] * fx) * fy;
        e += Math.abs(gain[c][0] * v + gain[c][1] - px[q + c]);
      }
      sum += e < 120 ? e : 120;
    }
    return sum / n;
  };
  let at = { x0: fit.x0, y0: fit.y0, scale: fit.scale }, cur = off(at);
  for (const s of [6, 3, 1.5, 0.75, 0.35]) for (let it = 0, moved = true; it < 8 && moved; it++) {
    moved = false;
    for (const [dx, dy, ds] of [[s, 0, 0], [-s, 0, 0], [0, s, 0], [0, -s, 0], [0, 0, s], [0, 0, -s]]) {
      const scale = at.scale * (1 + 2 * ds / W);
      const f = { scale, x0: at.x0 + dx * at.scale + (at.scale - scale) * W / 2, y0: at.y0 + dy * at.scale + (at.scale - scale) * H / 2 };
      const v = off(f);
      if (v < cur - 1e-6) { cur = v; at = f; moved = true; }
    }
  }
  return { ...at, off: cur };
}

/* Zoombinis paired with places in the world, the nearest pair first. `within`
   is the furthest a Zoombini may be from its place. Returns a Zoombini or
   null for each place. */
function zbRemakeSeated(zoombinis, places, within = 70) {
  const out = places.map(() => null), used = new Set(), pairs = [];
  zoombinis.forEach(z => places.forEach((p, i) => { const d = Math.hypot(z.world[0] - p[0], z.world[1] - p[1]); if (d <= within) pairs.push([d, z, i]); }));
  for (const [, z, i] of pairs.sort((a, b) => a[0] - b[0])) if (!out[i] && !used.has(z)) { out[i] = z; used.add(z); }
  return out;
}
