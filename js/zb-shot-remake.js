/* zb-shot-remake.js -- a screenshot of the 2015 remake read back: the
   scene it shows and where in the scene.
   =========================================================================
   Needs zb-shot.js (zbShotTrim), zb-raster.js and, in the page, the scenes and parts
   drawn in plain code (remakeRasterScene, zb-raster.js), so that every
   browser reads a screenshot the same way.

   The remake draws painted backdrops with smoothing at any size, and a
   phone, a monitor or a web page crops and scales the result. So nothing
   here compares exact colors. A screenshot is cut down to the game's
   picture (zbShotTrim) and shrunk, each scene is shrunk the same way, and
   the screenshot is slid over each scene at a range of sizes. Zero-mean
   correlation of each color channel scores a fit, so a picture brightened
   or tinted by its capture still fits. The best few fits are searched again
   finer. The Zoombinis, the buttons and the scene's moving parts differ
   from the drawn scene, but they cover a small part of the picture.

   A fit maps the screenshot onto the scene: scene x = x0 + x * scale,
   scene y = y0 + y * scale, in the scene drawing's pixels.
*/

/* The rectangle (x0, y0, w, h) of `img` ({ rgba, width, height }) shrunk to
   outW x outH by averaging, as three Float32Arrays of channels. */
function zbRemakeShotShrink(img, x0, y0, w, h, outW, outH) {
  const { rgba, width } = img;
  const r = new Float32Array(outW * outH), g = new Float32Array(outW * outH), b = new Float32Array(outW * outH);
  for (let oy = 0; oy < outH; oy++) {
    const ya = Math.floor(y0 + oy * h / outH), yb = Math.max(ya + 1, Math.floor(y0 + (oy + 1) * h / outH));
    for (let ox = 0; ox < outW; ox++) {
      const xa = Math.floor(x0 + ox * w / outW), xb = Math.max(xa + 1, Math.floor(x0 + (ox + 1) * w / outW));
      let sr = 0, sg = 0, sb = 0, n = 0;
      for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) {
        const o = 4 * (y * width + x);
        sr += rgba[o]; sg += rgba[o + 1]; sb += rgba[o + 2]; n++;
      }
      const i = oy * outW + ox;
      r[i] = sr / n; g[i] = sg / n; b[i] = sb / n;
    }
  }
  return { w: outW, h: outH, ch: [r, g, b] };
}

/* The mean over three channels of the zero-mean normalized correlation of
   `a` (all of it) with the window of `b` at (dx, dy), a's size. */
function zbRemakeShotCorrelation(a, b, dx, dy) {
  let total = 0;
  const n = a.w * a.h;
  for (let c = 0; c < 3; c++) {
    const A = a.ch[c], B = b.ch[c];
    let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
    for (let y = 0; y < a.h; y++) {
      const ra = y * a.w, rb = (y + dy) * b.w + dx;
      for (let x = 0; x < a.w; x++) {
        const p = A[ra + x], q = B[rb + x];
        sa += p; sb += q; saa += p * p; sbb += q * q; sab += p * q;
      }
    }
    const va = saa - sa * sa / n, vb = sbb - sb * sb / n;
    total += va > 1e-6 && vb > 1e-6 ? (sab - sa * sb / n) / Math.sqrt(va * vb) : 0;
  }
  return total / 3;
}

/* The best placement of `shot` (shrunk) in `scene` (shrunk to sceneW wide)
   over the given spans, each the share of the scene's width the screenshot
   covers. Offsets step by `step` shrunk pixels, inside `bounds` where
   given ({ x0, x1, y0, y1 }). Returns { score, span, dx, dy } or null. */
function zbRemakeShotSlide(shotImg, sceneSmall, spans, step = 1, bounds = null) {
  let best = null;
  const aspect = shotImg.height / shotImg.width;
  for (const span of spans) {
    const w = Math.round(sceneSmall.w * span), h = Math.round(w * aspect);
    if (w < 8 || h < 8 || w > sceneSmall.w || h > sceneSmall.h) continue;
    const a = zbRemakeShotShrink(shotImg, 0, 0, shotImg.width, shotImg.height, w, h);
    const x0 = bounds ? Math.max(0, bounds.x0) : 0, x1 = Math.min(sceneSmall.w - w, bounds ? bounds.x1 : Infinity);
    const y0 = bounds ? Math.max(0, bounds.y0) : 0, y1 = Math.min(sceneSmall.h - h, bounds ? bounds.y1 : Infinity);
    for (let dy = y0; dy <= y1; dy += step) for (let dx = x0; dx <= x1; dx += step) {
      const s = zbRemakeShotCorrelation(a, sceneSmall, dx, dy);
      if (!best || s > best.score) best = { score: s, span, dx, dy, w, h };
    }
  }
  return best;
}

