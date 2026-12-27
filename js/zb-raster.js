/* zb-raster.js -- pictures drawn in plain code, the same in every browser
   and in Node: steps of a texture's rectangle through a matrix, as on a
   canvas with drawImage.
   =========================================================================

   The remake's screenshot reader compares a screenshot with scenes and
   Zoombini parts drawn from the game's textures. On a canvas they are
   smoothed as the browser smooths them, and that differs from one browser
   and device to the next. The reading of a crowded group of Zoombinis
   changed with it: a Pixel's Chrome read two of three Zoombinis wrong
   where a Mac's Chrome read them right (20 December 2026). Drawn here, a
   picture is the same everywhere. The arithmetic is only what every
   engine rounds alike (no Math.hypot, Math.log2 or Math.pow).

   A step is { img, src, matrix, alpha, blend }, as page-remake.js builds
   it: img is { rgba, width, height } with straight alpha, src the
   rectangle { x, y, w, h } of img drawn, matrix [a, b, c, d, e, f] from
   that rectangle's pixels (0 to w, 0 to h) to the picture's, alpha the
   step's opacity and blend 1 for added light. A texel is sampled between
   its four nearest (bilinear), from a texture halved once for each time
   the step shrinks it by two (zbRasterLevel), so a scene drawn small is
   not speckled. A pixel on the step's edge is covered by the share of it
   inside them. Colors add up premultiplied by alpha, as on a canvas.

   Pure code. LOAD ORDER: anywhere before page-remake.js. */

/* A picture to draw into, W x H, filled with [r, g, b] or clear. */
function zbRasterNew(W, H, fill) {
  const acc = new Float32Array(W * H * 4);
  if (fill) for (let i = 0; i < acc.length; i += 4) { acc[i] = fill[0]; acc[i + 1] = fill[1]; acc[i + 2] = fill[2]; acc[i + 3] = 255; }
  return { acc, width: W, height: H };
}

/* The picture as { rgba, width, height }, straight alpha, 8 bits. */
function zbRasterPixels(pic) {
  const { acc, width, height } = pic, rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < rgba.length; i += 4) {
    const a = acc[i + 3];
    if (a <= 0) continue;
    const k = 255 / a;
    rgba[i] = Math.round(acc[i] * k); rgba[i + 1] = Math.round(acc[i + 1] * k); rgba[i + 2] = Math.round(acc[i + 2] * k);
    rgba[i + 3] = Math.round(a);
  }
  return { rgba, width, height };
}

/* An image halved n times, premultiplied, { p, width, height }: each texel
   the mean of the four under it. Level 0 is the image itself. The levels
   are kept on the image. */
function zbRasterLevel(img, n) {
  if (!img.zbLevels) img.zbLevels = [];
  if (img.zbLevels[n]) return img.zbLevels[n];
  let W = img.width, H = img.height, read;
  if (n === 1) {
    const s = img.rgba;
    read = o => { const a = s[o + 3]; return [s[o] * a / 255, s[o + 1] * a / 255, s[o + 2] * a / 255, a]; };
  } else {
    const prev = zbRasterLevel(img, n - 1), s = prev.p;
    W = prev.width; H = prev.height;
    read = o => [s[o], s[o + 1], s[o + 2], s[o + 3]];
  }
  const w = Math.max(1, W >> 1), h = Math.max(1, H >> 1), p = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const sx = Math.min(W - 1, 2 * x + dx), sy = Math.min(H - 1, 2 * y + dy), t = read(4 * (sy * W + sx));
      r += t[0]; g += t[1]; b += t[2]; a += t[3];
    }
    const o = 4 * (y * w + x);
    p[o] = r / 4; p[o + 1] = g / 4; p[o + 2] = b / 4; p[o + 3] = a / 4;
  }
  return (img.zbLevels[n] = { p, width: w, height: h });
}