/* The scene a screenshot shows. `rgba`, `width` and `height` are the
   screenshot; `scenes` an array of { n, look, img } with img a scene's drawing
   ({ rgba, width, height }) and `look` which of its backgrounds is on, where
   it has more than one. Returns the scenes ranked, each
   { n, look, score, x0, y0, scale } mapping a screenshot pixel to the scene's,
   with `trim` the bars cut off. */
function zbRemakeShotPlace(rgba, width, height, scenes, opts = {}) {
  const trim = zbShotTrim(rgba, width, height, 0.4);
  const shotImg = { rgba: trim.rgba, width: trim.width, height: trim.height };
  const coarseW = opts.coarseW || 64, fineW = opts.fineW || 256;
  const spans = [];
  for (let s = 1; s >= 0.4; s -= 0.04) spans.push(+s.toFixed(3));
  const ranked = [];
  for (const { n, look, img } of scenes) {
    const small = zbRemakeShotShrink(img, 0, 0, img.width, img.height, coarseW, Math.round(coarseW * img.height / img.width));
    const fit = zbRemakeShotSlide(shotImg, small, spans);
    if (fit) ranked.push({ n, look, img, coarse: fit });
  }
  ranked.sort((a, b) => b.coarse.score - a.coarse.score);
  const out = [];
  for (const r of ranked.slice(0, opts.refine || 3)) {
    const k = fineW / coarseW, img = r.img;
    const big = zbRemakeShotShrink(img, 0, 0, img.width, img.height, fineW, Math.round(fineW * img.height / img.width));
    const near = [];
    for (let d = -0.04; d <= 0.0401; d += 0.005) near.push(r.coarse.span + d);
    const cx = r.coarse.dx * k, cy = r.coarse.dy * k;
    const fit = zbRemakeShotSlide(shotImg, big, near, 1, { x0: Math.floor(cx - 2 * k), x1: Math.ceil(cx + 2 * k), y0: Math.floor(cy - 2 * k), y1: Math.ceil(cy + 2 * k) }) || r.coarse;
    const unit = img.width / big.w;
    out.push({ n: r.n, look: r.look, score: fit.score, coarse: r.coarse.score, x0: fit.dx * unit, y0: fit.dy * unit, scale: fit.w * unit / shotImg.width });
  }
  for (const r of ranked.slice(out.length)) out.push({ n: r.n, look: r.look, score: null, coarse: r.coarse.score });
  out.sort((a, b) => (b.score ?? -2) - (a.score ?? -2));
  return { trim, ranked: out };
}

/* ---- the Zoombinis -------------------------------------------------------- */

/* The fitted scene behind the screenshot: the scene's drawing sampled at
   each of the screenshot's pixels (bilinear), then brought to the
   screenshot's colors by a line a channel, shot = a * scene + b, fitted
   three times on the 60% of pixels that match best. `shot` is
   { rgba, width, height } (the trimmed screenshot), `scene` the drawing,
   `fit` zbRemakeShotPlace's. Returns { bg, gain }, bg a Float32Array of
   RGB at the screenshot's size. */
function zbRemakeShotBackdrop(shot, scene, fit) {
  const W = shot.width, H = shot.height, bg = new Float32Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sx = Math.min(scene.width - 1.001, Math.max(0, fit.x0 + (x + 0.5) * fit.scale - 0.5));
    const sy = Math.min(scene.height - 1.001, Math.max(0, fit.y0 + (y + 0.5) * fit.scale - 0.5));
    const ix = Math.floor(sx), iy = Math.floor(sy), fx = sx - ix, fy = sy - iy;
    const o = 4 * (iy * scene.width + ix), d = 4 * scene.width;
    for (let c = 0; c < 3; c++) {
      const r = scene.rgba;
      bg[3 * (y * W + x) + c] = (r[o + c] * (1 - fx) + r[o + 4 + c] * fx) * (1 - fy) + (r[o + d + c] * (1 - fx) + r[o + d + 4 + c] * fx) * fy;
    }
  }
  const gain = [[1, 0], [1, 0], [1, 0]];
  let keep = null;
  for (let it = 0; it < 3; it++) {
    for (let c = 0; c < 3; c++) {
      let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
      for (let i = 0; i < W * H; i += 3) {
        if (keep && !keep[i]) continue;
        const x = bg[3 * i + c], y = shot.rgba[4 * i + c];
        n++; sx += x; sy += y; sxx += x * x; sxy += x * y;
      }
      const v = sxx - sx * sx / n, a = v > 1e-6 ? (sxy - sx * sy / n) / v : 1;
      gain[c] = [a, (sy - a * sx) / n];
    }
    const res = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) {
      let e = 0;
      for (let c = 0; c < 3; c++) e += Math.abs(shot.rgba[4 * i + c] - (gain[c][0] * bg[3 * i + c] + gain[c][1]));
      res[i] = e;
    }
    const cut = Float32Array.from(res).sort()[Math.floor(W * H * 0.6)];
    keep = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) keep[i] = res[i] <= cut ? 1 : 0;
  }
  for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) bg[3 * i + c] = gain[c][0] * bg[3 * i + c] + gain[c][1];
  return { bg, gain };
}

/* The color most of a part's opaque pixels have: a head's skin. */
function zbRemakeShotSkin(part) {
  const count = new Map();
  for (let i = 0; i < part.width * part.height; i++) {
    if (part.rgba[4 * i + 3] < 255) continue;
    const k = (part.rgba[4 * i] << 16) | (part.rgba[4 * i + 1] << 8) | part.rgba[4 * i + 2];
    count.set(k, (count.get(k) || 0) + 1);
  }
  let best = 0, n = -1;
  for (const [k, c] of count) if (c > n) { n = c; best = k; }
  return [best >> 16, (best >> 8) & 255, best & 255];
}

/* The Zoombinis in a screenshot. `shot` is the trimmed screenshot, `back`
   zbRemakeShotBackdrop's, and `parts` a Map from "<pose>/<clip>" to
   { rgba, width, height, ox, oy }, the clip drawn at the pose's frame with
   its origin at (ox, oy), for the clips zmb_feet_<f>, zmb_feet_<f>_head and
   zmb_feet_<f>_<eyes|nose|hair>_<v>. `poses` has the poses, the first the
   standing one.

   A Zoombini's head is found by its skin where the screenshot differs from
   the scene: the head's skin pixels, at a size, laid over the pixels of skin
   color, and a place where a share of them land on skin is a head. The size
   comes from the patches of skin. Each head is fitted by drawing the scene
   with a Zoombini over it and counting the difference over a box around it:
   the side it faces, its size, its pose and each trait in turn, its feet with
   its height, and a nudge of its place, four times over. A Zoombini that
   explains enough of its box is drawn into the scene, and the search is then
   over what is left, the largest first, since a small fit can explain part
   of a large Zoombini. Then each is fitted again with those behind it drawn.
   A band stands at one size, so where most Zoombinis read within 12% of the
   commonest size, any other is fitted again at that size, with its place
   searched again, and a fit that then explains too little is dropped. In a
   crowd of three at the Allergic Cliffs (20 December 2026), the one at the
   back read at 0.30 of the clips where the band is at 0.46, with the wrong
   hair and feet, and that put the one in front of it on the wrong side.
   With `opts.hold` false that step is left out. `opts.stands` is a list of
   places, in screenshot pixels, where the Zoombinis stand close behind one
   another, as in the Stone Cold Caves, from the back to the front. A
   Zoombini is tried at each before the search, the one that explains most
   first, and the hair of two neighbors is tried together. `opts.trace` is a
   function given a line of text for each place tried. Returns [{ x, y, k, flip,
   pose, traits: { hair, eyes, nose, feet }, margins, gain }], x and y the
   origin in the screenshot, k the size against
   the clips' pixels, a margin how far the next value of a trait fit worse,
   and gain how much the Zoombini explains a pixel. */