/* Steps drawn into pic through base, a matrix after each step's. */
function zbRasterSteps(pic, steps, base) {
  for (const s of steps) zbRasterStep(pic, s, base ? zbRasterMul(base, s.matrix) : s.matrix);
}
function zbRasterMul(m, n) {
  return [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
}

function zbRasterStep(pic, s, M) {
  const { acc, width: W, height: H } = pic, img = s.img;
  if (!img || !(s.alpha > 0)) return;
  const [a, b, c, d, e, f] = M, det = a * d - b * c;
  if (!(Math.abs(det) > 1e-12)) return;
  const sw = s.src.w, sh = s.src.h;
  // The box in the picture.
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [u, v] of [[0, 0], [sw, 0], [0, sh], [sw, sh]]) {
    const X = a * u + c * v + e, Y = b * u + d * v + f;
    if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y;
  }
  const px0 = Math.max(0, Math.floor(x0) - 1), px1 = Math.min(W - 1, Math.ceil(x1));
  const py0 = Math.max(0, Math.floor(y0) - 1), py1 = Math.min(H - 1, Math.ceil(y1));
  if (px0 > px1 || py0 > py1) return;
  // u and v at a pixel, and their change from one pixel to the next.
  const ua = d / det, ub = -c / det, va = -b / det, vb = a / det;
  const gu = Math.sqrt(ua * ua + ub * ub), gv = Math.sqrt(va * va + vb * vb);
  const stepX = Math.sqrt(ua * ua + va * va), stepY = Math.sqrt(ub * ub + vb * vb);
  let rho = stepX > stepY ? stepX : stepY, n = 0, scale = 1;
  while (rho >= 2 && (img.width >> (n + 1)) >= 1 && (img.height >> (n + 1)) >= 1) { rho /= 2; n++; scale *= 2; }
  let tex, TW, TH, straight = false;
  if (n === 0) { tex = img.rgba; TW = img.width; TH = img.height; straight = true; }
  else { const L = zbRasterLevel(img, n); tex = L.p; TW = L.width; TH = L.height; }
  // The rectangle's texels at this level. Samples stay inside them.
  const tx0 = Math.max(0, Math.floor(s.src.x / scale)), ty0 = Math.max(0, Math.floor(s.src.y / scale));
  const tx1 = Math.min(TW - 1, Math.max(tx0, Math.ceil((s.src.x + sw) / scale) - 1));
  const ty1 = Math.min(TH - 1, Math.max(ty0, Math.ceil((s.src.y + sh) / scale) - 1));
  const alpha = s.alpha, add = s.blend === 1, dim = s.dim ?? 1;
  const t = [0, 0, 0, 0];
  const texel = (x, y, w) => {
    const o = 4 * (y * TW + x);
    if (straight) {
      const al = tex[o + 3] * w, k = al / 255;
      t[0] += tex[o] * k; t[1] += tex[o + 1] * k; t[2] += tex[o + 2] * k; t[3] += al;
    } else {
      t[0] += tex[o] * w; t[1] += tex[o + 1] * w; t[2] += tex[o + 2] * w; t[3] += tex[o + 3] * w;
    }
  };
  for (let py = py0; py <= py1; py++) {
    const Y = py + 0.5 - f;
    for (let px = px0; px <= px1; px++) {
      const X = px + 0.5 - e;
      const u = ua * X + ub * Y, v = va * X + vb * Y;
      // The share of the pixel inside each pair of edges.
      const cu = Math.min(1, u / gu + 0.5) + Math.min(1, (sw - u) / gu + 0.5) - 1;
      if (cu <= 0) continue;
      const cv = Math.min(1, v / gv + 0.5) + Math.min(1, (sh - v) / gv + 0.5) - 1;
      if (cv <= 0) continue;
      const cover = (cu < 1 ? cu : 1) * (cv < 1 ? cv : 1);
      // Bilinear, with texel middles at +0.5.
      const sx = (s.src.x + (u < 0 ? 0 : u > sw ? sw : u)) / scale - 0.5, sy = (s.src.y + (v < 0 ? 0 : v > sh ? sh : v)) / scale - 0.5;
      const ix = Math.floor(sx), iy = Math.floor(sy), fx = sx - ix, fy = sy - iy;
      const xa = ix < tx0 ? tx0 : ix > tx1 ? tx1 : ix, xb = ix + 1 < tx0 ? tx0 : ix + 1 > tx1 ? tx1 : ix + 1;
      const ya = iy < ty0 ? ty0 : iy > ty1 ? ty1 : iy, yb = iy + 1 < ty0 ? ty0 : iy + 1 > ty1 ? ty1 : iy + 1;
      t[0] = t[1] = t[2] = t[3] = 0;
      texel(xa, ya, (1 - fx) * (1 - fy)); texel(xb, ya, fx * (1 - fy));
      texel(xa, yb, (1 - fx) * fy); texel(xb, yb, fx * fy);
      if (dim !== 1) { t[0] *= dim; t[1] *= dim; t[2] *= dim; }
      const k = alpha * cover, sa = t[3] * k;
      if (sa <= 0) continue;
      const o = 4 * (py * W + px);
      if (add) {
        acc[o] = Math.min(255, acc[o] + t[0] * k); acc[o + 1] = Math.min(255, acc[o + 1] + t[1] * k);
        acc[o + 2] = Math.min(255, acc[o + 2] + t[2] * k); acc[o + 3] = Math.min(255, acc[o + 3] + sa);
      } else {
        const keep = 1 - sa / 255;
        acc[o] = t[0] * k + acc[o] * keep; acc[o + 1] = t[1] * k + acc[o + 1] * keep;
        acc[o + 2] = t[2] * k + acc[o + 2] * keep; acc[o + 3] = sa + acc[o + 3] * keep;
      }
    }
  }
}