function zbRemakeShotZoombinis(shot, back, parts, poses, opts = {}) {
  const W = shot.width, H = shot.height, { bg } = back;
  const px = shot.rgba;
  const head0 = parts.get(poses[0] + '/zmb_feet_0_head');
  const skinRaw = zbRemakeShotSkin(head0);
  const near = (r, g, b, c, t) => Math.abs(r - c[0]) + Math.abs(g - c[1]) + Math.abs(b - c[2]) < t;
  // The sprites' colors: as the capture changed the scene's (a JPEG's or a
  // filter's tint), or as drawn, where the game dims the scene and not the
  // Zoombinis. Whichever finds more skin is used.
  const skinMask = gain => {
    const skin = [0, 1, 2].map(i => gain[i][0] * skinRaw[i] + gain[i][1]), m = new Uint8Array(W * H);
    let n = 0;
    for (let i = 0; i < W * H; i++) {
      const r = px[4 * i], g = px[4 * i + 1], b = px[4 * i + 2];
      const fg = Math.abs(r - bg[3 * i]) + Math.abs(g - bg[3 * i + 1]) + Math.abs(b - bg[3 * i + 2]);
      if (near(r, g, b, skin, 60) && fg > 30) { m[i] = 1; n++; }
    }
    return { m, n, skin, gain };
  };
  const a = skinMask(back.gain), b = skinMask([[1, 0], [1, 0], [1, 0]]);
  const { m: skinM, skin, gain } = b.n > a.n ? b : a;
  // The size: the larger patches of skin against the head's skin.
  const seen = new Uint8Array(W * H), areas = [];
  for (let i = 0; i < W * H; i++) if (skinM[i] && !seen[i]) {
    let n = 0;
    const st = [i]; seen[i] = 1;
    while (st.length) {
      const j = st.pop(), x = j % W, y = (j / W) | 0;
      n++;
      if (x > 0 && skinM[j - 1] && !seen[j - 1]) { seen[j - 1] = 1; st.push(j - 1); }
      if (x < W - 1 && skinM[j + 1] && !seen[j + 1]) { seen[j + 1] = 1; st.push(j + 1); }
      if (y > 0 && skinM[j - W] && !seen[j - W]) { seen[j - W] = 1; st.push(j - W); }
      if (y < H - 1 && skinM[j + W] && !seen[j + W]) { seen[j + W] = 1; st.push(j + W); }
    }
    if (n > 40) areas.push(n);
  }
  if (!areas.length) return [];
  areas.sort((a, b) => a - b);
  let partSkin = 0;
  for (let i = 0; i < head0.width * head0.height; i++)
    if (head0.rgba[4 * i + 3] > 200 && near(head0.rgba[4 * i], head0.rgba[4 * i + 1], head0.rgba[4 * i + 2], skinRaw, 30)) partSkin++;
  const K0 = Math.sqrt(areas[Math.floor(areas.length * 0.75)] / partSkin) / 0.8;

  // A part shrunk to size k, maybe facing left, as premultiplied floats.
  const cache = new Map();
  const sized = (name, k, flip) => {
    const key = name + '|' + k + '|' + flip;
    if (cache.has(key)) return cache.get(key);
    const p = parts.get(name);
    if (!p) { cache.set(key, null); return null; }
    const w = Math.max(1, Math.round(p.width * k)), h = Math.max(1, Math.round(p.height * k));
    const out = new Float32Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let yy = Math.floor(y / k); yy < Math.min(p.height, Math.ceil((y + 1) / k)); yy++)
        for (let xx = Math.floor(x / k); xx < Math.min(p.width, Math.ceil((x + 1) / k)); xx++) {
          const o = 4 * (yy * p.width + (flip ? p.width - 1 - xx : xx)), al = p.rgba[o + 3] / 255;
          r += p.rgba[o] * al; g += p.rgba[o + 1] * al; b += p.rgba[o + 2] * al; a += al; n++;
        }
      const o = 4 * (y * w + x);
      out[o + 3] = n ? a / n : 0;
      if (a > 0) { out[o] = gain[0][0] * r / a + gain[0][1]; out[o + 1] = gain[1][0] * g / a + gain[1][1]; out[o + 2] = gain[2][0] * b / a + gain[2][1]; }
    }
    const s = { w, h, ox: (flip ? p.width - p.ox : p.ox) * k, oy: p.oy * k, px: out };
    cache.set(key, s);
    return s;
  };
  const clips = z => {
    const f = z.traits.feet, t = z.traits;
    return [`zmb_feet_${f}`, `zmb_feet_${f}_head`, `zmb_feet_${f}_eyes_${t.eyes}`, `zmb_feet_${f}_nose_${t.nose}`, `zmb_feet_${f}_hair_${t.hair}`].map(n => z.pose + '/' + n);
  };
  // Draws z over `canvas`, RGB floats of the box B.
  const draw = (canvas, z, B) => {
    const bw = B.x1 - B.x0;
    for (const n of clips(z)) {
      const s = sized(n, z.k, z.flip);
      if (!s) continue;
      const x0 = Math.round(z.x - s.ox), y0 = Math.round(z.y - s.oy);
      for (let y = Math.max(0, B.y0 - y0); y < Math.min(s.h, B.y1 - y0); y++)
        for (let x = Math.max(0, B.x0 - x0); x < Math.min(s.w, B.x1 - x0); x++) {
          const o = 4 * (y * s.w + x), a = s.px[o + 3];
          if (a <= 0) continue;
          const d = 3 * ((y0 + y - B.y0) * bw + x0 + x - B.x0);
          canvas[d] += (s.px[o] - canvas[d]) * a; canvas[d + 1] += (s.px[o + 1] - canvas[d + 1]) * a; canvas[d + 2] += (s.px[o + 2] - canvas[d + 2]) * a;
        }
    }
  };
  const all = { x0: 0, y0: 0, x1: W, y1: H };
  // From the back to the front. Among opts.stands a later place is in front of
  // an earlier one in its row, whatever their heights.
  const standOf = z => { let near = 30 * z.k, at = -1; (opts.stands || []).forEach(([X, Y], i) => { const d = Math.hypot(z.x - X, z.y - Y); if (d < near) { near = d; at = i; } }); return at; };
  const depth = (a, b) => {
    const k = a.k || b.k || K0, i = standOf({ k, ...a }), j = standOf({ k, ...b });
    return i >= 0 && j >= 0 && Math.abs(a.y - b.y) < 20 * k ? i - j : a.y - b.y;
  };
  let over = []; // the Zoombinis in front of the one being fitted, at a place in opts.stands
  const score = (z, B, base) => {
    const bw = B.x1 - B.x0, bh = B.y1 - B.y0, c = new Float32Array(bw * bh * 3);
    for (let y = 0; y < bh; y++) c.set(base.subarray(3 * ((y + B.y0) * W + B.x0), 3 * ((y + B.y0) * W + B.x1)), 3 * y * bw);
    if (z) draw(c, z, B);
    for (const q of over) draw(c, q, B);
    let s = 0;
    for (let y = 0; y < bh; y += 2) for (let x = (y >> 1) & 1; x < bw; x += 2) {
      const i = 4 * ((y + B.y0) * W + x + B.x0), j = 3 * (y * bw + x);
      s += Math.min(150, Math.abs(px[i] - c[j]) + Math.abs(px[i + 1] - c[j + 1]) + Math.abs(px[i + 2] - c[j + 2]));
    }
    return s;
  };
  // Heads at size k over `mask`: the places where a share of the head's skin lands on skin.
  const detect = (k, mask, share) => {
    const s = sized(poses[0] + '/zmb_feet_0_head', Math.round(k * 50) / 50, false), pts = [];
    for (let y = 0; y < s.h; y += 2) for (let x = 0; x < s.w; x += 2) {
      const o = 4 * (y * s.w + x);
      if (s.px[o + 3] > 0.9 && near(s.px[o], s.px[o + 1], s.px[o + 2], skin, 40)) pts.push([Math.round(x - s.ox), Math.round(y - s.oy)]);
    }
    // A place whose box around the head has too few skin pixels is skipped,
    // by a table of sums.
    const sum = new Int32Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += mask[y * W + x]; sum[(y + 1) * (W + 1) + x + 1] = sum[y * (W + 1) + x + 1] + row; } }
    let bx0 = 0, by0 = 0, bx1 = 0, by1 = 0;
    for (const [dx, dy] of pts) { bx0 = Math.min(bx0, dx); by0 = Math.min(by0, dy); bx1 = Math.max(bx1, dx + 1); by1 = Math.max(by1, dy + 1); }
    const least = share * pts.length * 4 * 0.5;
    const found = [];
    for (let Y = 0; Y < H; Y += 2) for (let X = 0; X < W; X += 2) {
      const xa = Math.max(0, X + bx0), xb = Math.min(W, X + bx1), ya = Math.max(0, Y + by0), yb = Math.min(H, Y + by1);
      if (xa >= xb || ya >= yb || sum[yb * (W + 1) + xb] - sum[ya * (W + 1) + xb] - sum[yb * (W + 1) + xa] + sum[ya * (W + 1) + xa] < least) continue;
      let hit = 0;
      for (const [dx, dy] of pts) { const x = X + dx, y = Y + dy; if (x >= 0 && y >= 0 && x < W && y < H && mask[y * W + x]) hit++; }
      if (hit > share * pts.length) found.push({ X, Y, f: hit / pts.length });
    }
    return found.sort((a, b) => b.f - a.f);
  };
  const fit = (X, Y, base, z0, k0, hold, joint) => {
    const z = z0 ? { ...z0, traits: { ...z0.traits } } : { x: X, y: Y, k: k0, flip: false, pose: poses[0], traits: { feet: 0, eyes: 0, nose: 0, hair: 0 } };
    const resized = hold && z0 && hold !== z0.k;
    if (hold) z.k = hold;
    // A cap or a ponytail goes up to 170 above the place, past the usual box.
    const K = z.k;
    const B = { x0: Math.max(0, Math.round(z.x - 70 * K)), y0: Math.max(0, Math.round(z.y - (z.stands ? 175 : 120) * K)), x1: Math.min(W, Math.round(z.x + 70 * K)), y1: Math.min(H, Math.round(z.y + 60 * K)) };
    const sc = () => score(z, B, base);
    let cur = sc();
    const margins = {};
    const tryAll = (set, values, dys = [0]) => {
      const res = [];
      for (const v of values) {
        const old = [z[set] ?? z.traits[set], z.y];
        let best = Infinity, by = z.y;
        for (const dy of dys) {
          if (set in z.traits) z.traits[set] = v; else z[set] = v;
          z.y = old[1] + dy;
          const s = sc();
          if (s < best) { best = s; by = z.y; }
        }
        z.y = old[1];
        if (set in z.traits) z.traits[set] = old[0]; else z[set] = old[0];
        res.push([best, v, by]);
      }
      res.sort((a, b) => a[0] - b[0]);
      if (res[0][0] <= cur) { if (set in z.traits) z.traits[set] = res[0][1]; else z[set] = res[0][1]; z.y = res[0][2]; cur = res[0][0]; }
      return res;
    };
    // The place first, coarsely, since a trait read from the wrong place can
    // fit better than the right one.
    const nudge = (step, reach) => {
      let bx = z.x, by = z.y;
      for (let dy = -reach; dy <= reach; dy += step) for (let dx = -reach; dx <= reach; dx += step) {
        const ox = z.x, oy = z.y;
        z.x = bx + dx; z.y = by + dy;
        const s = sc();
        if (s < cur) cur = s; else { z.x = ox; z.y = oy; }
      }
    };
    if (!z0 || resized) nudge(2, Math.round(12 * z.k));
    // The feet and the pose together, with the head held in its place. Null
    // where the Zoombini as read is the nearest.
    if (joint) {
      const headOf = () => sized(`${z.pose}/zmb_feet_${z.traits.feet}_head`, z.k, z.flip), h0 = headOf(), x0 = z.x, y0 = z.y;
      let best = null;
      if (h0) for (const pose of z.stands ? poses.slice(0, 3) : poses) for (let feet = 0; feet < 5; feet++) {
        z.traits.feet = feet; z.pose = pose;
        const h = headOf();
        if (!h) continue;
        z.x = Math.round(x0 + (h.ox - h.w / 2) - (h0.ox - h0.w / 2));
        for (const d of [-8, -4, 0, 4, 8]) {
          z.y = Math.round(y0 + h.oy - h0.oy + d * z.k);
          const s = sc();
          if (s < (best ? best.s : cur)) best = { feet, pose, x: z.x, y: z.y, s };
        }
      }
      if (!best || best.feet === z0.traits.feet) return null;
      z.traits.feet = best.feet; z.pose = best.pose; z.x = best.x; z.y = best.y; cur = best.s;
    }
    for (let round = 0; round < 4; round++) {
      tryAll('flip', [false, true]);
      if (!hold) tryAll('k', [z.k, Math.round(z.k * 0.92 * 50) / 50, Math.round(z.k * 1.08 * 50) / 50]);
      // One at a place in opts.stands is at rest, so only the first poses, which are standing ones, are for it.
      if (round > 0) tryAll('pose', z.stands ? poses.slice(0, 3) : poses, [-8, -4, 0, 4, 8].map(d => Math.round(d * z.k)));
      for (const t of ['feet', 'hair', 'eyes', 'nose']) {
        const res = tryAll(t, [0, 1, 2, 3, 4], t === 'feet' ? [-16, -12, -8, -4, 0, 4, 8, 12, 16, 24].map(d => Math.round(d * z.k)) : [0]);
        margins[t] = Math.round(res[1][0] - res[0][0]);
        if (opts.debug && Math.hypot(z.x - opts.debug[0], z.y - opts.debug[1]) < 30) console.log('DEBUG', z.x, z.y, z.k, z.flip, round, t, z.pose, JSON.stringify(res.map(r => [r[1], Math.round(r[0]), r[2]])));
      }
      for (let it = 0; it < 6; it++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        z.x += dx; z.y += dy;
        const s = sc();
        if (s < cur) cur = s; else { z.x -= dx; z.y -= dy; }
      }
    }
    z.margins = margins;
    z.gain = 4 * (score(null, B, base) - cur) / ((B.x1 - B.x0) * (B.y1 - B.y0));
    return z;
  };
  const model = new Float32Array(bg), out = [], tried = [];
  const share = opts.share || 0.18, least = opts.least || 8;
  // The places are found again after each Zoombini read. One close to a
  // Zoombini read, or to a place where a fit explained too little, is passed over.
  for (const f of [1, 0.8, 0.64]) {
    let places = null;
    for (let loop = 0; loop < 40; loop++) {
      if (!places) {
        const mask = new Uint8Array(W * H);
        for (let i = 0; i < W * H; i++)
          mask[i] = skinM[i] && Math.abs(px[4 * i] - model[3 * i]) + Math.abs(px[4 * i + 1] - model[3 * i + 1]) + Math.abs(px[4 * i + 2] - model[3 * i + 2]) >= 40 ? 1 : 0;
        places = detect(K0 * f, mask, share);
      }
      const h = places.find(c => !out.some(z => Math.hypot(z.x - c.X, z.y - c.Y) < 25 * z.k) && !tried.some(q => q.f === f && Math.hypot(q.X - c.X, q.Y - c.Y) < 12 * K0 * f));
      if (!h) break;
      tried.push({ X: h.X, Y: h.Y, f });
      const z = fit(h.X, h.Y, model, null, Math.round(K0 * f * 50) / 50);
      if (z.gain < least) continue;
      draw(model, z, all);
      out.push(z);
      places = null;
    }
  }
  // The share of a Zoombini that shows, and the middle error of what shows with it and without it.
  const shows = (z, base) => {
    const B = { x0: Math.max(0, Math.round(z.x - 70 * z.k)), y0: Math.max(0, Math.round(z.y - 175 * z.k)), x1: Math.min(W, Math.round(z.x + 70 * z.k)), y1: Math.min(H, Math.round(z.y + 60 * z.k)) }, bw = B.x1 - B.x0;
    const none = new Float32Array(bw * (B.y1 - B.y0) * 3).fill(-1000), own = none.slice(), front = none.slice(), err = [[], []];
    draw(own, z, B);
    for (const q of over) draw(front, q, B);
    let drawn = 0;
    for (let i = 0; i < own.length; i += 3) {
      if (own[i] < -50) continue;
      drawn++;
      if (front[i] !== -1000) continue;
      const x = B.x0 + (i / 3) % bw, y = B.y0 + Math.floor(i / 3 / bw), o = y * W + x, off = c => Math.abs(px[4 * o] - c(0)) + Math.abs(px[4 * o + 1] - c(1)) + Math.abs(px[4 * o + 2] - c(2));
      err[0].push(off(k => own[i + k])); err[1].push(off(k => base[3 * o + k]));
    }
    const middle = l => l.sort((a, b) => a - b)[l.length >> 1];
    return { share: err[0].length / Math.max(1, drawn), with: middle(err[0]), without: middle(err[1]) };
  };
  // Zoombinis at known places, which the search over skin leaves out where
  // each is half behind the next, as in the Stone Cold Caves. The place that
  // explains the most is read first, and the rest again with it drawn.
  const inFront = z => out.filter(q => depth(q, z) > 0), behind = z => { const base = new Float32Array(bg); for (const q of [...out].sort(depth)) if (depth(q, z) <= 0) draw(base, q, all); return base; };
  if (opts.stands && out.length) {
    const ks = out.map(z => z.k).sort((a, b) => a - b), k = ks[ks.length >> 1];
    for (let more = true; more;) {
      more = false;
      let best = null;
      for (const [X, Y] of opts.stands) {
        if (out.some(q => Math.hypot(q.x - X, q.y - Y) < 14 * k)) continue;
        const at = { x: X, y: Y }, base = behind(at);
        over = inFront(at);
        const z = fit(X, Y, base, { x: Math.round(X), y: Math.round(Y), k, stands: true, flip: false, pose: poses[0], traits: { feet: 0, eyes: 0, nose: 0, hair: 0 } }, null, k), s = shows(z, base);
        if (opts.trace) opts.trace(JSON.stringify({ X: Math.round(X), Y: Math.round(Y), x: z.x, y: z.y, k, gain: +z.gain.toFixed(1), ...s, traits: z.traits, flip: z.flip, pose: z.pose }));
        over = [];
        if (z.gain < least / 2 || s.share < 0.15 || s.without < 60 || s.with > 0.55 * s.without || out.some(q => Math.hypot(q.x - z.x, q.y - z.y) < 14 * k)) continue;
        if (!best || z.gain > best.gain) best = z;
      }
      if (best) { out.push(best); more = true; }
    }
  }
  // One found at a place in opts.stands is fitted again with those in front of it drawn too.
  const after = i => (out[i].stands ? out.slice(i + 1) : []);
  // The hair of two neighbors there, tried together. The hair of one is on
  // the head of the next, so the wrong one can have it.
  const pairs = () => {
    for (let j = 1; j < out.length; j++) {
      for (let i = 0; i < j; i++) {
        const a = out[i], b = out[j], k = a.k;
        if (!(a.stands || b.stands) || Math.hypot(a.x - b.x, a.y - b.y) > 110 * k) continue;
        const B = { x0: Math.max(0, Math.round(Math.min(a.x, b.x) - 70 * k)), y0: Math.max(0, Math.round(Math.min(a.y, b.y) - 175 * k)), x1: Math.min(W, Math.round(Math.max(a.x, b.x) + 70 * k)), y1: Math.min(H, Math.round(Math.max(a.y, b.y) + 60 * k)) };
        const base = new Float32Array(bg);
        let best = null;
        for (let u = 0; u < 5; u++) {
          for (let v = 0; v < 5; v++) {
            over = out.map((q, n) => (n === i ? { ...a, traits: { ...a.traits, hair: u } } : n === j ? { ...b, traits: { ...b.traits, hair: v } } : q));
            const s = score(null, B, base);
            if (!best || s < best.s) best = { u, v, s };
          }
        }
        over = [];
        a.traits.hair = best.u; b.traits.hair = best.v;
      }
    }
  };
  for (let pass = 0; pass < 2; pass++) {
    out.sort(depth);
    pairs();
    for (let i = 0; i < out.length; i++) {
      const base = new Float32Array(bg);
      for (let j = 0; j < i; j++) draw(base, out[j], all);
      over = after(i);
      out[i] = fit(out[i].x, out[i].y, base, out[i]);
      over = [];
    }
  }
  if (opts.hold !== false) {
    const count = new Map();
    for (const z of out) count.set(z.k, (count.get(z.k) || 0) + 1);
    const [hk] = [...count].sort((a, b) => b[1] - a[1])[0] || [];
    const off = z => Math.abs(z.k / hk - 1) > 0.12;
    if (2 * out.filter(z => !off(z)).length > out.length && out.some(off)) {
      for (const z of out) if (off(z)) z.held = true;
      for (let pass = 0; pass < 2; pass++) {
        out.sort(depth);
        for (let i = 0; i < out.length; i++) {
          const base = new Float32Array(bg);
          for (let j = 0; j < i; j++) draw(base, out[j], all);
          over = after(i);
          out[i] = fit(out[i].x, out[i].y, base, out[i], null, out[i].held ? hk : null);
          over = [];
        }
      }
      out.splice(0, out.length, ...out.filter(z => z.gain >= least));
    }
  }
  // Other feet under the same head. A head is much higher over a spring than
  // over a propeller, so a Zoombini read at the wrong height can have a spring
  // in place of its propeller. The new reading stays only where it explains a
  // tenth more.
  out.sort(depth);
  for (let i = 0; i < out.length; i++) {
    const base = new Float32Array(bg);
    for (let j = 0; j < i; j++) draw(base, out[j], all);
    over = after(i);
    const z = fit(out[i].x, out[i].y, base, out[i], null, out[i].held ? out[i].k : null, true);
    over = [];
    if (z && z.gain > 1.1 * out[i].gain) out[i] = z;
  }
  // Two fits that drifted onto one Zoombini: the one that explains more stays.
  // A fit far larger than the band's middle size is something else of the
  // skin's color, such as Mirror Machine's beam.
  const sizes = out.map(z => z.k).sort((a, b) => a - b), middle = sizes[sizes.length >> 1];
  const kept = [];
  for (const z of [...out].filter(z => z.k <= 1.3 * middle).sort((a, b) => b.gain - a.gain))
    if (!kept.some(q => Math.hypot(q.x - z.x, q.y - z.y) < 20 * Math.min(q.k, z.k))) kept.push(z);
  return kept.sort((a, b) => depth(a, b) || a.x - b.x);
}

/* The pixels of a screenshot, W x H, on a Zoombini as read or its shadow,
   as a Uint8Array of 1 and 0, with two pixels more all around. */
function zbRemakeShotCovered(W, H, zoombinis, parts) {
  const pic = zbRasterNew(W, H), out = new Uint8Array(W * H);
  for (const z of zoombinis) {
    const f = z.traits.feet, t = z.traits;
    for (const n of [`zmb_feet_${f}`, `zmb_feet_${f}_head`, `zmb_feet_${f}_eyes_${t.eyes}`, `zmb_feet_${f}_nose_${t.nose}`, `zmb_feet_${f}_hair_${t.hair}`]) {
      const p = parts.get(z.pose + '/' + n), kx = z.flip ? -z.k : z.k;
      if (p) zbRasterStep(pic, { img: p, src: { x: 0, y: 0, w: p.width, h: p.height }, alpha: 1, blend: 0 }, [kx, 0, 0, z.k, z.x - kx * p.ox, z.y - z.k * p.oy]);
    }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (pic.acc[4 * (y * W + x) + 3] <= 12) continue;
    for (let b = Math.max(0, y - 2); b <= Math.min(H - 1, y + 2); b++) out.fill(1, b * W + Math.max(0, x - 2), b * W + Math.min(W, x + 3));
  }
  return out;
}

/* A screenshot at the scene's proportions. A picture from the web may be
   stretched, and then no one scale puts the scene behind it. Where the scene
   fits badly (over 25), it is compared again with the screenshot's height
   made up to a fifth more or less, and the nearest is kept where it is a
   tenth nearer. Returns { shot, fit, tall }, `tall` the change of the height. */
function zbRemakeShotUnstretch(shot, full, fit) {
  const { gain } = zbRemakeShotBackdrop(shot, full, fit), first = zbRemakeShotMend(shot, full, fit, gain);
  let best = { shot, fit, tall: 1, off: first.off };
  if (first.off <= 25) return best;
  const at = tall => {
    const h = Math.round(shot.height * tall), small = zbRemakeShotShrink(shot, 0, 0, shot.width, shot.height, shot.width, h), rgba = new Uint8ClampedArray(shot.width * h * 4);
    for (let i = 0; i < shot.width * h; i++) { for (let c = 0; c < 3; c++) rgba[4 * i + c] = small.ch[c][i]; rgba[4 * i + 3] = 255; }
    const img = { rgba, width: shot.width, height: h }, f = { ...first, y0: first.y0 + (shot.height - h) * first.scale / 2 };
    const m = zbRemakeShotMend(img, full, f, gain);
    return { shot: img, fit: { x0: m.x0, y0: m.y0, scale: m.scale }, tall, off: m.off };
  };
  for (const step of [0.04, 0.02, 0.01]) {
    const from = best.tall, span = step === 0.04 ? 5 : 1;
    for (let k = -span; k <= span; k++) if (k) { const q = at(from + k * step); if (q.off < best.off) best = q; }
  }
  return best.off < 0.9 * first.off ? best : { shot, fit, tall: 1, off: first.off };
}

/* A screenshot over `most` pixels wide shrunk to that width by averaging,
   since a Zoombini is read as well at that size. Returns { img, f }, f the
   shrinking, so that a fit's scale becomes scale * f. */
function zbRemakeShotSmaller(img, most = 1280) {
  if (img.width <= most) return { img, f: 1 };
  const w = most, h = Math.round(img.height * most / img.width), small = zbRemakeShotShrink(img, 0, 0, img.width, img.height, w, h);
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { rgba[4 * i] = small.ch[0][i]; rgba[4 * i + 1] = small.ch[1][i]; rgba[4 * i + 2] = small.ch[2][i]; rgba[4 * i + 3] = 255; }
  return { img: { rgba, width: w, height: h }, f: img.width / w };
}
