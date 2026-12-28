/* zb-shot.js -- a screenshot of the game read back: the 640 x 480 frame
   it shows, the place, and each Zoombini by its traits.
   =========================================================================
   Needs zb-mohawk.js, zb-bitmap.js, zb-script.js, zb-feature.js,
   zb-journey.js, zb-snoid.js, zb-puzzle.js and the puzzles' files.

   The game is in 256 colors, with sprites copied pixel for pixel. So a
   screenshot of the screen (not a photo of one) has the exact colors of
   the place's palette. In the Windows programs each color is brightened
   (zbWindowsPalette) and through a video card's 6 bits a component. In
   the Mac program the colors are as stored. So colors here are compared as 6
   bits a component (zbShotKey), and each palette is tried both ways.

   A screenshot may be the frame enlarged, as an emulator or a browser
   shows it, by a factor that need not be whole, with each pixel copied and
   none blended. Then each line of the screenshot repeats one of the
   frame's, and the lines that differ from the one before mark the
   start of a frame line. zbShotUnscale fits the scale and the start of each
   axis to those marks and reads the frame back.

   A Zoombini is five sprites of ZOOMBINI tBMP 3000, one a part (zb-snoid.js).
   zbShotFindParts is a search of every pose of every part where the screenshot
   differs from the place's picture. zbShotBestParts is the choice of the fits that
   explain the frame, and zbShotGroup groups them by where they put the
   Zoombini's origin. A sprite's registration point is where the origin
   falls when the Zoombini stands, and nearly so in its other poses.

   A screenshot enlarged or shrunk with smoothing, as a browser or a forum
   shows a picture, has colors between the palette's and no repeated lines
   (zbShotSmoothed). zbShotSmoothRead is a comparison of it in color with each place's
   picture at every scale and offset, coarse to fine (zbShotSmoothAlign),
   samples the frame back at each frame pixel (zbShotSmoothFrame), and
   fits the blur the smoothing left (zbShotBlurFit). A single part is too
   blurred to read there, so zbShotSmoothZoombinis draws whole Zoombinis
   in the poses in the scripts (zbShotPoses), blurred the same way, and
   chooses the traits whose drawing fits.
*/

const ZB_SHOT_W = 640, ZB_SHOT_H = 480;

/* A color as a VGA shows it, 6 bits a component, as one number. */
function zbShotKey(r, g, b) { return ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2); }

/* A palette's 256 colors as keys, as stored or as Windows shows them. */
function zbShotPaletteKeys(pal, windows) {
  const p = windows ? zbWindowsPalette(pal) : pal;
  return Int32Array.from(p, c => zbShotKey(c[0], c[1], c[2]));
}

/* One axis of an enlarged frame: `differs[j]` is 1 where line j of the
   screenshot differs from line j - 1. The screenshot's line j shows the
   frame's line floor((j + phase) / scale), counted from the first line it
   shows. A miss is a line that differs inside one frame line, which a clean
   enlargement never has. Two frame lines alike start a frame line on a line
   that does not differ, which happens, but seldom. The best fit has the
   fewest of the two together. Two frame lines alike make the runs fewer, so the
   screenshot's length over its runs is a little over the scale, and the
   search starts there. Returns { scale, phase, lines, misses, alike }. */
function zbShotFitAxis(differs) {
  const n = differs.length;
  let runs = 1;
  for (let j = 1; j < n; j++) runs += differs[j];
  let best = null;
  const score = (s, ph) => {
    let misses = 0, alike = 0, prev = Math.floor(ph / s + 1e-9);
    for (let j = 1; j < n; j++) {
      const src = Math.floor((j + ph) / s + 1e-9);
      if (src === prev) { if (differs[j]) misses++; }
      else if (!differs[j]) alike++;
      if (best && misses + alike > best.misses + best.alike) return null;
      prev = src;
    }
    return { scale: s, phase: ph, misses, alike };
  };
  const better = r => r && (!best || r.misses + r.alike < best.misses + best.alike);
  const search = (from, to, step, phaseStep) => {
    for (let s = Math.max(1, from); s <= to; s += step) {
      for (let ph = 0; ph < s; ph += phaseStep) {
        const r = score(s, ph);
        if (better(r)) best = r;
      }
    }
  };
  const top = n / runs;
  best = score(1, 0);
  search(top * 0.97, top * 1.003, 0.0002, 1 / 16);
  search(best.scale - 0.0003, best.scale + 0.0003, 0.00001, 1 / 64);
  best.lines = Math.floor((n - 1 + best.phase) / best.scale + 1e-9) + 1;
  return best;
}

/* The part of the frame a screenshot shows: `rgba` its pixels, `width` x
   `height`. Returns { width, height, keys, scaleX, scaleY, misses } with
   `keys` the frame's colors in zbShotKey's form, `width` x `height` of
   them, and `misses` the lines off the fit (0 or nearly for a clean
   enlargement). Where that part lies in the frame is zbShotAlign's to find. */
function zbShotUnscale(rgba, width, height) {
  const key = i => zbShotKey(rgba[4 * i], rgba[4 * i + 1], rgba[4 * i + 2]);
  const colDiff = new Uint8Array(width), rowDiff = new Uint8Array(height);
  for (let x = 1; x < width; x++) {
    for (let y = 0; y < height; y++) if (key(y * width + x) !== key(y * width + x - 1)) { colDiff[x] = 1; break; }
  }
  for (let y = 1; y < height; y++) {
    for (let x = 0; x < width; x++) if (key(y * width + x) !== key((y - 1) * width + x)) { rowDiff[y] = 1; break; }
  }
  const fx = zbShotFitAxis(colDiff), fy = zbShotFitAxis(rowDiff);
  const w = fx.lines, h = fy.lines, keys = new Int32Array(w * h);
  for (let y = 0; y < height; y++) {
    const sy = Math.floor((y + fy.phase) / fy.scale + 1e-9);
    for (let x = 0; x < width; x++) keys[sy * w + Math.floor((x + fx.phase) / fx.scale + 1e-9)] = key(y * width + x);
  }
  return { width: w, height: h, keys, scaleX: fx.scale, scaleY: fy.scale, misses: fx.misses + fy.misses };
}

/* Where the part a screenshot shows lies on a place's picture: `picture`
   640 x 480 indices, `palKeys` zbShotPaletteKeys's. Every offset with
   the part inside the frame is tried on a sparse sample of pixels,
   the best few on a closer one, and the best of those in full. Returns { dx, dy, fit, keys }: `fit` the share of the
   part's pixels that are the picture's, `keys` the 640 x 480 frame with
   -1 where the screenshot does not show it. */
function zbShotAlign(shot, picture, palKeys) {
  const W = ZB_SHOT_W, H = ZB_SHOT_H, w = Math.min(shot.width, W), h = Math.min(shot.height, H);
  const fit = (dx, dy, step) => {
    let n = 0, same = 0;
    for (let y = 0; y < h; y += step) {
      for (let x = (y * 3) % step; x < w; x += step) {
        n++;
        if (shot.keys[y * shot.width + x] === palKeys[picture[(y + dy) * W + x + dx]]) same++;
      }
    }
    return n ? same / n : 0;
  };
  /* every offset on a sparse sample, then the best few on a closer one */
  const offsets = [];
  const sparse = Math.max(7, Math.floor(Math.sqrt(w * h / 400)));
  for (let dy = 0; dy <= H - h; dy++) for (let dx = 0; dx <= W - w; dx++) offsets.push({ dx, dy, fit: fit(dx, dy, sparse) });
  offsets.sort((a, b) => b.fit - a.fit);
  let best = { dx: 0, dy: 0, fit: -1 };
  for (const o of offsets.slice(0, 16)) {
    const f = fit(o.dx, o.dy, 7);
    if (f > best.fit) best = { dx: o.dx, dy: o.dy, fit: f };
  }
  const keys = new Int32Array(W * H).fill(-1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) keys[(y + best.dy) * W + x + best.dx] = shot.keys[y * shot.width + x];
  return { dx: best.dx, dy: best.dy, fit: fit(best.dx, best.dy, 1), keys };
}

/* The parts of a place's frame that a reading leaves out, as [left, top,
   right, bottom]. Zoombini Isle has the builder at the left, with its 20 part
   buttons, big Zoombini, name and dice, and three buttons at the right.
   The boxes surround the hotspots' (ZOOMBINI.EXE 0xc4800 to 0xc4ba8).
   The band stands in neither (ZB_WAITING.PICKER). */
const ZB_SHOT_LEFT_OUT = { PICKER: [[0, 300, 290, 480], [597, 362, 640, 480]] };
/* `leave(i)` for each pixel of the frame in those parts. */
function zbShotLeaveOut(place, leave) {
  for (const [x0, y0, x1, y1] of ZB_SHOT_LEFT_OUT[place] || []) {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) leave(y * ZB_SHOT_W + x);
  }
}

/* Which pixels differ from the picture: 1 where the frame shows something
   over it. */
function zbShotForeground(keys, picture, palKeys) {
  const fg = new Uint8Array(keys.length);
  for (let i = 0; i < keys.length; i++) fg[i] = keys[i] >= 0 && keys[i] !== palKeys[picture[i]] ? 1 : 0;
  return fg;
}

/* Every sprite of a Zoombini's parts: [{ part, value, pose, facing, frame }]. */
function zbShotPartSprites(blocks = ZB_SNOID_BLOCKS) {
  const out = [];
  for (const part of ['body', 'hair', 'eyes', 'nose', 'feet']) {
    const values = part === 'body' ? [1] : [1, 2, 3, 4, 5];
    for (const value of values) {
      const v = part === 'body' ? 0 : value - 1;
      for (let pose = 1; pose <= blocks[part].poses[v]; pose++) {
        for (const facing of [0, 1]) out.push({ part, value, pose, facing, frame: zbSnoidFrame(part, value, pose, facing, blocks) });
      }
    }
  }
  if (blocks.tumble) for (const s of zbShotPartSprites(blocks.tumble)) out.push({ ...s, pose: s.pose + ZB_SNOID_TUMBLING, frame: blocks.tumbleAt + s.frame });
  return out;
}

/* The sheet a place's Zoombinis are read with: the standing Zoombini's,
   and the tumbling one's with it where a snoid script of the place has
   the tumble (layout 2). */
const ZB_SHOT_TUMBLES = new WeakMap();
function zbShotSheet(archives, place) {
  const zoombini = archives.get('ZOOMBINI'), arc = archives.get(place);
  if (!arc) return zbSnoidSheet(zoombini);
  if (!ZB_SHOT_TUMBLES.has(arc)) {
    const ticks = new Map();
    for (const { id } of arc.list('SCRS')) {
      const script = parseScript(arc.get('SCRS', id), 'SCRS');
      if (script.layout !== 2) continue;
      for (const facing of [0, 1]) {
        for (const given of zbSnoidTicks(script, facing, place)) {
          const tick = zbShotTumble(given);
          if (!tick) continue;
          const { x, y } = tick.records[0], records = tick.records.map(r => ({ shape: r.shape, x: r.x - x, y: r.y - y }));
          ticks.set(JSON.stringify([records, tick.facing]), { records, layout: 2, facing: tick.facing });
        }
      }
    }
    ZB_SHOT_TUMBLES.set(arc, [...ticks.values()]);
  }
  const tumbles = ZB_SHOT_TUMBLES.get(arc);
  return tumbles.length ? { ...zbSnoidBothSheets(zoombini), tumbles } : zbSnoidSheet(zoombini);
}
/* A tick of the tumble without its dust and stars, at zbSnoidBothSheets's
   poses, or null for one that draws no Zoombini. */
function zbShotTumble(tick) {
  if (tick.layout !== 2) return null;
  const parts = zbSnoidParts(tick, true).filter(p => p.part !== 'effect');
  return parts.length === 5 ? { ...tick, records: parts.map(p => ({ shape: p.shape + ZB_SNOID_TUMBLING, x: p.x, y: p.y })) } : null;
}

/* How a sprite placed with its top left at (x0, y0) fits the frame:
   { matched, known, pixels }, `known` the sprite's pixels the screenshot
   shows and `matched` those of them the same. `pts` is zbShotPoints's. */
function zbShotPoints(f, palKeys) {
  const pts = [];
  for (let y = 0; y < f.height; y++) {
    for (let x = 0; x < f.width; x++) {
      const v = f.pixels[y * f.width + x];
      if (v) pts.push(x, y, palKeys[v]);
    }
  }
  return pts;
}
function zbShotSpriteFit(keys, pts, x0, y0) {
  let matched = 0, known = 0;
  for (let p = 0; p < pts.length; p += 3) {
    const x = x0 + pts[p], y = y0 + pts[p + 1];
    if (x < 0 || y < 0 || x >= ZB_SHOT_W || y >= ZB_SHOT_H) continue;
    const k = keys[y * ZB_SHOT_W + x];
    if (k < 0) continue;
    known++;
    if (k === pts[p + 2]) matched++;
  }
  return { matched, known, pixels: pts.length / 3 };
}

/* Where each sprite of the parts fits the frame. A sprite fits where the
   screenshot shows at least half of it, at least `share` of what it shows
   is the frame's, at least 12 pixels, and it covers some pixel that
   differs from the picture. Returns [{ part, value, pose, facing, frame,
   x, y, ox, oy, matched, known, pixels }]: (x, y) its top left, (ox, oy)
   the Zoombini's origin it gives. */
function zbShotFindParts(keys, fg, sheet, palKeys, share = 0.6) {
  const W = ZB_SHOT_W, H = ZB_SHOT_H;
  /* the foreground's pixels by color, to start each search from */
  const byKey = new Map();
  for (let i = 0; i < keys.length; i++) {
    if (!fg[i]) continue;
    if (!byKey.has(keys[i])) byKey.set(keys[i], []);
    byKey.get(keys[i]).push(i);
  }
  const found = [];
  for (const s of zbShotPartSprites(sheet.blocks)) {
    const f = sheet.frames[s.frame], pts = zbShotPoints(f, palKeys), n = pts.length / 3;
    if (n < 6) continue;
    /* anchors: the sprite's pixels of the rarest colors in the foreground,
       one from each third of it, so that a sprite partly covered is still
       found from one of them */
    const anchors = [];
    for (let third = 0; third < 3; third++) {
      let bestK = -1, bestCount = Infinity;
      for (let k = Math.floor(third * n / 3); k < Math.floor((third + 1) * n / 3); k++) {
        const c = (byKey.get(pts[3 * k + 2]) || []).length;
        if (c && c < bestCount) { bestCount = c; bestK = k; }
      }
      if (bestK >= 0) anchors.push(bestK);
    }
    const tried = new Set();
    for (const k of anchors) {
      const ax = pts[3 * k], ay = pts[3 * k + 1];
      for (const i of byKey.get(pts[3 * k + 2]) || []) {
        const x0 = (i % W) - ax, y0 = Math.floor(i / W) - ay;
        if (x0 + f.width <= 0 || y0 + f.height <= 0 || x0 >= W || y0 >= H) continue;
        const at = (y0 + 1024) * 4096 + (x0 + 1024);
        if (tried.has(at)) continue;
        tried.add(at);
        const fit = zbShotSpriteFit(keys, pts, x0, y0);
        if (fit.known * 2 < n || fit.matched < share * fit.known || fit.matched < 12) continue;
        found.push({ ...s, x: x0, y: y0, ox: x0 + sheet.xs[s.frame + 1], oy: y0 + sheet.ys[s.frame + 1], ...fit });
      }
    }
  }
  return found;
}

/* The fits that explain the frame, taken greedily: the fit that matches
   the most pixels first, then each fit that shows at least 12 pixels, and
   at least half of those it matches, that no fit before it showed. A
   second pose that fits the same part a few pixels off shows mostly what
   the first showed, and so drops out. */
function zbShotBestParts(found, keys, sheet, palKeys) {
  const sorted = found.slice().sort((a, b) => b.matched - a.matched || (a.known - a.matched) - (b.known - b.matched));
  const shown = new Uint8Array(keys.length), pts = new Map(), best = [];
  for (const d of sorted) {
    if (!pts.has(d.frame)) pts.set(d.frame, zbShotPoints(sheet.frames[d.frame], palKeys));
    const p = pts.get(d.frame), mine = [];
    for (let i = 0; i < p.length; i += 3) {
      const x = d.x + p[i], y = d.y + p[i + 1];
      if (x < 0 || y < 0 || x >= ZB_SHOT_W || y >= ZB_SHOT_H) continue;
      const o = y * ZB_SHOT_W + x;
      if (keys[o] === p[i + 2] && !shown[o]) mine.push(o);
    }
    if (mine.length < 12 || mine.length * 2 < d.matched) continue;
    for (const o of mine) shown[o] = 1;
    best.push(d);
  }
  return best;
}

/* Parts grouped into Zoombinis by the origin they give: [{ x, y, parts:
   { body, hair, eyes, nose, feet }, traits: { hair, eyes, nose, feet }
   (null where that part was not found) }], from the top of the screen
   down. A group of fewer than three parts is a chance fit of a small
   sprite, which this drops. In a tumble the parts are nearly at one
   origin, and such a group has `tumbling` and `facing` and any number of
   parts. It is read later, in zbShotTumblers. */
function zbShotGroup(parts, radius = 6) {
  const order = ['body', 'hair', 'eyes', 'feet', 'nose'];
  const sorted = parts.slice().sort((a, b) => order.indexOf(a.part) - order.indexOf(b.part) || b.matched - a.matched);
  const groups = [];
  for (const p of sorted) {
    let best = null, bestD = Infinity;
    const tumbling = p.pose > ZB_SNOID_TUMBLING;
    for (const g of groups) {
      if (g.parts[p.part] || !!g.tumbling !== tumbling) continue;
      const d = Math.hypot(g.x - p.ox, g.y - p.oy);
      if (tumbling && (d > 4 || g.facing !== p.facing)) continue;
      if (d <= radius && d < bestD) { best = g; bestD = d; }
    }
    if (best) best.parts[p.part] = p;
    else if (tumbling || p.part === 'body' || p.part === 'hair') groups.push({ x: p.ox, y: p.oy, parts: { [p.part]: p }, ...(tumbling ? { tumbling, facing: p.facing } : {}) });
  }
  const kept = groups.filter(g => g.tumbling || Object.keys(g.parts).length >= 3);
  for (const g of kept) {
    g.traits = {};
    for (const k of ZB_SHOT_TRAITS) g.traits[k] = g.parts[k] ? g.parts[k].value : null;
  }
  return kept.sort((a, b) => a.y - b.y || a.x - b.x);
}
const ZB_SHOT_TRAITS = ['hair', 'eyes', 'nose', 'feet'];

/* The tumbling Zoombinis among the groups, read on the whole Zoombini. Each
   group is drawn in every tick of the place's tumbles that has the pose of
   some part found, within 4 pixels of the group's origin. The traits are
   chosen one at a time, and the tick, place and traits that match the most
   pixels are kept. One that matches under 60% of what the screenshot shows
   of it is dropped, or under 80% where fewer than three parts were found.
   So is one of fewer than three parts within 12 pixels of another group. A
   trait is read by the pixels in which its best value's drawing and another
   value's differ. The best must match at least 6 of them and at least twice
   as many as the other, for each other value. So a closed eye, or hair past
   the edge of the screen, may be unread. Changes `groups` in place. */
function zbShotTumblers(keys, groups, sheet, palKeys) {
  const W = ZB_SHOT_W, H = ZB_SHOT_H, drawn = new Map();
  const image = (z, t) => {
    const id = zbZoombiniId(z) * 1024 + t;
    if (!drawn.has(id)) drawn.set(id, zbSnoidCompose(sheet, zbSnoidPlacements(sheet, z, sheet.tumbles[t])));
    return drawn.get(id);
  };
  const fit = (z, t, X, Y) => {
    const img = image(z, t);
    let matched = 0, known = 0;
    for (let y = 0; y < img.height; y++) {
      for (let x = 0; x < img.width; x++) {
        const v = img.pixels[y * img.width + x], fx = X + x - img.ox, fy = Y + y - img.oy;
        if (!v || fx < 0 || fy < 0 || fx >= W || fy >= H || keys[fy * W + fx] < 0) continue;
        known++;
        if (keys[fy * W + fx] === palKeys[v]) matched++;
      }
    }
    return { matched, known };
  };
  /* the pixels of `z` drawn that the frame has and `other` lacks */
  const lead = (z, other, t, X, Y) => {
    const a = image(z, t), b = image(other, t);
    let n = 0;
    for (let y = 0; y < a.height; y++) {
      for (let x = 0; x < a.width; x++) {
        const v = a.pixels[y * a.width + x], fx = X + x - a.ox, fy = Y + y - a.oy;
        if (!v || fx < 0 || fy < 0 || fx >= W || fy >= H || keys[fy * W + fx] !== palKeys[v]) continue;
        const bx = x - a.ox + b.ox, by = y - a.oy + b.oy;
        const w = bx < 0 || by < 0 || bx >= b.width || by >= b.height ? 0 : b.pixels[by * b.width + bx];
        if (!w || palKeys[w] !== palKeys[v]) n++;
      }
    }
    return n;
  };
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    if (!g.tumbling) continue;
    let best = null;
    const from = Object.fromEntries(ZB_SHOT_TRAITS.map(k => [k, g.traits[k] || 1]));
    sheet.tumbles.forEach((tick, t) => {
      if (tick.facing !== g.facing || !ZB_LAYER_ORDERS[2].some((part, k) => g.parts[part] && g.parts[part].pose === tick.records[k].shape)) return;
      let c = null;
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          const f = fit(from, t, g.x + dx, g.y + dy);
          if (!c || f.matched > c.matched) c = { z: from, t, x: g.x + dx, y: g.y + dy, ...f };
        }
      }
      for (let pass = 0; pass < 2; pass++) {
        for (const k of ZB_SHOT_TRAITS) {
          for (let v = 1; v <= 5; v++) {
            const z = { ...c.z, [k]: v }, f = fit(z, t, c.x, c.y);
            if (f.matched > c.matched) c = { ...c, z, ...f };
          }
        }
      }
      if (!best || c.matched > best.matched) best = c;
    });
    const few = Object.keys(g.parts).length < 3;
    if (!best || best.matched < (few ? 0.8 : 0.6) * best.known || (few && best.known < 200)
      || groups.some(o => o !== g && (!o.tumbling || o.inferred || Object.keys(o.parts).length > Object.keys(g.parts).length) && Math.hypot(o.x - best.x, o.y - best.y) < 12)) { groups.splice(i, 1); continue; }
    const { z, t, x, y } = best, tick = sheet.tumbles[t], traits = {};
    for (const k of ZB_SHOT_TRAITS) {
      const read = [1, 2, 3, 4, 5].every(v => {
        if (v === z[k]) return true;
        const other = { ...z, [k]: v }, a = lead(z, other, t, x, y);
        return a >= 6 && a >= 2 * lead(other, z, t, x, y);
      });
      traits[k] = read ? z[k] : null;
    }
    const parts = Object.fromEntries(zbSnoidPlacements(sheet, z, tick).map((p, k) => [p.part,
      { part: p.part, value: p.part === 'body' ? 1 : z[p.part], pose: tick.records[k].shape, facing: tick.facing, frame: p.frame, x: x + p.x, y: y + p.y }]));
    groups[i] = { x, y, parts, traits, tumbling: true, facing: tick.facing, inferred: {} };
  }
}

/* A trait whose part is mostly hidden, read from what shows of it: every
   pose of the part placed so that it gives the Zoombini's origin, within
   `slack` pixels. A sprite's pixel the frame shows counts for it, one where
   the frame shows the bare picture counts twice against it, and one under
   something else counts neither way. So does one that a part already
   found shows, since those colors are everywhere in a crowd. Each value
   scores its best pose. The best value is inferred when it matches at
   least 6 pixels and scores at least twice the next. A part with more than
   half its pixels past the screenshot's edge is unread. Sets
   `inferred[part]` = { value, matched, next } on each group, and the
   trait. */
function zbShotInferHidden(keys, fg, groups, sheet, palKeys, slack = 2) {
  const sprites = zbShotPartSprites(sheet.blocks).filter(s => s.part !== 'body');
  const pts = new Map(), points = f => {
    if (!pts.has(f)) pts.set(f, zbShotPoints(sheet.frames[f], palKeys));
    return pts.get(f);
  };
  /* the pixels the parts found show */
  const shown = new Uint8Array(keys.length);
  for (const g of groups) {
    for (const part of Object.values(g.parts)) {
      const p = points(part.frame);
      for (let i = 0; i < p.length; i += 3) {
        const x = part.x + p[i], y = part.y + p[i + 1];
        if (x < 0 || y < 0 || x >= ZB_SHOT_W || y >= ZB_SHOT_H) continue;
        if (keys[y * ZB_SHOT_W + x] === p[i + 2]) shown[y * ZB_SHOT_W + x] = 1;
      }
    }
  }
  /* the part of the frame the screenshot shows, its first and last column and row */
  const edge = [ZB_SHOT_W, ZB_SHOT_H, -1, -1];
  for (let o = 0; o < keys.length; o++) {
    if (keys[o] < 0) continue;
    const x = o % ZB_SHOT_W, y = (o - x) / ZB_SHOT_W;
    if (x < edge[0]) edge[0] = x;
    if (x > edge[2]) edge[2] = x;
    if (y < edge[1]) edge[1] = y;
    edge[3] = y;
  }
  const fit = (p, x0, y0) => {
    let matched = 0, bare = 0, past = 0;
    for (let i = 0; i < p.length; i += 3) {
      const x = x0 + p[i], y = y0 + p[i + 1], o = y * ZB_SHOT_W + x;
      if (x < edge[0] || y < edge[1] || x > edge[2] || y > edge[3]) { past++; continue; }
      if (keys[o] < 0 || shown[o]) continue;
      if (keys[o] === p[i + 2]) matched++;
      else if (!fg[o]) bare++;
    }
    return { matched, score: matched - 2 * bare, past: past > p.length / 6 };
  };
  for (const g of groups) {
    g.inferred = {};
    if (g.tumbling) continue;
    for (const part of ZB_SHOT_TRAITS) {
      if (g.traits[part] != null) continue;
      const scores = Array(6).fill(-Infinity), matches = Array(6).fill(0), past = Array(6).fill(false);
      for (const s of sprites) {
        if (s.part !== part || s.pose > ZB_SNOID_TUMBLING) continue;
        const x0 = g.x - sheet.xs[s.frame + 1], y0 = g.y - sheet.ys[s.frame + 1];
        for (let dy = -slack; dy <= slack; dy++) {
          for (let dx = -slack; dx <= slack; dx++) {
            const f = fit(points(s.frame), x0 + dx, y0 + dy);
            if (f.score > scores[s.value]) { scores[s.value] = f.score; matches[s.value] = f.matched; past[s.value] = f.past; }
          }
        }
      }
      const [first, second] = [1, 2, 3, 4, 5].sort((a, b) => scores[b] - scores[a]);
      if (matches[first] >= 6 && !past[first] && scores[first] >= 2 * Math.max(1, scores[second])) {
        g.inferred[part] = { value: first, matched: matches[first], next: second };
        g.traits[part] = first;
      }
    }
  }
}

/* The Zoombinis let through the Stone Cold Caves, in a screenshot in exact
   colors. Each is half behind the next, so less than half of a part may
   show. That is too little for zbShotFindParts, and the parts of two
   neighbors can also pass for a third Zoombini between them. But they stand
   at known places (`stands`, zbShotStands's). So at each of those, whole
   Zoombinis are compared with the frame, in the poses of zbShotPoses. One is
   read where 80% of what shows of it matches, and at least 40 pixels. What
   shows is without the pixels of `walls`, which are in front of every
   Zoombini, and without those of a Zoombini already read. The one behind it
   may fit once those are gone, so the places are tried again until no more
   are read. A trait is read where its best value matches 6 pixels more than
   any other value. Returns { zoombinis, keys }, `keys` the frame's without
   the pixels of the Zoombinis read. */
function zbShotStanding(given, fg, sheet, palKeys, stands, walls, { poses, families }) {
  const W = ZB_SHOT_W, H = ZB_SHOT_H, keys = given.slice(), left = [], out = [], drawn = new Map();
  for (let o = 0; o < keys.length; o++) if (walls[o]) keys[o] = -1;
  const image = (z, p) => {
    const id = p * 1024 + zbZoombiniId(z);
    if (!drawn.has(id)) {
      const { tick, body } = poses[p];
      drawn.set(id, zbSnoidCompose(sheet, zbSnoidPlacements(sheet, z, { ...tick, records: tick.records.map(r => ({ ...r, x: r.x - body.x, y: r.y - body.y })) })));
    }
    return drawn.get(id);
  };
  const each = (img, X, Y, use) => {
    for (let y = 0; y < img.height; y++) {
      for (let x = 0; x < img.width; x++) {
        const v = img.pixels[y * img.width + x], fx = X + x - img.ox, fy = Y + y - img.oy;
        if (v && fx >= 0 && fy >= 0 && fx < W && fy < H && keys[fy * W + fx] >= 0) use(fy * W + fx, palKeys[v]);
      }
    }
  };
  const fit = (z, p, X, Y) => {
    let matched = 0, known = 0;
    each(image(z, p), X, Y, (o, k) => { known++; if (keys[o] === k) matched++; });
    return { z, p, matched, known };
  };
  for (let i = 0; i < stands.length; i += 2) {
    let other = 0;
    for (let y = stands[i + 1] - 20; y < stands[i + 1] + 20; y++) {
      for (let x = stands[i] - 14; x < stands[i] + 14; x++) if (x >= 0 && y >= 0 && x < W && y < H) other += fg[y * W + x];
    }
    if (other >= 40) left.push([stands[i], stands[i + 1]]);
  }
  const some = { hair: 1, eyes: 1, nose: 1, feet: 1 };
  for (let more = true; more;) {
    more = false;
    for (const at of left.slice()) {
      const [X, Y] = at;
      let best = null;
      const likely = [...families.values()].map(l => [fit(some, l[0], X, Y).matched, l]).sort((a, b) => b[0] - a[0]).slice(0, 24);
      for (const [, list] of likely) {
        let c = fit(some, list[0], X, Y);
        for (let pass = 0; pass < 2; pass++) {
          for (const k of ZB_SHOT_TRAITS) {
            for (let v = 1; v <= 5; v++) { const f = fit({ ...c.z, [k]: v }, c.p, X, Y); if (f.matched > c.matched) c = f; }
          }
          for (const p of list) { const f = fit(c.z, p, X, Y); if (f.matched > c.matched) c = f; }
        }
        if (!best || c.matched > best.matched) best = c;
      }
      if (!best || best.matched < 40 || best.matched < 0.8 * best.known) continue;
      const traits = {};
      for (const k of ZB_SHOT_TRAITS) {
        const clear = [1, 2, 3, 4, 5].every(v => v === best.z[k] || best.matched - fit({ ...best.z, [k]: v }, best.p, X, Y).matched >= 6);
        traits[k] = clear ? best.z[k] : null;
      }
      out.push({ x: X, y: Y, parts: {}, traits, inferred: {} });
      each(image(best.z, best.p), X, Y, (o, k) => { if (keys[o] === k) keys[o] = -1; });
      left.splice(left.indexOf(at), 1);
      more = true;
    }
  }
  return { zoombinis: out, keys: out.length ? keys : given };
}

/* The archives whose pictures a screenshot may show, with a name for each:
   the places, the map (RODMAP, or MAP in the European layout) and the
   passages between places. */
const ZB_SHOT_PLACES = [...ZB_PLACES.map(p => ({ key: p.key, name: p.name })),
  { key: 'RODMAP', name: 'the map' }, { key: 'MAP', name: 'the map' }, { key: 'XFER', name: 'a passage between two places' }];
const ZB_SHOT_PLACE_BY_KEY = new Map(ZB_SHOT_PLACES.map(p => [p.key, p]));

/* The possible pictures of an archive: [{ id, palette }], every tBMP that is
   one 640 x 480 picture with a palette of the same id. Hotel Dimensia has
   one for each of three sizes of hotel and the Mudball Wall two.
   Zoombiniville's panorama is drawn from a sheet, so it has none. */
const ZB_SHOT_PICTURES = new WeakMap();
function zbShotPictures(arc, key) {
  if (!ZB_SHOT_PLACE_BY_KEY.has(key)) return [];
  if (!ZB_SHOT_PICTURES.has(arc)) {
    const out = [];
    for (const r of arc.list('SHPL')) {
      if (!arc.has('tBMP', r.id)) continue;
      const b = decodeBitmapResource(arc.get('tBMP', r.id));
      if (b.frames.length === 1 && b.frames[0].width === ZB_SHOT_W && b.frames[0].height === ZB_SHOT_H) out.push({ id: r.id, palette: r.id });
    }
    ZB_SHOT_PICTURES.set(arc, out);
  }
  return ZB_SHOT_PICTURES.get(arc);
}

/* ---- a smoothed screenshot ------------------------------------------------ */

/* A screenshot enlarged or shrunk with smoothing, or compressed, has colors
   between the palette's, so it has many more colors than a palette has. */
function zbShotSmoothed(rgba) {
  const seen = new Set();
  for (let i = 0; i < rgba.length; i += 4) {
    seen.add(zbShotKey(rgba[i], rgba[i + 1], rgba[i + 2]));
    if (seen.size > 512) return true;
  }
  return false;
}

/* A palette's colors as they are on the screen, [r, g, b] each: brightened
   and through 6 bits a component, as in the Windows programs, or as
   stored. */
function zbShotPaletteRgb(pal, windows) {
  return windows ? zbWindowsPalette(pal).map(c => [0, 1, 2].map(k => ((c[k] >> 2) << 2) | (c[k] >> 6)))
    : pal.map(c => [c[0], c[1], c[2]]);
}

/* A place's picture in color, each pixel the mean of the `f` x `f` frame
   pixels it covers: { w, h, f, rgb }. */
function zbShotLevel(pixels, rgb, f) {
  const W = ZB_SHOT_W, H = ZB_SHOT_H, w = W / f, h = H / f, out = new Float32Array(w * h * 3);
  const r = new Float32Array(256), g = new Float32Array(256), b = new Float32Array(256);
  for (let i = 0; i < 256; i++) { r[i] = rgb[i][0]; g[i] = rgb[i][1]; b[i] = rgb[i][2]; }
  for (let y = 0; y < H; y++) {
    const row = ((y / f) | 0) * w;
    for (let x = 0; x < W; x++) {
      const v = pixels[y * W + x], o = 3 * (row + ((x / f) | 0));
      out[o] += r[v]; out[o + 1] += g[v]; out[o + 2] += b[v];
    }
  }
  const n = f * f;
  for (let i = 0; i < out.length; i++) out[i] /= n;
  return { w, h, f, rgb: out };
}

/* The screenshot's running sums, so that the mean over any box is four
   lookups. */
function zbShotSums(rgba, width, height) {
  const W = width + 1, s = new Float64Array(W * (height + 1) * 3);
  for (let y = 0; y < height; y++) {
    let r = 0, g = 0, b = 0;
    for (let x = 0; x < width; x++) {
      const i = 4 * (y * width + x), o = 3 * ((y + 1) * W + x + 1), u = o - 3 * W;
      r += rgba[i]; g += rgba[i + 1]; b += rgba[i + 2];
      s[o] = s[u] + r; s[o + 1] = s[u + 1] + g; s[o + 2] = s[u + 2] + b;
    }
  }
  return { s, W, width, height };
}

/* The screenshot's mean color in a box of side 2 x `r` around each point.
   When `r` is under 1, it is the color of the pixel at the point. `pts`
   are pixel centers. */
function zbShotPointColors(rgba, sums, pts, r) {
  const n = pts.length / 2, out = new Float32Array(3 * n), { s, W, width, height } = sums;
  for (let i = 0; i < n; i++) {
    if (r < 1) {
      const p = 4 * ((pts[2 * i + 1] - 0.5) * width + pts[2 * i] - 0.5);
      out[3 * i] = rgba[p]; out[3 * i + 1] = rgba[p + 1]; out[3 * i + 2] = rgba[p + 2];
      continue;
    }
    const x0 = Math.max(0, Math.round(pts[2 * i] - r)), x1 = Math.min(width, Math.round(pts[2 * i] + r));
    const y0 = Math.max(0, Math.round(pts[2 * i + 1] - r)), y1 = Math.min(height, Math.round(pts[2 * i + 1] + r));
    const a = 3 * (y0 * W + x0), b = 3 * (y0 * W + x1), c = 3 * (y1 * W + x0), d = 3 * (y1 * W + x1), area = (x1 - x0) * (y1 - y0);
    for (let k = 0; k < 3; k++) out[3 * i + k] = (s[d + k] - s[b + k] - s[c + k] + s[a + k]) / area;
  }
  return out;
}

/* How far the screenshot's colors at `pts` (`colors`) are from a level of
   the picture, with screenshot pixel (x, y) at frame point (x / sx + dx,
   y / sy + dy): the mean of each point's distance (the sum over red, green
   and blue), each cut off at `clip` so that what stands over the picture
   counts no more than a fixed amount. */
function zbShotError(level, pts, colors, sx, sy, dx, dy, clip, bound = Infinity) {
  const abs = Math.abs;
  const { w, h, f, rgb } = level, n = pts.length / 2, stop = bound * n;
  let e = 0;
  for (let i = 0; i < n; i++) {
    let u = (pts[2 * i] / sx + dx) / f - 0.5, v = (pts[2 * i + 1] / sy + dy) / f - 0.5;
    if (u < 0) u = 0; else if (u > w - 1.001) u = w - 1.001;
    if (v < 0) v = 0; else if (v > h - 1.001) v = h - 1.001;
    const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, o = 3 * (y0 * w + x0), o2 = o + 3 * w;
    let d = 0;
    for (let k = 0; k < 3; k++) {
      const a = rgb[o + k] + (rgb[o + 3 + k] - rgb[o + k]) * fx, b = rgb[o2 + k] + (rgb[o2 + 3 + k] - rgb[o2 + k]) * fx;
      d += abs(a + (b - a) * fy - colors[3 * i + k]);
    }
    e += d < clip ? d : clip;
    if (e > stop) return Infinity;
  }
  return e / n;
}

/* `n` points of the screenshot, pixel centers at least `margin` from its
   edges, the same ones every time. */
function zbShotSamplePoints(width, height, n, margin) {
  let seed = 12345;
  const next = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296;
  const pts = new Float32Array(2 * n), m = Math.min(margin, width / 4, height / 4);
  for (let i = 0; i < n; i++) {
    pts[2 * i] = Math.floor(m + next() * (width - 2 * m)) + 0.5;
    pts[2 * i + 1] = Math.floor(m + next() * (height - 2 * m)) + 0.5;
  }
  return pts;
}

/* Where a smoothed screenshot lies on one place's picture, and at what
   scale: { sx, sy, dx, dy, error }, screenshot pixel (x, y) showing frame
   point (x / sx + dx, y / sy + dy), and `error` zbShotError's at full size.
   There are three sizes in the search. On the picture shrunk 16 times, every
   scale from the one that fits the screenshot in the frame up to 4, 3%
   apart, and every offset 8 frame pixels apart are tried, with the
   screenshot averaged over boxes of the same size. The best 24 go on to
   the picture shrunk 4 times, and the best of those to full size, where
   each of the four numbers moves until no move brings the error down.
   With `start` ({ sx, sy, dx, dy }, from zbShotCut), only the moves at
   full size are made, from there. */
function zbShotSmoothAlign(rgba, sums, width, height, levels, start = null) {
  const abs = Math.abs;
  const fine = zbShotSamplePoints(width, height, 2000, 2);
  const colors = zbShotPointColors(rgba, sums, fine, 0);
  const at = p => zbShotError(levels[1], fine, colors, p.sx, p.sy, p.dx, p.dy, 90);
  const settle = (p, d) => {
    p.error = at(p);
    const steps = { sx: 0.002 * d * p.sx, sy: 0.002 * d * p.sy, dx: d, dy: d };
    for (let round = 0; round < 8; round++) {
      let moved = true;
      while (moved) {
        moved = false;
        for (const k of ['sx', 'sy', 'dx', 'dy']) {
          for (const sign of [1, -1]) {
            const q = { ...p, [k]: p[k] + sign * steps[k] };
            q.error = at(q);
            if (q.error < p.error) { p = q; moved = true; }
          }
        }
      }
      for (const k in steps) steps[k] /= 2;
    }
    return p;
  };
  if (start) return settle({ ...start }, 1);
  const sMin = Math.max(width / ZB_SHOT_W, height / ZB_SHOT_H), sMax = Math.min(4, width / 80, height / 60);
  if (sMax < sMin) return null;
  const pts = zbShotSamplePoints(width, height, 200, 8 * sMax);
  const found = [];
  for (let s = sMin; s <= sMax * 1.0001; s *= 1.03) {
    const colors = zbShotPointColors(rgba, sums, pts, 8 * s);
    const fw = width / s, fh = height / s, xs = [], ys = [];
    for (let d = 0; d < ZB_SHOT_W - fw; d += 8) xs.push(d);
    xs.push(Math.max(0, ZB_SHOT_W - fw));
    for (let d = 0; d < ZB_SHOT_H - fh; d += 8) ys.push(d);
    ys.push(Math.max(0, ZB_SHOT_H - fh));
    let first = { error: Infinity }, second = { error: Infinity };
    for (const dy of ys) {
      for (const dx of xs) {
        const error = zbShotError(levels[16], pts, colors, s, s, dx, dy, 60, second.error);
        if (error < first.error) { second = first; first = { s, dx, dy, error }; }
        else if (error < second.error) second = { s, dx, dy, error };
      }
    }
    for (const c of [first, second]) if (c.error < Infinity) found.push(c);
  }
  found.sort((a, b) => a.error - b.error);
  const distinct = (list, c, ds, dd) => !list.some(o => abs(o.s / c.s - 1) < ds && abs(o.dx - c.dx) < dd && abs(o.dy - c.dy) < dd);
  const starts = [];
  for (const c of found) if (starts.length < 24 && distinct(starts, c, 0.05, 16)) starts.push(c);
  const mids = [];
  for (const c of starts) {
    for (let k = -4; k <= 4; k++) {
      const s = c.s * (1 + k * 0.0075), colors = zbShotPointColors(rgba, sums, pts, 2 * s);
      for (let dy = c.dy - 12; dy <= c.dy + 12; dy += 2) {
        for (let dx = c.dx - 12; dx <= c.dx + 12; dx += 2) mids.push({ s, dx, dy, error: zbShotError(levels[4], pts, colors, s, s, dx, dy, 60) });
      }
    }
  }
  mids.sort((a, b) => a.error - b.error);
  let best = null;
  const tried = [];
  for (const m of mids) {
    if (tried.length >= 3) break;
    if (!distinct(tried, m, 0.01, 4)) continue;
    tried.push(m);
    const p = settle({ sx: m.s, sy: m.s, dx: m.dx, dy: m.dy }, 2);
    if (!best || p.error < best.error) best = p;
  }
  return best;
}

/* A color histogram, 4 bits a component, of `n` colors that `get(i, out)`
   puts in `out`, as shares that sum to 1. */
function zbShotHistogram(n, get) {
  const hist = new Float32Array(4096), c = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    get(i, c);
    hist[((c[0] >> 4) << 8) | ((c[1] >> 4) << 4) | (c[2] >> 4)] += 1 / n;
  }
  return hist;
}

/* The frame as a smoothed screenshot shows it, at the place `a`
   (zbShotSmoothAlign's) found: each frame pixel's center sampled from the
   screenshot, between its pixels, as red, green and blue, 640 x 480 of
   them, NaN where the screenshot does not show the frame. */
function zbShotSmoothFrame(rgba, width, height, a) {
  const frame = new Float32Array(ZB_SHOT_W * ZB_SHOT_H * 3).fill(NaN);
  for (let Y = 0; Y < ZB_SHOT_H; Y++) {
    const v = (Y + 0.5 - a.dy) * a.sy - 0.5;
    if (v < 0 || v > height - 1) continue;
    const y0 = Math.min(Math.floor(v), height - 2), fy = v - y0;
    for (let X = 0; X < ZB_SHOT_W; X++) {
      const u = (X + 0.5 - a.dx) * a.sx - 0.5;
      if (u < 0 || u > width - 1) continue;
      const x0 = Math.min(Math.floor(u), width - 2), fx = u - x0, o = 4 * (y0 * width + x0), o2 = o + 4 * width;
      for (let k = 0; k < 3; k++) {
        const top = rgba[o + k] + (rgba[o + 4 + k] - rgba[o + k]) * fx, bottom = rgba[o2 + k] + (rgba[o2 + 4 + k] - rgba[o2 + k]) * fx;
        frame[3 * (Y * ZB_SHOT_W + X) + k] = top + (bottom - top) * fy;
      }
    }
  }
  return frame;
}

/* The frame as keys (zbShotKey's): each pixel the nearest of the
   palette's colors 10 to 245 within `tolerance` (the sum over red, green
   and blue), or -1 where none is that near or the frame is not shown. */
function zbShotSmoothKeys(frame, rgb, palKeys, tolerance) {
  const abs = Math.abs;
  const keys = new Int32Array(ZB_SHOT_W * ZB_SHOT_H).fill(-1), nearest = new Map();
  for (let i = 0; i < keys.length; i++) {
    if (frame[3 * i] !== frame[3 * i]) continue;
    const c = [Math.round(frame[3 * i]), Math.round(frame[3 * i + 1]), Math.round(frame[3 * i + 2])];
    const at = (c[0] << 16) | (c[1] << 8) | c[2];
    if (!nearest.has(at)) {
      let best = -1, bestD = tolerance + 1;
      for (let j = 10; j < 246; j++) {
        const d = abs(rgb[j][0] - c[0]) + abs(rgb[j][1] - c[1]) + abs(rgb[j][2] - c[2]);
        if (d < bestD) { bestD = d; best = j; }
      }
      nearest.set(at, best);
    }
    const j = nearest.get(at);
    if (j >= 0) keys[i] = palKeys[j];
  }
  return keys;
}

/* The blur the smoothing leaves on the frame, as the share `blur` of a
   pixel's color that spreads to each neighbor across and down (a 3 x 3 kernel
   of [b, 1 - 2b, b] across times the same down), fitted where the frame
   shows the place's picture: the blur from 0 to 0.3 whose picture is
   nearest the frame at the 40th of every 100 points sampled, nearest
   first, since the points under what stands over the picture are the
   farthest. Returns { blur, spread }, `spread` that 40th point's distance. */
function zbShotBlurFit(frame, pixels, rgb) {
  const abs = Math.abs;
  const pts = [];
  for (let Y = 1; Y < ZB_SHOT_H - 1; Y += 3) {
    for (let X = 1; X < ZB_SHOT_W - 1; X += 3) if (!Number.isNaN(frame[3 * (Y * ZB_SHOT_W + X)])) pts.push(Y * ZB_SHOT_W + X);
  }
  let best = null;
  for (let b = 0; b <= 0.3001; b += 0.025) {
    const e = pts.map(i => {
      let d = 0;
      for (let k = 0; k < 3; k++) {
        let v = 0;
        for (let j = -1; j <= 1; j++) for (let x = -1; x <= 1; x++) v += (x ? b : 1 - 2 * b) * (j ? b : 1 - 2 * b) * rgb[pixels[i + j * ZB_SHOT_W + x]][k];
        d += abs(v - frame[3 * i + k]);
      }
      return d;
    }).sort((p, q) => p - q);
    const spread = e.length ? e[Math.floor(0.4 * e.length)] : Infinity;
    if (!best || spread < best.spread) best = { blur: b, spread };
  }
  return best;
}

/* The color each opaque pixel of an indexed image shows once blurred as
   the frame is (zbShotBlurFit's `blur`), where at most `room` of its
   weight would fall on clear pixels and the color those show is unknown:
   [x, y, r, g, b, index, flat] each, `flat` 1 where its 3 x 3 is one
   color. */
function zbShotBlurred(img, rgb, blur, room = 0.13) {
  const { width, height, pixels } = img, out = [];
  const at = (x, y) => x < 0 || y < 0 || x >= width || y >= height ? 0 : pixels[y * width + x];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const v = at(x, y);
      if (!v) continue;
      let r = 0, g = 0, b = 0, clear = 0, flat = 1;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const w = (i ? blur : 1 - 2 * blur) * (j ? blur : 1 - 2 * blur), n = at(x + i, y + j);
          if (n !== v) flat = 0;
          if (!n) { clear += w; continue; }
          r += w * rgb[n][0]; g += w * rgb[n][1]; b += w * rgb[n][2];
        }
      }
      if (clear > room) continue;
      out.push(x, y, r / (1 - clear), g / (1 - clear), b / (1 - clear), v, flat);
    }
  }
  return out;
}

/* Where the frame shows the place's picture: 1 where the frame is within
   `tolerance` of the picture with zbShotBlurFit's blur. */
function zbShotBare(frame, pixels, rgb, blur, tolerance) {
  const abs = Math.abs;
  const bare = new Uint8Array(ZB_SHOT_W * ZB_SHOT_H);
  for (let Y = 1; Y < ZB_SHOT_H - 1; Y++) {
    for (let X = 1; X < ZB_SHOT_W - 1; X++) {
      const i = Y * ZB_SHOT_W + X;
      if (frame[3 * i] !== frame[3 * i]) continue;
      let d = 0;
      for (let k = 0; k < 3; k++) {
        let v = 0;
        for (let j = -1; j <= 1; j++) for (let x = -1; x <= 1; x++) v += (x ? blur : 1 - 2 * blur) * (j ? blur : 1 - 2 * blur) * rgb[pixels[i + j * ZB_SHOT_W + x]][k];
        d += abs(v - frame[3 * i + k]);
      }
      bare[i] = d <= tolerance ? 1 : 0;
    }
  }
  return bare;
}

/* Every pose of a Zoombini in a place, from the ticks of the Zoombini
   snoid scripts in ZOOMBINI and the place's archive. Ticks alike in the
   body, hair and nose (where each is drawn from the body, the layer order
   and the facing) are one `family`, and its poses are every eyes the
   family's ticks draw with every feet they draw. Some scripts are written
   for one kind of feet, and the same pose for other feet is another
   script's. A blink closes the eyes, and wide eyes closed look much like
   sleepy eyes open. Returns { poses, families, grids }: a pose is { tick,
   body, facing, family, from, e, f }, `tick` made with the family's eyes
   e and feet f, `body` the body's record, which a reading places, and
   `from` the script of the family's first tick. A family's grid has its
   poses by eyes, then feet. */
const ZB_SHOT_POSES = new Map();
function zbShotPoses(archives, place) {
  if (ZB_SHOT_POSES.has(place)) return ZB_SHOT_POSES.get(place);
  const groups = new Map();
  for (const name of ['ZOOMBINI', place]) {
    const arc = archives.get(name);
    if (!arc) continue;
    for (const { id } of arc.list('SCRS')) {
      const script = parseScript(arc.get('SCRS', id), 'SCRS');
      if (![0, 1, 2].includes(script.layout)) continue;
      for (const facing of [0, 1]) {
        for (const given of zbSnoidTicks(script, facing, name)) {
          const tick = zbShotTumble(given) || given;
          const parts = zbSnoidParts(tick);
          if (parts.length !== 5) continue;
          const body = parts.find(p => p.part === 'body');
          const where = p => `${p.shape}:${p.x - body.x},${p.y - body.y}`;
          const family = parts.filter(p => p.part !== 'feet' && p.part !== 'eyes').map(p => p.part + where(p)).join(' ')
            + ` ${tick.layout} ${tick.facing}`;
          if (!groups.has(family)) groups.set(family, { tick, parts, body, from: `${name} SCRS ${id}`, eyes: new Map(), feet: new Map() });
          const g = groups.get(family);
          for (const kind of ['eyes', 'feet']) {
            const p = parts.find(q => q.part === kind);
            g[kind].set(where(p), { shape: p.shape, dx: p.x - body.x, dy: p.y - body.y });
          }
        }
      }
    }
  }
  const poses = [], families = new Map(), grids = new Map();
  for (const [family, g] of groups) {
    const at = kind => g.parts.findIndex(p => p.part === kind);
    const eyesAt = at('eyes'), feetAt = at('feet'), bodyRec = g.tick.records[at('body')];
    const grid = [...g.eyes.values()].map((e, ei) => [...g.feet.values()].map((f, fi) => {
      const records = g.tick.records.map((r, k) => k === eyesAt ? { ...r, shape: e.shape, x: bodyRec.x + e.dx, y: bodyRec.y + e.dy }
        : k === feetAt ? { ...r, shape: f.shape, x: bodyRec.x + f.dx, y: bodyRec.y + f.dy } : r);
      poses.push({ tick: { ...g.tick, records }, body: g.body, facing: g.tick.facing, family, from: g.from, e: ei, f: fi });
      return poses.length - 1;
    }));
    grids.set(family, grid);
    families.set(family, grid.flat());
  }
  const out = { poses, families, grids };
  ZB_SHOT_POSES.set(place, out);
  return out;
}

/* The poses to try when a trait changes, from pose `pi`: the eyes or the
   feet each pose its family has for them, the other kept, and for hair
   and nose the pose itself. */
function zbShotPoseChoices(poses, grids, pi, kind) {
  const p = poses[pi], grid = grids.get(p.family);
  if (kind === 'eyes') return grid.map(row => row[p.f]);
  if (kind === 'feet') return grid[p.e];
  return [pi];
}

/* How well each body sprite (`bodies`, zbShotBlurred's points minus the
   registration point) fits with its record at every second pixel off the
   bare picture: a pixel within `tolerance` counts 1 and one over the bare
   picture -2. A place where every fourth point counts under a quarter of
   30 is passed over. Returns { bodyAt, bodyOf }, the best count at each pixel and
   which body gave it. */
function zbShotBodyScan(frame, bare, bodies, tolerance) {
  const W = ZB_SHOT_W, H = ZB_SHOT_H;
  const bodyAt = new Float32Array(W * H).fill(-1e9), bodyOf = new Int16Array(W * H).fill(-1);
  for (let bi = 0; bi < bodies.length; bi++) {
    const b = bodies[bi].pts, n = b.length / 7, bx = new Int16Array(n), by = new Int16Array(n), bc = new Float32Array(3 * n);
    for (let p = 0; p < n; p++) {
      bx[p] = b[7 * p]; by[p] = b[7 * p + 1];
      bc[3 * p] = b[7 * p + 2]; bc[3 * p + 1] = b[7 * p + 3]; bc[3 * p + 2] = b[7 * p + 4];
    }
    for (let Y = 0; Y < H; Y += 2) {
      for (let X = 0; X < W; X += 2) {
        const i = Y * W + X;
        if (bare[i] || frame[3 * i] !== frame[3 * i]) continue;
        if (4 * zbShotBodyCount(frame, bare, bx, by, bc, n, X, Y, tolerance, 4) < 30) continue;
        const v = zbShotBodyCount(frame, bare, bx, by, bc, n, X, Y, tolerance, 1);
        if (v > bodyAt[i]) { bodyAt[i] = v; bodyOf[i] = bi; }
      }
    }
  }
  return { bodyAt, bodyOf };
}
function zbShotBodyCount(frame, bare, bx, by, bc, n, X, Y, tolerance, step) {
  const W = ZB_SHOT_W, H = ZB_SHOT_H, abs = Math.abs;
  let v = 0;
  for (let p = 0; p < n; p += step) {
    const x = X + bx[p], y = Y + by[p];
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const q = y * W + x, o = 3 * q, r = frame[o];
    if (r !== r) continue;
    if (abs(r - bc[3 * p]) + abs(frame[o + 1] - bc[3 * p + 1]) + abs(frame[o + 2] - bc[3 * p + 2]) <= tolerance) v++;
    else if (bare[q]) v -= 2;
  }
  return v;
}

/* The least score at which a tumble is read in a smoothed frame. The least
   of the real ones in the JPEGs of quality 40 scored 56. */
const ZB_SHOT_TUMBLE_LEAST = 50;
/* Zoombinis in a smoothed frame, drawn whole and compared. A candidate is
   a pose (zbShotPoses's), a place for its body's record and four traits.
   Its look is the Zoombini drawn in that pose and blurred as the frame is
   (zbShotBlurred). A pixel of the look within `tolerance` of the frame
   counts for it, unless the frame there shows the bare picture
   (zbShotBare), as a dark outline on a dark floor would. One that is not
   within it counts against it, twice where the frame shows the bare
   picture, and one under a Zoombini already read counts neither way.

   Candidates come from bodies, and from noses, eyes, hair and feet, each
   sprite blurred and fitted where it matches 60% of what shows of it. A
   part found gives its body's place through every family of poses that
   draws it. The best candidates have their traits chosen one at a time:
   a trait's five values are tried, the eyes and feet with each pose the
   family has for them (zbShotPoseChoices). The best of all is read when
   55% of what shows of it counts for it. It then covers what it shows,
   and the rest are tried again, until none is good enough. Then the
   place's standing places (`env.stands`, zbShotStands's) are tried the
   same way with a pixel that shows the bare picture counting nothing, as
   it does where a cave's wall stands in front of a Zoombini. Each
   standing place where no part gave a candidate is a candidate in every
   family. A trait is
   read where its best value beats the next by `margin` pixels and left
   null otherwise. Returns [{ x, y, traits, scores, behind, pose, tick,
   body, facing, matched, missed }]: `behind` whether it was read that
   second way, (x, y) the body's record, which for a
   Zoombini standing is its origin, `scores` each trait's five values'
   scores, `pose` the script, and `tick` and `body` the pose. */
function zbShotSmoothZoombinis(env, tolerance, margin = 4) {
  const abs = Math.abs;
  const { frame, bare, sheet, rgb, palKeys, blur, poses, families, grids } = env, W = ZB_SHOT_W, H = ZB_SHOT_H;
  const looks = new Map();
  const look = (z, pi) => {
    const id = zbZoombiniId(z) * 8192 + pi;
    if (!looks.has(id)) {
      const missing = [], placed = zbSnoidPlacements(sheet, z, poses[pi].tick, missing);
      if (missing.length) { looks.set(id, null); return null; }
      const img = zbSnoidCompose(sheet, placed), ox = img.ox + poses[pi].body.x, oy = img.oy + poses[pi].body.y;
      const blurred = zbShotBlurred(img, rgb, blur), all = [];
      const pts = new Float32Array(blurred.length / 7 * 5);
      for (let p = 0, q = 0; p < blurred.length; p += 7, q += 5) {
        pts[q] = blurred[p] - ox; pts[q + 1] = blurred[p + 1] - oy;
        pts[q + 2] = blurred[p + 2]; pts[q + 3] = blurred[p + 3]; pts[q + 4] = blurred[p + 4];
      }
      for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) if (img.pixels[y * img.width + x]) all.push(x - ox, y - oy);
      if (looks.size > 4000) looks.clear();
      looks.set(id, { pts, all: Int16Array.from(all) });
    }
    return looks.get(id);
  };
  const mask = new Uint8Array(W * H);
  let bareCost = 2;
  const score = (z, pi, x, y) => {
    const l = look(z, pi);
    if (!l) return { matched: 0, missed: 0, value: -1e9 };
    let matched = 0, missed = 0;
    for (let p = 0; p < l.pts.length; p += 5) {
      const X = x + l.pts[p], Y = y + l.pts[p + 1];
      if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      const i = Y * W + X, o = 3 * i;
      if (mask[i] || frame[o] !== frame[o]) continue;
      if (abs(frame[o] - l.pts[p + 2]) + abs(frame[o + 1] - l.pts[p + 3]) + abs(frame[o + 2] - l.pts[p + 4]) <= tolerance) matched += bare[i] ? 0 : 1;
      else missed += bare[i] ? bareCost : 1;
    }
    return { matched, missed, value: matched - missed };
  };
  const descend = (c, passes) => {
    let z = { ...c.z }, pi = c.pi, cur = score(z, pi, c.x, c.y);
    for (let pass = 0; pass < passes; pass++) {
      let moved = false;
      for (const k of ZB_SHOT_TRAITS) {
        for (let v = 1; v <= 5; v++) {
          if (v === z[k]) continue;
          const t = { ...z, [k]: v };
          for (const pj of zbShotPoseChoices(poses, grids, pi, k)) {
            const s = score(t, pj, c.x, c.y);
            if (s.value > cur.value) { z = t; pi = pj; cur = s; moved = true; }
          }
        }
      }
      if (!moved) break;
    }
    return { ...c, z, pi, ...cur };
  };

  /* bodies: each body sprite blurred, at every pixel off the bare picture,
     kept where no place within 3 does better */
  const plain = { hair: 1, eyes: 1, nose: 1, feet: 1 };
  const hyp = new Map();
  const propose = (x, y, pi, z, votes) => {
    const k = `${x},${y},${pi}`;
    if (!hyp.has(k)) hyp.set(k, { x, y, pi, z: { ...plain }, votes: 0 });
    const h = hyp.get(k);
    Object.assign(h.z, z);
    h.votes += votes;
  };
  const bodies = [];
  for (const { part, pose, facing, frame: fr } of zbShotPartSprites(sheet.blocks)) {
    if (part !== 'body') continue;
    const pts = zbShotBlurred(sheet.frames[fr], rgb, blur);
    for (let p = 0; p < pts.length; p += 7) { pts[p] -= sheet.xs[fr + 1]; pts[p + 1] -= sheet.ys[fr + 1]; }
    bodies.push({ pose, facing, pts });
  }
  for (const some of [bodies.filter(b => b.pose < ZB_SNOID_TUMBLING), bodies.filter(b => b.pose > ZB_SNOID_TUMBLING)]) {
    if (!some.length) continue;
    const { bodyAt, bodyOf } = zbShotBodyScan(frame, bare, some, tolerance);
    for (let Y = 0; Y < H; Y += 2) {
      for (let X = 0; X < W; X += 2) {
        const i = Y * W + X, v = bodyAt[i];
        if (v < 40) continue;
        let top = true;
        for (let j = -4; j <= 4 && top; j += 2) {
          for (let k = -4; k <= 4; k += 2) {
            const x = X + k, y = Y + j;
            if ((j || k) && x >= 0 && y >= 0 && x < W && y < H && (bodyAt[y * W + x] > v || (bodyAt[y * W + x] === v && (j < 0 || (j === 0 && k < 0))))) { top = false; break; }
          }
        }
        if (!top) continue;
        const b = some[bodyOf[i]];
        for (const members of families.values()) {
          const p = poses[members[0]];
          if (p.body.shape === b.pose && p.facing === b.facing) propose(X, Y, members[0], {}, v);
        }
      }
    }
  }

  /* the other parts: each sprite blurred, tried where a pixel of its
     rarest flat color shows off the bare picture */
  const keys = zbShotSmoothKeys(frame, rgb, palKeys, 30), byKey = new Map();
  for (let i = 0; i < keys.length; i++) {
    if (keys[i] < 0 || bare[i]) continue;
    if (!byKey.has(keys[i])) byKey.set(keys[i], []);
    byKey.get(keys[i]).push(i);
  }
  /* a part's sprite gives its body's place through each family that
     draws it, once for each place it is drawn at from the body */
  const posesWith = new Map();
  for (const members of families.values()) {
    const seen = new Set();
    for (const pi of members) {
      const p = poses[pi];
      for (const q of zbSnoidParts(p.tick)) {
        if (q.part === 'body') continue;
        const k = `${q.part} ${q.shape} ${p.facing}`, dx = q.x - p.body.x, dy = q.y - p.body.y, once = `${k} ${dx} ${dy}`;
        if (seen.has(once)) continue;
        seen.add(once);
        if (!posesWith.has(k)) posesWith.set(k, []);
        posesWith.get(k).push({ pi: members[0], dx, dy });
      }
    }
  }
  for (const s of zbShotPartSprites(sheet.blocks)) {
    if (s.part === 'body') continue;
    const with_ = posesWith.get(`${s.part} ${s.pose} ${s.facing}`);
    if (!with_) continue;
    const pts = zbShotBlurred(sheet.frames[s.frame], rgb, blur), n = pts.length / 7;
    if (n < 6) continue;
    let anchor = -1, count = Infinity;
    for (let k = 0; k < n; k++) {
      if (!pts[7 * k + 6]) continue;
      const c = (byKey.get(palKeys[pts[7 * k + 5]]) || []).length;
      if (c && c < count) { count = c; anchor = k; }
    }
    if (anchor < 0) continue;
    const tried = new Set();
    for (const i of byKey.get(palKeys[pts[7 * anchor + 5]])) {
      const x0 = (i % W) - pts[7 * anchor], y0 = Math.floor(i / W) - pts[7 * anchor + 1], at = (y0 + 1024) * 4096 + x0 + 1024;
      if (tried.has(at)) continue;
      tried.add(at);
      let matched = 0, known = 0;
      for (let q = 0; q < pts.length; q += 7) {
        const X = x0 + pts[q], Y = y0 + pts[q + 1];
        if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
        const o = 3 * (Y * W + X);
        if (frame[o] !== frame[o]) continue;
        known++;
        if (abs(frame[o] - pts[q + 2]) + abs(frame[o + 1] - pts[q + 3]) + abs(frame[o + 2] - pts[q + 4]) <= tolerance) matched++;
      }
      if (known * 2 < n || matched < 0.6 * known || matched < 10) continue;
      const rx = x0 + sheet.xs[s.frame + 1], ry = y0 + sheet.ys[s.frame + 1];
      for (const { pi, dx, dy } of with_) propose(rx - dx, ry - dy, pi, { [s.part]: s.value }, matched);
    }
  }

  /* the best candidate at each place, the best 80 places at least 4
     apart, and their traits */
  /* the place's standing places where no part gave a candidate, in every
     family */
  const stands = env.stands || [], standing = (x, y) => zbShotPlaceIn(stands, x, y) >= 0;
  const tumbled = pi => poses[pi].body.shape > ZB_SNOID_TUMBLING;
  const near = [...hyp.values()].filter(h => !tumbled(h.pi));
  for (let i = 0; i < stands.length; i += 2) {
    const x = stands[i], y = stands[i + 1];
    if (x < 0 || y < 0 || x >= W || y >= H || frame[3 * (y * W + x)] !== frame[3 * (y * W + x)]) continue;
    if (near.some(h => abs(h.x - x) <= 3 && abs(h.y - y) <= 3)) continue;
    for (const members of families.values()) if (!tumbled(members[0])) propose(x, y, members[0], {}, 0);
  }
  /* the tumbling ones in a list apart, 40 at most, so that they leave the
     standing ones as they are */
  let cands = [];
  for (const [tumbling, most] of [[false, 120], [true, 40]]) {
    const atPlace = new Map(), list = [];
    for (const h of hyp.values()) {
      if (tumbled(h.pi) !== tumbling) continue;
      const s = score(h.z, h.pi, h.x, h.y), k = h.y * W + h.x;
      if (!atPlace.has(k) || s.value > atPlace.get(k).value) atPlace.set(k, { ...h, ...s });
    }
    for (const c of [...atPlace.values()].sort((a, b) => b.value - a.value)) {
      if (list.length >= most) break;
      if (list.some(o => abs(o.x - c.x) <= 3 && abs(o.y - c.y) <= 3)) continue;
      list.push(descend(c, 2));
    }
    cands.push(...list);
  }

  /* read the best, cover it, and try the rest again. A candidate that
     fails is tried again only once another is read, since only what that
     one covers changes its score. The candidates in a tumble come last. The
     parts of one half hidden at a standing place can fit a tumble by
     chance, so it is read first. The standing ones left over keep their
     scores from before the tumbles, with the scenery taken to cover. */
  const read = [], firsts = [...families.values()].map(m => m[0]);
  const tumbles = firsts.filter(tumbled), upright = firsts.filter(pi => !tumbled(pi));
  let version = 0, behind = false, last = false, hidden = false;
  const openCost = bareCost;
  for (;;) {
    for (const o of cands) if (!last || tumbled(o.pi)) Object.assign(o, score(o.z, o.pi, o.x, o.y));
    cands.sort((a, b) => b.value - a.value);
    let at = cands.findIndex(o => o.failed !== version && o.matched >= 40 && tumbled(o.pi) === last && (!behind || standing(o.x, o.y)));
    if (at < 0 && !behind && !last && stands.length) {
      /* everything in the open is read: the standing places again, with
         the scenery taken to cover what shows the bare picture */
      behind = true;
      bareCost = 0;
      version++;
      continue;
    }
    if (at < 0 && !last && tumbles.length) {
      last = true;
      hidden = behind;
      behind = false;
      bareCost = openCost;
      version++;
      continue;
    }
    if (at < 0) break;
    let c = cands[at];
    const body = poses[c.pi].body.shape, facing = poses[c.pi].facing;
    for (const members of families.values()) {
      const pi = members[0];
      if (poses[pi].body.shape !== body || poses[pi].facing !== facing) continue;
      const s = score(c.z, pi, c.x, c.y);
      if (s.value > c.value) c = { ...c, pi, ...s };
    }
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (!dx && !dy) continue;
        const s = score(c.z, c.pi, c.x + dx, c.y + dy);
        if (s.value > c.value) c = { ...c, x: c.x + dx, y: c.y + dy, ...s };
      }
    }
    c = descend(c, 3);
    if (tumbles.length && !standing(c.x, c.y)) {
      /* a dazed Zoombini is upright and may have fit a standing pose
         first. At a standing place this is skipped, since one half hidden
         there fits a dazed pose by chance. Where a tumble fits better, the
         standing poses are tried again from its place and traits, since a
         standing one a pixel out of place fits badly. */
      const nearest = (from, list, reach) => {
        let best = null;
        for (const pi of list) {
          for (let dy = -reach; dy <= reach; dy++) {
            for (let dx = -reach; dx <= reach; dx++) {
              const s = score(from.z, pi, from.x + dx, from.y + dy);
              if (!best || s.value > best.value) best = { ...from, pi, x: from.x + dx, y: from.y + dy, ...s };
            }
          }
        }
        return descend(best, 3);
      };
      const other = tumbled(c.pi) ? c : nearest(c, tumbles, 4);
      if (tumbled(c.pi) || (other.value > c.value && other.value >= ZB_SHOT_TUMBLE_LEAST)) {
        const again = nearest(other, upright, 1);
        c = again.value > other.value ? again : other;
      }
    }
    /* a tumble that fits beside one already read is what that one's
       drawing left uncovered */
    const beside = tumbled(c.pi) && read.some(o => Math.hypot(o.x - c.x, o.y - c.y) <= 16);
    if (c.matched < 60 || beside || (tumbled(c.pi) && c.value < ZB_SHOT_TUMBLE_LEAST) || c.matched < (env.share || 0.55) * (c.matched + c.missed)) {
      cands[at] = { ...c, failed: version };
      continue;
    }
    const traits = {}, scores = {};
    for (const k of ZB_SHOT_TRAITS) {
      scores[k] = [1, 2, 3, 4, 5].map(v => {
        if (v === c.z[k]) return c.value;
        const t = { ...c.z, [k]: v };
        let best = -Infinity;
        for (const pj of zbShotPoseChoices(poses, grids, c.pi, k)) best = Math.max(best, score(t, pj, c.x, c.y).value);
        return best;
      });
      const second = Math.max(...scores[k].filter((v, i) => i + 1 !== c.z[k]));
      traits[k] = c.value - second >= margin ? c.z[k] : null;
    }
    read.push({ x: c.x, y: c.y, traits, scores, behind, z: { ...c.z }, pi: c.pi, pose: poses[c.pi].from, tick: poses[c.pi].tick, body: poses[c.pi].body,
      facing: poses[c.pi].facing, matched: c.matched, missed: c.missed });
    const { all } = look(c.z, c.pi);
    for (let p = 0; p < all.length; p += 2) {
      const X = c.x + all[p], Y = c.y + all[p + 1];
      if (X >= 0 && Y >= 0 && X < W && Y < H) mask[Y * W + X] = 1;
    }
    version++;
    cands = cands.filter((o, i) => i !== at && Math.hypot(o.x - c.x, o.y - c.y) > 6);
  }
  /* where the whole picture is read a second time, the candidates that fit
     under the share but at ZB_SHOT_UNSURE_SHARE or more, the best first and
     each clear of the rest, for that reading to keep or leave out (`unsure`).
     Two ponytailed Zoombinis with their heads turned, over Pizza Pass's
     rocks in a JPEG, fit 0.39 and 0.41. */
  if (env.whole) {
    const weak = cands.filter(o => o.failed != null && !tumbled(o.pi) && o.matched >= 60 && o.matched >= ZB_SHOT_UNSURE_SHARE * (o.matched + o.missed));
    for (const o of weak.sort((a, b) => b.value - a.value)) {
      if (read.some(r => Math.hypot(r.x - o.x, r.y - o.y) <= 6)) continue;
      read.push({ x: o.x, y: o.y, traits: {}, scores: {}, behind: behind || hidden, z: { ...o.z }, pi: o.pi, pose: poses[o.pi].from, tick: poses[o.pi].tick, body: poses[o.pi].body,
        facing: poses[o.pi].facing, matched: o.matched, missed: o.missed, unsure: true });
    }
  }
  read.sort((a, b) => a.y - b.y || a.x - b.x);
  /* the scene for the second reading, with the pixels of the Zoombinis
     read left out of the pieces' fit: a Zoombini in Hotel Dimensia's
     doorway covers most of the open door behind it */
  if (env.whole && env.whole.scene) env.whole = { ...env.whole, pixels: env.whole.scene(mask, read) || env.whole.pixels };
  if (env.whole) zbShotWholeTraits(env, read, env.whole.lead);
  for (const z of read) if (z.body.shape > ZB_SNOID_TUMBLING) z.tumbling = true;
  return read;
}

/* The traits of the Zoombinis read in a compressed frame, read a second
   time on the whole picture. The first reading compares each sprite's
   inner pixels alone and leaves a Zoombini where and in the pose it first
   fit. A JPEG stores brightness closely and color coarsely: a spring's
   yellow stripes come out pale, and against wood the gray of wheels then
   fits them as well. Here the scene is drawn whole for each value of each
   trait: the place's picture with its pieces (`env.whole.pixels`), then
   every Zoombini read from the back (the least y) to the front, with the
   one in question wearing the value in each pose that goes with it. The
   scene and the frame are compared over the box around that Zoombini, in
   brightness at each pixel and in the two color differences averaged over
   each `block` x `block` pixels, at `weight` times the brightness's
   weight, each difference held to `cap`. In a JPEG with 4:2:0 color the
   color is in blocks of 16 x 16 pixels, but over 16 x 16 the color of a
   nose half behind the next Zoombini on the Fleens' branch was lost, and
   its purple read as red. Over 8 x 8 every nose there read right.

   Before that the Zoombini's place within 3 pixels, its pose among every
   family's, and its feet with the pose are settled the same way, three
   times over, since a Zoombini a pixel out of place or in another pose
   fits the wrong part best. One at a standing place (`env.stands`) stays
   there. The feet are tried where the pose draws them and as a standing
   Zoombini's (ZB_SHOT_STANDING_FEET), since one that turns its head as it
   waits has its feet still. Every Zoombini is settled twice, since one
   beside a neighbor still out of place fits worse for the neighbor's error.
   The second time, where more than half are drawn with one body, each is
   held to that body: a band that waits is drawn alike, and one given a
   turned head with its larger cap covered its neighbor's spring.

   The value with the least difference is the trait when it beats the
   next by `lead`, and otherwise the trait is unread. In twelve JPEGs made
   from the screenshots, every right value led by 1,726 or more, and the
   values of Zoombinis whose part is hidden by 1,253 or less. In a GIF the
   lead is 4600, since a palette of the encoder's choice may lack a nose's
   or a spring's color: in seven GIFs of 96 colors the wrong values led by up to 4,537.

   `env.whole` is { colors, pixels, rgb, zRgb, blur, dx, dy }: the frame's
   colors as given, the picture's indices, the palette's colors as the
   capture tinted them, the same for the Zoombinis, the frame's blur where it
   was enlarged or shrunk, and the
   frame's offset in the screenshot, which sets where the blocks lie. It
   sets each Zoombini's place, `traits`, `whole`, the difference by
   value for each trait, and `nearer`, the difference with the Zoombini
   drawn over the difference without it. */
/* A w x h drawing blurred by zbShotBlurFit's 3 x 3 kernel, as red, green,
   blue and cover, 4 a pixel, the colors times the cover. `get(i, c)` puts
   pixel i's four in `c`. Past the edges it goes on as at the edge. */
function zbShotSoft(w, h, blur, get) {
  const a = new Float32Array(4 * w * h), b = new Float32Array(4 * w * h), c = [0, 0, 0, 0], mid = 1 - 2 * blur;
  for (let i = 0; i < w * h; i++) { get(i, c); a.set(c, 4 * i); }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = 4 * (y * w + x), l = x ? o - 4 : o, r = x < w - 1 ? o + 4 : o;
      for (let k = 0; k < 4; k++) b[o + k] = blur * (a[l + k] + a[r + k]) + mid * a[o + k];
    }
  }
  for (let y = 0; y < h; y++) {
    const up = y ? -4 * w : 0, down = y < h - 1 ? 4 * w : 0;
    for (let o = 4 * y * w; o < 4 * (y + 1) * w; o++) a[o] = blur * (b[o + up] + b[o + down]) + mid * b[o];
  }
  return a;
}
/* A standing Zoombini's feet as [pose, x, y], x and y from the body's
   record: the poses in the waiting scripts (ZOOMBINI SCRS 101). */
const ZB_SHOT_STANDING_FEET = [[1, 0, 0], [2, 0, 0], [2, 0, 1], [2, 0, -1], [3, 0, 0], [3, 0, -1]];
/* How much worse than its best pose in any body a Zoombini's best pose in
   the body most are drawn with may fit, for it to be held to that body. */
const ZB_SHOT_HOLD = 1.3;
/* The same where its best pose is in a tumble. In JPEGs of the Allergic
   Cliffs, a dazed Zoombini, upright again under its stars, fit 1.16 times
   worse or more as a standing one. A standing one fit at most 1.10 times
   worse than as a dazed one. */
const ZB_SHOT_HOLD_TUMBLING = 1.13;
/* The least share of what shows for an unsure candidate, and how much
   nearer the frame the scene must come with it drawn, for it to be kept.
   In the JPEGs of Pizza Pass and Mudball Wall, the two Zoombinis there
   came to 0.34 and 0.51 of the difference without them, and the
   candidates where none stands, in those and Mirror Machine's, to 0.79 or
   more. In a JPEG of low quality every Zoombini comes less near, so there
   the bound is 1.15 times the middle one of the Zoombinis read the first
   time, and one over ZB_SHOT_UNSURE is kept only with three traits read. */
const ZB_SHOT_UNSURE_SHARE = 0.3, ZB_SHOT_UNSURE = 0.65;
/* The same for any other candidate, on the second round. In a picture of the
   Lion's Lair from the web, 307 pixels wide, the Zoombinis there came to
   0.93 or less, and those read where none stands to 0.94 or more. In the
   JPEGs at the game's size every Zoombini came to 0.71 or less. In a clearer
   picture the bound is 1.5 times the middle one of the Zoombinis, at least
   0.8. In Mirror Machine's screenshot shrunk to 400 pixels the Zoombinis
   came to 0.5 or less, and the six read where none stands to 0.84 or more. */
const ZB_SHOT_PHANTOM = 0.935;
/* The least share of what shows for one read well the first time, which the
   bound above does not drop. */
const ZB_SHOT_WELL = 0.7;
/* Above this share of the difference left, a trait's lead must be half as
   long again in a frame enlarged or shrunk. In a WebP of Bubblewonder
   Abyss the wrong eyes of a Zoombini in a bubble, at 0.92, led by 1,640.
   At the game's size the longer lead left right traits unread, 16 of them
   in a GIF. */
const ZB_SHOT_FAINT = 0.8;
function zbShotWholeTraits(env, read, lead = 1500, cap = 40, block = 8, weight = 2) {
  const { sheet, poses, grids } = env, { colors, pixels, rgb, dx, dy } = env.whole, W = ZB_SHOT_W, H = ZB_SHOT_H, abs = Math.abs, min = Math.min;
  const images = new Map(), zRgb = env.whole.zRgb || rgb, blur = env.whole.blur || 0;
  /* in a frame enlarged or shrunk, the picture blurred as the frame is,
     and each Zoombini's drawing with its edges mixed into what is behind */
  const picture = blur ? zbShotSoft(W, H, blur, (i, c) => { const p = rgb[pixels[i]]; c[0] = p[0]; c[1] = p[1]; c[2] = p[2]; c[3] = 1; }) : null;
  const soften = img => {
    if (!img || !blur) return img;
    const w = img.width + 2, h = img.height + 2;
    const soft = zbShotSoft(w, h, blur, (i, c) => {
      const x = i % w - 1, y = ((i / w) | 0) - 1, v = x < 0 || y < 0 || x >= img.width || y >= img.height ? 0 : img.pixels[y * img.width + x], p = zRgb[v];
      c[0] = v ? p[0] : 0; c[1] = v ? p[1] : 0; c[2] = v ? p[2] : 0; c[3] = v ? 1 : 0;
    });
    if (images.size > 1500) images.clear();
    return { width: w, height: h, ox: img.ox + 1, oy: img.oy + 1, soft };
  };
  /* `lift` 1 and up draws the feet as a standing Zoombini's are, in the
     pose ZB_SHOT_STANDING_FEET[lift - 1], whatever feet the pose draws */
  const image = (z, pi, lift = 0) => {
    const id = (zbZoombiniId(z) * 8192 + pi) * 64 + lift;
    if (!images.has(id)) {
      let tick = poses[pi].tick;
      if (lift) {
        const at = zbSnoidParts(tick).findIndex(q => q.part === 'feet'), [shape, fx, fy] = ZB_SHOT_STANDING_FEET[lift - 1], b = poses[pi].body;
        tick = { ...tick, records: tick.records.map((r, k) => (k === at ? { ...r, shape, x: b.x + fx, y: b.y + fy } : r)) };
      }
      const missing = [], placed = zbSnoidPlacements(sheet, z, tick, missing);
      const img = missing.length ? null : zbSnoidCompose(sheet, placed);
      const drawn = soften(img && { ...img, ox: img.ox + poses[pi].body.x, oy: img.oy + poses[pi].body.y });
      images.set(id, drawn);
    }
    return images.get(id);
  };
  /* the frame's brightness, and its color differences by block */
  const luma = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b, cb = (r, g, b) => -0.169 * r - 0.331 * g + 0.5 * b, cr = (r, g, b) => 0.5 * r - 0.419 * g - 0.081 * b;
  let uniform = null, visit = 0;
  for (const me of read) {
    const sure = !me.unsure && me.matched >= 300 && me.matched >= ZB_SHOT_WELL * (me.matched + me.missed) && ZB_SHOT_TRAITS.filter(k => me.traits[k]).length >= 3;
    if (sure) me.first = { x: me.x, y: me.y, z: { ...me.z }, pi: me.pi, traits: { ...me.traits }, pose: me.pose, tick: me.tick, body: me.body, facing: me.facing };
  }
  /* the unsure ones after the rest, whose fit sets how near is enough */
  for (const me of [...read.filter(z => !z.unsure), ...read.filter(z => z.unsure), ...read]) {
    /* on the second round, the body most of them are drawn with: a band
       that waits is drawn with one body, and a Zoombini given another, a
       head turned with its larger cap, covers its neighbor wrongly */
    if (visit++ === read.length) {
      const count = new Map(), key = z => `${poses[z.pi].body.shape} ${poses[z.pi].facing}`, kept = read.filter(z => !z.out);
      for (const z of kept) count.set(key(z), (count.get(key(z)) || 0) + 1);
      const top = [...count].sort((a, b) => b[1] - a[1])[0];
      if (top && top[1] * 2 > kept.length) uniform = top[0];
    }
    if (me.out) continue;
    /* the box, widened to whole blocks */
    let x0 = Math.max(0, me.x - 34), y0 = Math.max(0, me.y - 46), x1 = min(W, me.x + 34), y1 = min(H, me.y + 40);
    x0 -= (((x0 - dx) % block) + block) % block; y0 -= (((y0 - dy) % block) + block) % block;
    if (x0 < 0) x0 += block;
    if (y0 < 0) y0 += block;
    const w = x1 - x0, h = y1 - y0;
    if (w < 8 || h < 8) continue;
    const scene = new Float32Array(w * h * 3);
    const draw = (img, X, Y) => {
      const soft = img.soft;
      for (let y = 0; y < img.height; y++) {
        const sy = Y + y - img.oy - y0;
        if (sy < 0 || sy >= h) continue;
        if (soft) {
          for (let x = 0; x < img.width; x++) {
            const i = 4 * (y * img.width + x), a = soft[i + 3], sx = X + x - img.ox - x0;
            if (!a || sx < 0 || sx >= w) continue;
            const o = 3 * (sy * w + sx);
            scene[o] = scene[o] * (1 - a) + soft[i]; scene[o + 1] = scene[o + 1] * (1 - a) + soft[i + 1]; scene[o + 2] = scene[o + 2] * (1 - a) + soft[i + 2];
          }
          continue;
        }
        for (let x = 0; x < img.width; x++) {
          const v = img.pixels[y * img.width + x], sx = X + x - img.ox - x0;
          if (!v || sx < 0 || sx >= w) continue;
          const c = zRgb[v], o = 3 * (sy * w + sx);
          scene[o] = c[0]; scene[o + 1] = c[1]; scene[o + 2] = c[2];
        }
      }
    };
    const lifts = [0, ...ZB_SHOT_STANDING_FEET.map((f, k) => k + 1)];
    /* the scene under this Zoombini, the picture and the Zoombinis behind
       it, drawn once, and the ones in front, drawn over each try */
    const under = new Float32Array(w * h * 3), place = read.indexOf(me);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y0 + y) * W + x0 + x, o = 3 * (y * w + x);
        if (picture) { under[o] = picture[4 * i]; under[o + 1] = picture[4 * i + 1]; under[o + 2] = picture[4 * i + 2]; continue; }
        const c = rgb[pixels[i]];
        under[o] = c[0]; under[o + 1] = c[1]; under[o + 2] = c[2];
      }
    }
    const near = read.filter(other => other !== me && !other.out && abs(other.x - me.x) < 110 && abs(other.y - me.y) < 130);
    const drawOther = other => { const img = image(other.z, other.pi, other.lift || 0); if (img) draw(img, other.x, other.y); };
    scene.set(under);
    for (const other of near) if (read.indexOf(other) < place) drawOther(other);
    under.set(scene);
    const over = near.filter(other => read.indexOf(other) > place);
    const given = new Float32Array(w * h * 3);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const f = 3 * ((y0 + y) * W + x0 + x), o = 3 * (y * w + x);
        if (colors[f] !== colors[f]) { given[o] = NaN; continue; }
        given[o] = luma(colors[f], colors[f + 1], colors[f + 2]); given[o + 1] = cb(colors[f], colors[f + 1], colors[f + 2]); given[o + 2] = cr(colors[f], colors[f + 1], colors[f + 2]);
      }
    }
    /* the difference with the Zoombini drawn as given, or with no Zoombini
       drawn there for a null `z` */
    const differ = (z, pi, lift = me.lift || 0) => {
      const mine = z && image(z, pi, lift);
      if (z && !mine) return Infinity;
      scene.set(under);
      if (mine) draw(mine, me.x, me.y);
      for (const other of over) drawOther(other);
      let total = 0;
      for (let y = 0; y < h; y += block) {
        for (let x = 0; x < w; x += block) {
          let mb = 0, mr = 0, fb = 0, fr = 0, seen = 0;
          for (let j = 0; j < block && y + j < h; j++) {
            for (let i = 0; i < block && x + i < w; i++) {
              const o = 3 * ((y + j) * w + x + i);
              if (given[o] !== given[o]) continue;
              seen++;
              const r = scene[o], g = scene[o + 1], b = scene[o + 2];
              total += min(cap, abs(0.299 * r + 0.587 * g + 0.114 * b - given[o]));
              mb += -0.169 * r - 0.331 * g + 0.5 * b; mr += 0.5 * r - 0.419 * g - 0.081 * b;
              fb += given[o + 1]; fr += given[o + 2];
            }
          }
          if (seen) total += weight * seen * min(cap, (abs(mb - fb) + abs(mr - fr)) / seen);
        }
      }
      return total;
    };
    /* its place and its traits settled in turn, since a Zoombini a pixel
       out of place fits the wrong part best */
    const valuesOf = k => [1, 2, 3, 4, 5].map(v => {
      const t = { ...me.z, [k]: v };
      let least = Infinity, pose = me.pi;
      for (const pj of zbShotPoseChoices(poses, grids, me.pi, k)) { const d = differ(t, pj, k === 'feet' ? 0 : me.lift || 0); if (d < least) { least = d; pose = pj; } }
      if (k === 'feet' && poses[me.pi].body.shape < ZB_SNOID_TUMBLING) for (const up of lifts.slice(1)) { const d = differ(t, me.pi, up); if (d < least) { least = d; pose = me.pi; } }
      return { least, pose };
    });
    const stands = env.stands || [], stand = zbShotPlaceIn(stands, me.x, me.y);
    if (stand >= 0) { me.x = stands[2 * stand]; me.y = stands[2 * stand + 1]; }
    const reach = stand >= 0 ? 0 : 3;
    /* on the second round, one that fits worse than most is tried in every
       tumble up to 6 pixels away, and then with every value of each trait.
       A dazed Zoombini read as a standing one is a few pixels out of place
       and may have the wrong feet. */
    if (visit > read.length && stand < 0 && poses[me.pi].body.shape < ZB_SNOID_TUMBLING) {
      const fits = read.filter(z => !z.out && z.nearer != null).map(z => z.nearer).sort((a, b) => a - b);
      if (me.nearer > 1.1 * fits[fits.length >> 1]) {
        const { x, y } = me, now = differ(me.z, me.pi);
        let to = null, least = Infinity;
        for (const members of env.families.values()) {
          if (poses[members[0]].body.shape < ZB_SNOID_TUMBLING) continue;
          for (let j = -6; j <= 6; j += 2) {
            for (let i = -6; i <= 6; i += 2) {
              me.x = x + i; me.y = y + j;
              const d = differ(me.z, members[0], 0);
              if (d < least) { least = d; to = { x: me.x, y: me.y, pi: members[0], z: { ...me.z }, lift: 0, free: true }; }
            }
          }
        }
        if (to) {
          me.x = to.x; me.y = to.y;
          for (const k of ZB_SHOT_TRAITS) {
            for (let v = 1; v <= 5; v++) {
              const t = { ...to.z, [k]: v }, d = differ(t, to.pi, 0);
              if (d < least) { least = d; to.z = t; }
            }
          }
        }
        Object.assign(me, ZB_SHOT_HOLD_TUMBLING * least < now ? to : { x, y });
      }
    }
    for (let pass = 0; pass < 3; pass++) {
      const at = { x: me.x, y: me.y };
      let least = Infinity, to = at;
      for (let j = -reach; j <= reach; j++) {
        for (let i = -reach; i <= reach; i++) {
          me.x = at.x + i; me.y = at.y + j;
          const d = differ(me.z, me.pi);
          if (d < least) { least = d; to = { x: me.x, y: me.y }; }
        }
      }
      me.x = to.x; me.y = to.y;
      /* and its pose, among every family's */
      /* the best pose in the body most are drawn with, and the best in
         any body. One whose best pose in any body fits far better on any
         pass, as a Zoombini turned on a stone of the Lion's Lair does, is
         not held to that body from then on, since once in the pose and
         place that fit it best the body most are drawn with fits it
         nearly as well. */
      const inUniform = pi => !uniform || `${poses[pi].body.shape} ${poses[pi].facing}` === uniform;
      let pose = me.pi, free = me.pi;
      least = inUniform(me.pi) ? differ(me.z, me.pi) : Infinity;
      let leastFree = differ(me.z, me.pi);
      const upright = poses[me.pi].body.shape < ZB_SNOID_TUMBLING;
      for (const members of env.families.values()) {
        const tumbles = poses[members[0]].body.shape > ZB_SNOID_TUMBLING;
        if (tumbles && stand >= 0) continue;
        for (const pj of zbShotPoseChoices(poses, grids, members[0], 'eyes')) {
          const d = differ(me.z, pj), held = tumbles && upright ? ZB_SHOT_HOLD_TUMBLING * d : d;
          if (inUniform(pj) && d < least) { least = d; pose = pj; }
          if (held < leastFree) { leastFree = held; free = pj; }
        }
      }
      if (uniform && least > (poses[free].body.shape > ZB_SNOID_TUMBLING ? 1 : ZB_SHOT_HOLD) * leastFree) me.free = true;
      me.pi = pose = uniform && !me.free ? pose : free;
      /* the feet with the pose, among the families that draw this body,
         and as a standing Zoombini's: a family draws its feet in its
         poses alone, and a Zoombini that turns its head as it waits
         has its feet still */
      const body = poses[me.pi].body.shape, facing = poses[me.pi].facing;
      let feet = me.z.feet, lift = me.lift || 0;
      least = differ(me.z, me.pi);
      for (const members of env.families.values()) {
        if (poses[members[0]].body.shape !== body || poses[members[0]].facing !== facing) continue;
        for (let v = 1; v <= 5; v++) {
          const t = { ...me.z, feet: v };
          for (const pj of zbShotPoseChoices(poses, grids, members[0], 'feet')) {
            const d = differ(t, pj, 0);
            if (d < least) { least = d; pose = pj; feet = v; lift = 0; }
          }
        }
      }
      /* standing feet, which are the same whatever the pose's feet */
      for (let v = 1; v <= 5; v++) {
        for (let up = 1; up <= ZB_SHOT_STANDING_FEET.length && body < ZB_SNOID_TUMBLING; up++) {
          const d = differ({ ...me.z, feet: v }, pose, up);
          if (d < least) { least = d; feet = v; lift = up; }
        }
      }
      me.lift = lift;
      me.pi = pose;
      me.z.feet = feet;
      for (const k of ZB_SHOT_TRAITS) {
        const by = valuesOf(k), top = by.reduce((a, c) => (c.least < a.least ? c : a));
        me.z[k] = by.indexOf(top) + 1;
        me.pi = top.pose;
      }
    }
    /* an unsure one, settled once, is kept where the scene with it drawn
       comes nearer the frame than without it by ZB_SHOT_UNSURE */
    me.nearer = differ(me.z, me.pi) / differ(null);
    if (me.unsure) {
      me.unsure = false;
      const sure = read.filter(z => z !== me && !z.out && !z.unsure && z.nearer != null).map(z => z.nearer).sort((a, b) => a - b);
      const enough = sure.length < 3 ? ZB_SHOT_UNSURE : Math.max(ZB_SHOT_UNSURE, Math.min(ZB_SHOT_PHANTOM - 0.05, 1.15 * sure[sure.length >> 1]));
      if (me.nearer > enough) { me.out = true; continue; }
      me.weak = me.nearer > ZB_SHOT_UNSURE;
    }
    /* two read of one Zoombini: the one that fits worse goes */
    if (visit > read.length) {
      const twin = read.find(z => z !== me && !z.out && abs(z.x - me.x) <= 5 && abs(z.y - me.y) <= 5);
      if (twin && twin.nearer <= me.nearer) { me.out = true; continue; }
      if (twin) twin.out = true;
    }
    if (visit > read.length) {
      const all = read.filter(z => !z.out && z.nearer != null).map(z => z.nearer).sort((a, b) => a - b);
      if (me.nearer > Math.min(ZB_SHOT_PHANTOM, Math.max(0.8, 1.5 * all[all.length >> 1]))) {
        /* one read well the first time stays as it was read then. In a
           bubble over the Abyss the bubble's colors are over the
           Zoombini and not in the scene. */
        if (me.first) Object.assign(me, me.first, { nearer: me.nearer });
        else me.out = true;
        continue;
      }
    }
    me.whole = {};
    for (const k of ZB_SHOT_TRAITS) {
      const by = [1, 2, 3, 4, 5].map(v => {
        const t = { ...me.z, [k]: v };
        let least = Infinity;
        for (const pj of zbShotPoseChoices(poses, grids, me.pi, k)) least = min(least, differ(t, pj, k === 'feet' ? 0 : me.lift || 0));
        if (k === 'feet' && poses[me.pi].body.shape < ZB_SNOID_TUMBLING) for (const up of lifts.slice(1)) least = min(least, differ(t, me.pi, up));
        return least;
      });
      const least = min(...by), value = by.indexOf(least) + 1, next = min(...by.filter((d, i) => i + 1 !== value));
      me.whole[k] = by;
      me.traits[k] = next - least >= lead * (blur && me.nearer > ZB_SHOT_FAINT ? 1.5 : 1) ? value : null;
      if (me.traits[k]) me.z[k] = value;
    }
    if (visit > read.length && me.weak && ZB_SHOT_TRAITS.filter(k => me.traits[k]).length < 3) { me.out = true; continue; }
    Object.assign(me, { pose: poses[me.pi].from, tick: poses[me.pi].tick, body: poses[me.pi].body, facing: poses[me.pi].facing });
  }
  for (let i = read.length - 1; i >= 0; i--) if (read[i].out) read.splice(i, 1);
  for (const me of read) { delete me.unsure; delete me.weak; delete me.out; delete me.first; }
}

/* A color with its brightness first and its two color differences at
   half weight: [luma, 128 + Cb / 2, 128 + Cr / 2]. A compressed
   screenshot is compared in these, since compression such as a JPEG's
   stores brightness closely and color at half the resolution. */
function zbShotLumaFirst(r, g, b) {
  return [0.299 * r + 0.587 * g + 0.114 * b, 128 + 0.5 * (-0.169 * r - 0.331 * g + 0.5 * b), 128 + 0.5 * (0.5 * r - 0.419 * g - 0.081 * b)];
}

/* Whether a screenshot's color is at half the resolution of its
   brightness, as a JPEG's 4:2:0 color is: the share of the color's change
   over 4 pixels that comes within 1 pixel, against the same for the
   brightness, under ZB_SHOT_HALF_COLOR. A screenshot enlarged with
   smoothing blurs the two alike, and so does one smoothed and then saved
   as a JPEG, whose color error is then no larger than its brightness's.
   The color is stored for blocks of 2 x 2 pixels, and a frame cut out of a
   larger picture may start in the middle of one. So the pixels are taken
   two apart from each of the four starts, and the least share counts.
   The twelve JPEGs made from the screenshots came to 0.42 to 0.62, and
   the screenshots that are not JPEGs to 0.75 (the Reddit caves), 1.00 to
   1.05 and 1.5 (the Abyss at 2.25). */
const ZB_SHOT_HALF_COLOR = 0.68;
function zbShotHalfColor(rgba, width, height) {
  return [[0, 0], [1, 0], [0, 1], [1, 1]].some(([x0, y0]) => zbShotColorShare(rgba, width, height, x0, y0) < ZB_SHOT_HALF_COLOR);
}
function zbShotColorShare(rgba, width, height, x0, y0) {
  const near = [0, 0], far = [0, 0], at = i => {
    const r = rgba[4 * i], g = rgba[4 * i + 1], b = rgba[4 * i + 2];
    return [0.299 * r + 0.587 * g + 0.114 * b, -0.169 * r - 0.331 * g + 0.5 * b, 0.5 * r - 0.419 * g - 0.081 * b];
  };
  for (let y = y0; y < height - 4; y += 2) {
    for (let x = x0; x < width - 4; x += 2) {
      const i = y * width + x, c = at(i);
      for (const [k, s] of [[1, 4], [width, 4 * width]]) {
        const n = at(i + k), f = at(i + s);
        near[0] += Math.abs(n[0] - c[0]); far[0] += Math.abs(f[0] - c[0]);
        near[1] += Math.abs(n[1] - c[1]) + Math.abs(n[2] - c[2]); far[1] += Math.abs(f[1] - c[1]) + Math.abs(f[2] - c[2]);
      }
    }
  }
  if (!far[0] || !far[1] || !near[0]) return Infinity;
  return (near[1] / far[1]) / (near[0] / far[0]);
}

/* Whether a frame's colors are a compressed picture's: over a sample of
   its pixels, the middle error in color against the place's picture is
   more than 1.8 times the middle error in brightness. A frame enlarged
   with smoothing errs alike in both. */
function zbShotCompressed(frame, pixels, rgb) {
  const luma = [], chroma = [];
  for (let i = 0; i < ZB_SHOT_W * ZB_SHOT_H; i += 37) {
    const o = 3 * i;
    if (frame[o] !== frame[o]) continue;
    const c = rgb[pixels[i]], r = frame[o] - c[0], g = frame[o + 1] - c[1], b = frame[o + 2] - c[2];
    luma.push(Math.abs(0.299 * r + 0.587 * g + 0.114 * b));
    chroma.push(Math.abs(-0.169 * r - 0.331 * g + 0.5 * b) + Math.abs(0.5 * r - 0.419 * g - 0.081 * b));
  }
  if (luma.length < 100) return false;
  const middle = list => list.sort((x, y) => x - y)[list.length >> 1];
  const l = middle(luma), c = middle(chroma);
  return c > 2 && c > 1.8 * l;
}

/* A smoothed screenshot read: where it lies among the places' pictures
   and the Zoombinis in it. The four pictures, in either coloring, whose
   colors are most like the screenshot's (zbShotHistogram, the picture
   shrunk 4 times to smooth it too) are each searched (zbShotSmoothAlign),
   and the one with the least error is taken. Returns { shot, place,
   picture, windows, dx, dy, fit, keys, frame, tolerance, zoombinis } as
   in zbShotRead, or null when no picture fits. `shot` has the part of
   the frame shown, the scales, `smoothed` and `blur`. `fit` is the share
   of the frame shown that is the bare picture, and `place` is null when
   it is under 30%. `frame` is zbShotSmoothFrame's colors, `keys` those
   colors as the nearest of the palette's, and `tolerance` six times the
   spread from zbShotBlurFit, from 30 to 60. A compressed frame
   (zbShotCompressed) has `shot.compressed`, its `frame` and `rgb` are in
   zbShotLumaFirst's terms, `display` has the frame's colors as given, and a
   trait must beat the next by 10 pixels, not 4. With `found` (zbShotCut's,
   { place, picture, start }), the frame's position is known. The picture
   found and its looks are then compared there with the four, and nothing
   is searched. */
function zbShotSmoothRead(rgba, width, height, archives, found = null) {
  /* a copy, so that every array the search reads is of one kind. Arrays
     of two kinds slow the loops where the pixels came from elsewhere. */
  rgba = new Uint8Array(rgba);
  const step = Math.max(1, Math.floor(width * height / 200000));
  const shotHist = zbShotHistogram(Math.floor(width * height / step), (i, c) => {
    const p = 4 * i * step;
    c[0] = rgba[p]; c[1] = rgba[p + 1]; c[2] = rgba[p + 2];
  });
  const tried = [];
  for (const p of ZB_SHOT_PLACES) {
    const arc = archives.get(p.key);
    if (!arc) continue;
    for (const pic of zbShotPictures(arc, p.key)) {
      const pixels = decodeBitmapResource(arc.get('tBMP', pic.id)).frames[0].pixels;
      const pal = zbPalette(parsePaletteResource(arc.get('SHPL', pic.palette), 'SHPL'));
      for (const windows of [true, false]) {
        const rgb = zbShotPaletteRgb(pal, windows), quarter = zbShotLevel(pixels, rgb, 4);
        const hist = zbShotHistogram(quarter.w * quarter.h, (i, c) => {
          c[0] = Math.round(quarter.rgb[3 * i]); c[1] = Math.round(quarter.rgb[3 * i + 1]); c[2] = Math.round(quarter.rgb[3 * i + 2]);
        });
        let alike = 0;
        for (let i = 0; i < 4096; i++) alike += Math.min(hist[i], shotHist[i]);
        tried.push({ place: p.key, picture: pic.id, windows, pixels, pal, rgb, quarter, alike, arc });
      }
    }
  }
  tried.sort((a, b) => b.alike - a.alike);
  /* the other looks (ZB_SHOT_LOOKS): the two whose colors are most like
     the screenshot's, where they are more like it than any bare
     picture's */
  const others = [];
  for (const p of ZB_SHOT_PLACES) {
    const arc = archives.get(p.key);
    if (!arc || !ZB_SHOT_LOOKS[p.key]) continue;
    for (const pic of zbShotPictures(arc, p.key)) {
      const pal = zbPalette(parsePaletteResource(arc.get('SHPL', pic.palette), 'SHPL'));
      for (const windows of [true, false]) {
        for (const v of zbShotOtherLooks(p.key, arc, pic.id, pal, windows)) {
          const quarter = zbShotLevel(v.pixels, v.rgb, 4);
          const hist = zbShotHistogram(quarter.w * quarter.h, (i, c) => {
            c[0] = Math.round(quarter.rgb[3 * i]); c[1] = Math.round(quarter.rgb[3 * i + 1]); c[2] = Math.round(quarter.rgb[3 * i + 2]);
          });
          let alike = 0;
          for (let i = 0; i < 4096; i++) alike += Math.min(hist[i], shotHist[i]);
          if ((found && found.place === p.key && found.picture === pic.id) || (tried.length && alike > tried[0].alike)) others.push({ place: p.key, picture: pic.id, windows, pixels: v.pixels, pal: v.pal, palKeys: v.palKeys, rgb: v.rgb, look: v.about, quarter, alike, arc });
        }
      }
    }
  }
  others.sort((a, b) => b.alike - a.alike);
  const sums = zbShotSums(rgba, width, height);
  let best = null;
  const located = found ? tried.slice(4).filter(t => t.place === found.place && t.picture === found.picture) : [];
  for (const t of [...tried.slice(0, 4), ...located, ...others.slice(0, 2)]) {
    const levels = { 1: zbShotLevel(t.pixels, t.rgb, 1), 4: t.quarter, 16: zbShotLevel(t.pixels, t.rgb, 16) };
    const a = zbShotSmoothAlign(rgba, sums, width, height, levels, found && found.start);
    // Two pictures alike (PICKER tBMP 1001 is the Fleens' forest with a map
    // button): within 1%, the place with a puzzle's reader is chosen.
    const puzzle = k => !!ZB_SHOT_PUZZLES[k];
    if (a && (!best || (Math.abs(a.error - best.error) <= 0.01 * best.error ? puzzle(t.place) && !puzzle(best.place) : a.error < best.error))) best = { ...t, ...a };
  }
  if (!best) return null;
  /* a frame within 0.3% of the game's size is the game's size */
  if (Math.abs(best.sx - 1) < 0.003 && Math.abs(best.sy - 1) < 0.003) {
    best.sx = best.sy = 1;
    best.dx = Math.round(best.dx);
    best.dy = Math.round(best.dy);
  }
  let frame = zbShotSmoothFrame(rgba, width, height, best);
  zbShotLeaveOut(best.place, i => { frame[3 * i] = frame[3 * i + 1] = frame[3 * i + 2] = NaN; });
  let rgb = zbShotTint(frame, best.pixels, best.rgb), display = null;
  // A frame at the game's size was not enlarged, so its many colors are
  // a compressed picture's, whatever its errors.
  // A GIF, whose colors are its encoder's, reads best that way too.
  const compressed = (best.sx === 1 && best.sy === 1) || zbShotCompressed(frame, best.pixels, rgb) || zbShotHalfColor(rgba, width, height);
  /* In a JPEG a picture's brightness overall is as it was, though its
     detail is smeared. So in a compressed frame the look is the picture's
     look whose brightness differs least from the frame's in the middle of
     the differences. The hotel's looks a level apart are 2% apart in
     brightness, and there the error over every pixel ties them. */
  if (compressed && best.look) {
    const pic = zbShotPictures(best.arc, best.place).find(q => q.id === best.picture);
    const pal = zbPalette(parsePaletteResource(best.arc.get('SHPL', pic.palette), 'SHPL'));
    const luma = c => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
    const bias = v => {
      const d = [];
      for (let i = 0; i < ZB_SHOT_W * ZB_SHOT_H; i += 7) {
        if (frame[3 * i] !== frame[3 * i]) continue;
        d.push(luma([frame[3 * i], frame[3 * i + 1], frame[3 * i + 2]]) - luma(v.rgb[v.pixels[i]]));
      }
      return d.length ? Math.abs(d.sort((a, b) => a - b)[d.length >> 1]) : Infinity;
    };
    let pick = null, least = Infinity;
    for (const v of zbShotOtherLooks(best.place, best.arc, best.picture, pal, best.windows)) {
      const b = bias(v);
      if (b < least) { least = b; pick = v; }
    }
    if (pick && JSON.stringify(pick.about) !== JSON.stringify(best.look)) {
      Object.assign(best, { pixels: pick.pixels, pal: pick.pal, palKeys: pick.palKeys, rgb: pick.rgb, look: pick.about });
      rgb = zbShotTint(frame, best.pixels, best.rgb);
    }
  }
  const tinted = rgb;
  if (compressed) {
    display = frame;
    frame = Float32Array.from(frame);
    for (let o = 0; o < frame.length; o += 3) {
      if (frame[o] !== frame[o]) continue;
      const t = zbShotLumaFirst(frame[o], frame[o + 1], frame[o + 2]);
      frame[o] = t[0]; frame[o + 1] = t[1]; frame[o + 2] = t[2];
    }
    rgb = rgb.map(c => zbShotLumaFirst(c[0], c[1], c[2]));
  }
  const { blur, spread } = zbShotBlurFit(frame, best.pixels, rgb);
  const tolerance = Math.min(60, Math.max(30, 6 * spread));
  const bare = zbShotBare(frame, best.pixels, rgb, blur, tolerance);
  // The Zoombinis' colors as shown, for reading them only: a puzzle's
  // reader draws its pieces in the same range in the palette's colors.
  const zTinted = zbShotSpriteTint(display || frame, bare, tinted);
  const zRgb = zTinted === tinted ? rgb : compressed ? zTinted.map(c => zbShotLumaFirst(c[0], c[1], c[2])) : zTinted;
  const zBare = zRgb === rgb ? bare : zbShotBare(frame, best.pixels, zRgb, blur, tolerance);
  let shown = 0, same = 0;
  for (let i = 0; i < bare.length; i++) {
    if (frame[3 * i] !== frame[3 * i]) continue;
    shown++;
    same += bare[i];
  }
  const palKeys = best.palKeys || zbShotPaletteKeys(best.pal, best.windows);
  const keys = zbShotSmoothKeys(frame, rgb, palKeys, 30);
  const shot = {
    width: Math.round(width / best.sx), height: Math.round(height / best.sy), scaleX: best.sx, scaleY: best.sy, smoothed: true, blur, compressed,
  };
  const out = { shot, place: best.place, picture: best.picture, windows: best.windows, dx: Math.round(best.dx), dy: Math.round(best.dy),
    fit: shown ? same / shown : 0, error: best.error, keys, frame, pixels: best.pixels, palKeys, arc: best.arc, archives, rgb, tolerance, zoombinis: [] };
  if (display) out.display = display;
  if (best.look) out.look = best.look;
  if (out.fit < 0.3) return { ...out, place: null };
  const sheet = zbShotSheet(archives, best.place), { poses, families, grids } = zbShotPoses(archives, best.place);
  const scene = (skip, read) => ZB_SHOT_SCENES[best.place] ? ZB_SHOT_SCENES[best.place](zbShotEnv(out), best.pixels, skip, read)
    : zbShotSceneShown(zbShotEnv(out), best.pixels, skip);
  out.zoombinis = zbShotSmoothZoombinis({ frame, bare: zBare, sheet, rgb: zRgb, palKeys, blur, poses, families, grids, stands: zbShotStands(best.place, best.arc), share: compressed ? 0.5 : 0.55,
    whole: compressed ? { colors: display, pixels: best.pixels, scene, rgb: tinted, zRgb: zTinted, lead: zbShotSmoothed(rgba) ? 1500 : 4600, blur: best.sx === 1 && best.sy === 1 ? 0 : blur, dx: best.sx === 1 && best.sy === 1 ? Math.round(best.dx) : 0, dy: best.sx === 1 && best.sy === 1 ? Math.round(best.dy) : 0 } : null }, tolerance, compressed ? 10 : 4);
  out.tolerance = tolerance;
  return out;
}

/* The palette as a capture tinted it: a line a channel, frame = a * color +
   b, fitted between the frame and the picture's colors over the pixels
   shown, three times on the 60% that fit best, since what stands over the
   picture fits worst. A capture brightened, darkened or tinted as a whole,
   as some recorders and pictures on the web are, shows the Zoombinis' blue
   as far from the palette's as the tolerance, though the picture still
   fits. Unless the middle error of the pixels shown is
   below 70% of what it is without the lines, the palette is given back as it
   is, since what stands over a picture also moves the lines. */
function zbShotTint(frame, pixels, rgb) {
  const n = ZB_SHOT_W * ZB_SHOT_H, keep = new Uint8Array(n).fill(1), line = [[1, 0], [1, 0], [1, 0]];
  for (let round = 0; round < 3; round++) {
    for (let c = 0; c < 3; c++) {
      let m = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
      for (let i = 0; i < n; i += 2) {
        const y = frame[3 * i + c];
        if (!keep[i] || y !== y) continue;
        const x = rgb[pixels[i]][c];
        m++; sx += x; sy += y; sxx += x * x; sxy += x * y;
      }
      const v = sxx - sx * sx / m, a = m && v > 1e-6 ? (sxy - sx * sy / m) / v : 1;
      line[c] = [a, m ? (sy - a * sx) / m : 0];
    }
    const e = new Float32Array(n).fill(Infinity);
    for (let i = 0; i < n; i += 2) {
      if (frame[3 * i] !== frame[3 * i]) continue;
      let d = 0;
      for (let c = 0; c < 3; c++) d += Math.abs(frame[3 * i + c] - (line[c][0] * rgb[pixels[i]][c] + line[c][1]));
      e[i] = d;
    }
    const shown = Array.from(e).filter(v => v < Infinity).sort((a, b) => a - b), cut = shown[Math.floor(shown.length * 0.6)];
    for (let i = 0; i < n; i++) keep[i] = e[i] <= cut ? 1 : 0;
  }
  // The middle error over the pixels shown, for a map of the colors.
  const middle = f => {
    const e = [];
    for (let i = 0; i < n; i += 4) {
      if (frame[3 * i] !== frame[3 * i]) continue;
      let d = 0;
      for (let c = 0; c < 3; c++) d += Math.abs(frame[3 * i + c] - f(rgb[pixels[i]][c], c, rgb[pixels[i]]));
      e.push(d);
    }
    return e.sort((a, b) => a - b)[e.length >> 1];
  };
  const middleOf = map => middle((x, c, col) => map(col)[c]);
  // A second model: brightness and saturation, frame = a + b * Y + s * (color - Y)
  // with Y the color's brightness, fitted on the same pixels. It applies a
  // change of saturation seen on the picture's greens and browns to
  // the Zoombinis' blue, where a line a channel leaves that blue as it is.
  const Y = c => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], v = [0, 0, 0];
  for (let i = 0; i < n; i += 2) {
    if (!keep[i] || frame[3 * i] !== frame[3 * i]) continue;
    const col = rgb[pixels[i]], y = Y(col);
    for (let c = 0; c < 3; c++) {
      const row = [1, y, col[c] - y];
      for (let p = 0; p < 3; p++) { v[p] += row[p] * frame[3 * i + c]; for (let q = 0; q < 3; q++) M[p][q] += row[p] * row[q]; }
    }
  }
  const sat = zbShotSolve3(M, v);
  const models = [[(x, c) => line[c][0] * x + line[c][1], null]];
  if (sat) models.push([null, col => { const y = Y(col); return col.map(x => sat[0] + sat[1] * y + sat[2] * (x - y)); }]);
  const plainError = middle(x => x);
  let chosen = null, least = 0.7 * plainError;
  for (const [each, whole] of models) {
    const map = whole ? col => whole(col) : col => col.map((x, c) => each(x, c));
    const e = middleOf(map);
    if (e < least) { least = e; chosen = map; }
  }
  if (!chosen) return rgb;
  return rgb.map(col => chosen(col).map(x => Math.min(255, Math.max(0, x))));
}

/* The Zoombinis' colors as a capture shows them, read off the screenshot:
   some pictures on the web wash out the Zoombinis' blue far more than the
   place's greens and browns, so no change of the whole picture fits both.
   The skin, ZOOMBINI's most drawn color (index 20, ZB_SHOT_SKIN), is
   looked for among the pixels off the bare picture: bluish ones within 120
   of it, the brighter half, and their middle color is the skin as shown.
   Where that is more than 25 from the palette's and at least 150 pixels
   show it, twice as many seen pixels are near it as near the palette's
   skin, and it is less than 80% as saturated, the shared range 10-45 that ZOOMBINI's art is drawn in goes
   through a line a channel from the outline's black (index 45) as it is to
   the skin as shown. Otherwise the palette is given back as it is. */
const ZB_SHOT_SKIN = 20, ZB_SHOT_OUTLINE = 45;
function zbShotSpriteTint(frame, bare, rgb) {
  const skin = rgb[ZB_SHOT_SKIN], ink = rgb[ZB_SHOT_OUTLINE], seen = [];
  for (let i = 0; i < bare.length; i++) {
    const o = 3 * i, r = frame[o], g = frame[o + 1], b = frame[o + 2];
    if (bare[i] || r !== r || b < r + 10 || b < g - 10) continue;
    if (Math.abs(r - skin[0]) + Math.abs(g - skin[1]) + Math.abs(b - skin[2]) > 120) continue;
    seen.push([r, g, b]);
  }
  if (seen.length < 300) return rgb;
  seen.sort((p, q) => (p[0] + p[1] + p[2]) - (q[0] + q[1] + q[2]));
  const top = seen.slice(seen.length >> 1), shown = [0, 1, 2].map(c => top.map(p => p[c]).sort((a, b) => a - b)[top.length >> 1]);
  if (Math.abs(shown[0] - skin[0]) + Math.abs(shown[1] - skin[1]) + Math.abs(shown[2] - skin[2]) <= 25) return rgb;
  // A blurred frame mixes the skin with what is next to it, so the skin as
  // shown is taken only where twice as many pixels are near it as near the
  // palette's.
  const near = c => seen.filter(p => Math.abs(p[0] - c[0]) + Math.abs(p[1] - c[1]) + Math.abs(p[2] - c[2]) <= 30).length;
  if (near(shown) < 2 * near(skin)) return rgb;
  // Only a washed-out skin, less than 80% as saturated as the palette's: a
  // darker shade of the same blue is shading in the skin.
  const chroma = c => Math.max(...c) - Math.min(...c);
  if (chroma(shown) >= 0.8 * chroma(skin)) return rgb;
  const line = [0, 1, 2].map(c => {
    const a = skin[c] - ink[c] > 8 ? (shown[c] - ink[c]) / (skin[c] - ink[c]) : 1;
    return [a, ink[c] - a * ink[c]];
  });
  return rgb.map((col, i) => i < 10 || i > 45 ? col : col.map((x, c) => Math.min(255, Math.max(0, line[c][0] * x + line[c][1]))));
}

/* The solution of a 3 x 3 system M x = v, or null where M is singular. */
function zbShotSolve3(M, v) {
  const d = m => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const D = d(M);
  if (Math.abs(D) < 1e-9) return null;
  return [0, 1, 2].map(k => d(M.map((row, r) => row.map((x, c) => c === k ? v[r] : x))) / D);
}

/* The other looks of a place. A place with drawings over most of
   the picture, or changes the palette as play goes on, sets
   ZB_SHOT_LOOKS[its archive] to a function of the archive, a picture's id
   and that picture's palette as the screen shows it at the start (256
   [r, g, b], 8 bits a component). It returns [{ pixels, pal, about }]:
   `pixels` the picture with the place's fixed pieces drawn on it (640 x
   480 indices), `pal` the palette then, and `about` what a reader needs
   of the look, which the frame has as `look`. Hotel Dimensia covers its
   picture with doors, and it darkens with each Zoombini turned away. */
const ZB_SHOT_LOOKS = {};
/* Each of those looks for one picture, in the Windows program's colors
   or as stored: [{ pixels, pal, palKeys, rgb, about }], `palKeys`
   and `rgb` as zbShotPaletteKeys and zbShotPaletteRgb give them. */
function zbShotOtherLooks(key, arc, picture, pal, windows) {
  if (!ZB_SHOT_LOOKS[key]) return [];
  return ZB_SHOT_LOOKS[key](arc, picture, windows ? zbWindowsPalette(pal) : pal).map(v => ({
    pixels: v.pixels, pal: v.pal, about: v.about, palKeys: zbShotPaletteKeys(v.pal, false),
    rgb: windows ? v.pal.map(c => [0, 1, 2].map(k => ((c[k] >> 2) << 2) | (c[k] >> 6))) : v.pal.map(c => [c[0], c[1], c[2]]),
  }));
}

/* A screenshot without the plain bars around it, as a player or a window
   puts beside a 4:3 frame on a wider screen: the columns and rows at each
   edge whose pixels are all within 6 of the corner's color in red, green
   and blue. Returns { rgba, width, height, left, top }, the screenshot
   itself when it has no bars or is nothing but one color. With `share`
   under 1, a column or row is a bar where that share of its pixels are
   within 6, for a phone game's buttons and banners in its bars (0.4 in
   the remake's reader, where the Android build's buttons and banner
   leave 56% of a bar's column plain). */
function zbShotTrim(rgba, width, height, share = 1) {
  const plain = (x0, y0, dx, dy, n, c) => {
    const most = Math.floor(n * (1 - share));
    let off = 0;
    for (let i = 0; i < n; i++) {
      const o = 4 * ((y0 + i * dy) * width + x0 + i * dx);
      if ((Math.abs(rgba[o] - c[0]) > 6 || Math.abs(rgba[o + 1] - c[1]) > 6 || Math.abs(rgba[o + 2] - c[2]) > 6) && ++off > most) return false;
    }
    return true;
  };
  const color = (x, y) => [rgba[4 * (y * width + x)], rgba[4 * (y * width + x) + 1], rgba[4 * (y * width + x) + 2]];
  let left = 0, right = width, top = 0, bottom = height;
  const a = color(0, 0), b = color(width - 1, height - 1);
  while (left < right - 1 && plain(left, 0, 0, 1, height, a)) left++;
  while (right > left + 1 && plain(right - 1, 0, 0, 1, height, b)) right--;
  while (top < bottom - 1 && plain(left, top, 1, 0, right - left, a)) top++;
  while (bottom > top + 1 && plain(left, bottom - 1, 1, 0, right - left, b)) bottom--;
  const w = right - left, h = bottom - top;
  if ((w === width && h === height) || w < 16 || h < 16) return { rgba, width, height, left: 0, top: 0 };
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) out.set(rgba.subarray(4 * ((y + top) * width + left), 4 * ((y + top) * width + left + w)), 4 * y * w);
  return { rgba: out, width: w, height: h, left, top };
}

/* A screenshot read whole: `rgba` its pixels, `width` x `height`, and
   `archives` a Map from archive name to the open archive, with ZOOMBINI
   and the places to try. Returns { shot, place, picture, windows, dx, dy,
   fit, keys, zoombinis, puzzle }, `place` null when no place's picture
   fits half the pixels. `shot` is zbShotUnscale's without its keys,
   `keys` the 640 x 480 frame, and `windows` whether the colors are the
   Windows program's. `zoombinis` is zbShotGroup's, and `puzzle` what the
   place's reader in ZB_SHOT_PUZZLES finds, or null. A smoothed screenshot
   is zbShotSmoothRead's, with `zoombinis` zbShotSmoothZoombinis's and
   `puzzle` likewise. Plain bars around the frame are cut off first
   (zbShotTrim), and `shot.bars` has their widths. A reader's
   `zoombinis` sets their order, as the cliffs' gives them by bridge and
   the order they crossed in.

   A screenshot with exact colors is read whole first (zbShotExactRead).
   Any other, and one that way finds no place in, may be of a window, a
   web page or a phone's screen, or stretched. So the frame is searched for
   (zbShotLocate) and cut out, and the cut is read. The cut may have exact
   colors though the page around it has many more. `shot.at` is then where the frame is in the
   screenshot, { left, top, width, height }. A smoothed screenshot with no
   frame found is read whole, since it may show too little of the frame
   for the search. */
function zbShotRead(rgba, width, height, archives) {
  const t = zbShotTrim(rgba, width, height);
  if (t.width < width || t.height < height) {
    const r = zbShotRead(t.rgba, t.width, t.height, archives);
    const at = r.shot.at ? { at: { ...r.shot.at, left: r.shot.at.left + t.left, top: r.shot.at.top + t.top } } : {};
    return { ...r, shot: { ...r.shot, bars: { left: t.left, top: t.top, right: width - t.left - t.width, bottom: height - t.top - t.height }, ...at } };
  }
  const smoothed = zbShotSmoothed(rgba), exact = smoothed ? null : zbShotExactRead(rgba, width, height, archives);
  if (exact && exact.place && exact.off <= ZB_SHOT_OFF) return exact;
  // A frame found less certainly is read only where its colors are the palette's.
  const found = zbShotLocate(rgba, width, height, archives, 0.3);
  if (found) {
    const cut = zbShotCut(rgba, width, height, found), whole = cut.width === width && cut.height === height;
    const within = r => whole ? r : { ...r, shot: { ...r.shot, at: { left: cut.left, top: cut.top, width: cut.width, height: cut.height } } };
    if (!zbShotSmoothed(cut.rgba)) {
      const r = whole ? null : zbShotExactRead(cut.rgba, cut.width, cut.height, archives);
      if (r && r.place && r.off <= ZB_SHOT_OFF) return within(r);
      const back = zbShotRestored(cut, archives), b = back && zbShotExactRead(back, cut.width, cut.height, archives, true);
      if (b && b.place && b.off <= ZB_SHOT_OFF / 10) return within({ ...b, shot: { ...b.shot, restored: true } });
    }
    if (found.alike >= ZB_SHOT_LOCATE_ALIKE) {
      const r = zbShotSmoothWhole(cut.rgba, cut.width, cut.height, archives, cut);
      if (r.place) return within(r);
    }
  }
  if (exact) return exact;
  const r = zbShotSmoothWhole(rgba, width, height, archives);
  // Four of six screenshots of the 2015 remake fit a place's picture here, by 0.60 or less.
  return r.place && r.fit < 0.65 ? { shot: r.shot, place: null, fit: r.fit, zoombinis: [], puzzle: null } : r;
}

/* zbShotSmoothRead's reading, with the place's puzzle read. */
function zbShotSmoothWhole(rgba, width, height, archives, found = null) {
  const r = zbShotSmoothRead(rgba, width, height, archives, found);
  if (!r) return { shot: { width, height, scaleX: 1, scaleY: 1, smoothed: true }, place: null, fit: 0, zoombinis: [], puzzle: null };
  const reader = r.place ? ZB_SHOT_PUZZLES[r.place] : null;
  const puzzle = reader ? reader(r, r.zoombinis) : null;
  return { ...r, zoombinis: puzzle && puzzle.zoombinis ? puzzle.zoombinis : r.zoombinis, puzzle };
}

/* The most of an exact screenshot's pixels that may be of no color in the
   place's palette, as the pointer is. A GIF has 256 colors of its encoder's
   choice, and enough of them are the palette's for half the picture to fit. It
   is read as a smoothed screenshot is. */
const ZB_SHOT_OFF = 0.05;

/* A screenshot whose colors are the palette's, in zbShotRead's terms, with
   `off` the share of the frame's pixels whose color is not in the palette.
   `restored` is for one whose colors zbShotRestored put back, and a place's
   reader has it as the frame's `restored`. */
function zbShotExactRead(rgba, width, height, archives, restored = false) {
  const shot = zbShotUnscale(rgba, width, height);
  let best = null;
  for (const p of ZB_SHOT_PLACES) {
    const arc = archives.get(p.key);
    if (!arc) continue;
    for (const pic of zbShotPictures(arc, p.key)) {
      const pixels = decodeBitmapResource(arc.get('tBMP', pic.id)).frames[0].pixels;
      const pal = zbPalette(parsePaletteResource(arc.get('SHPL', pic.palette), 'SHPL'));
      for (const windows of [true, false]) {
        const palKeys = zbShotPaletteKeys(pal, windows);
        const a = zbShotAlign(shot, pixels, palKeys);
        if (!best || a.fit > best.fit) best = { ...a, place: p.key, picture: pic.id, windows, palKeys, pixels, arc, archives, rgb: zbShotPaletteRgb(pal, windows) };
      }
    }
  }
  /* the other looks (ZB_SHOT_LOOKS): the best place's, or every place's
     when no bare picture fits */
  for (const p of ZB_SHOT_PLACES) {
    const arc = archives.get(p.key);
    if (!arc || !ZB_SHOT_LOOKS[p.key] || (best && best.fit >= 0.5 && best.place !== p.key)) continue;
    for (const pic of zbShotPictures(arc, p.key)) {
      const pal = zbPalette(parsePaletteResource(arc.get('SHPL', pic.palette), 'SHPL'));
      for (const windows of [true, false]) {
        for (const v of zbShotOtherLooks(p.key, arc, pic.id, pal, windows)) {
          const a = zbShotAlign(shot, v.pixels, v.palKeys);
          if (!best || a.fit > best.fit) best = { ...a, place: p.key, picture: pic.id, windows, palKeys: v.palKeys, pixels: v.pixels, arc, archives, rgb: v.rgb, look: v.about };
        }
      }
    }
  }
  const { keys: unused, ...about } = shot;
  if (!best || best.fit < 0.5) return { shot: about, place: null, fit: best ? best.fit : 0, zoombinis: [], puzzle: null };
  zbShotLeaveOut(best.place, i => { best.keys[i] = -1; });
  const sheet = zbShotSheet(archives, best.place), inPalette = new Set(best.palKeys);
  let shown = 0, other = 0;
  for (const k of best.keys) if (k >= 0) { shown++; if (!inPalette.has(k)) other++; }
  const walls = zbShotWalls(best.place, best.arc);
  const caves = walls ? zbShotStanding(best.keys, zbShotForeground(best.keys, best.pixels, best.palKeys), sheet, best.palKeys, zbShotStands(best.place, best.arc), walls, zbShotPoses(archives, best.place))
    : { zoombinis: [], keys: best.keys };
  const fg = zbShotForeground(caves.keys, best.pixels, best.palKeys);
  const zoombinis = zbShotGroup(zbShotBestParts(zbShotFindParts(caves.keys, fg, sheet, best.palKeys), caves.keys, sheet, best.palKeys));
  zbShotTumblers(caves.keys, zoombinis, sheet, best.palKeys);
  zbShotInferHidden(caves.keys, fg, zoombinis, sheet, best.palKeys);
  if (caves.zoombinis.length) { zoombinis.push(...caves.zoombinis); zoombinis.sort((a, b) => a.y - b.y || a.x - b.x); }
  // A part cut by the screenshot's edge may fit another value as well. A
  // nose's color is its value, so half of a nose is enough.
  for (const z of zoombinis) for (const k of ['hair', 'eyes', 'feet']) if (z.parts[k] && z.parts[k].known < 0.8 * z.parts[k].pixels) z.traits[k] = null;
  const reader = ZB_SHOT_PUZZLES[best.place];
  const puzzle = reader ? reader({ ...best, restored }, zoombinis) : null;
  return { shot: about, place: best.place, picture: best.picture, windows: best.windows, dx: best.dx, dy: best.dy, fit: best.fit, off: other / shown,
    keys: best.keys, zoombinis: puzzle && puzzle.zoombinis ? puzzle.zoombinis : zoombinis, puzzle };
}

/* ---- the puzzles --------------------------------------------------------- */

/* What a place's reader works with, from the frame out of zbShotRead or
   zbShotSmoothRead: { arc, archives, rgb, colors, blur, tolerance,
   smoothed }. `colors` is the frame's red, green and blue at each of its
   640 x 480 pixels, NaN where the screenshot leaves the pixel out. `rgb`
   is the place's palette as the screenshot shows it. `blur` is 0 and
   `tolerance` 12 for a screenshot that copies pixels, whose colors have 6
   bits a component, and zbShotBlurFit's for a smoothed one. */
function zbShotEnv(frame) {
  const smoothed = !!frame.frame;
  let colors = frame.frame;
  if (!colors) {
    colors = new Float32Array(ZB_SHOT_W * ZB_SHOT_H * 3).fill(NaN);
    for (let i = 0; i < ZB_SHOT_W * ZB_SHOT_H; i++) {
      const k = frame.keys[i];
      if (k < 0) continue;
      colors[3 * i] = (k >> 12) << 2; colors[3 * i + 1] = ((k >> 6) & 63) << 2; colors[3 * i + 2] = (k & 63) << 2;
    }
  }
  // A compressed frame errs most at the edges of sprites and in small
  // details, which the bare picture's spread misses, so a puzzle's pieces
  // are compared at the widest tolerance.
  const compressed = !!(frame.shot && frame.shot.compressed);
  return { arc: frame.arc, archives: frame.archives, rgb: frame.rgb, pixels: frame.pixels, colors, smoothed, compressed, blur: smoothed ? frame.shot.blur : 0, tolerance: compressed ? 60 : smoothed ? frame.tolerance : 12 };
}

/* Sprites drawn one over another, as a reader compares them with the
   frame: `pieces` is [{ sprite, x, y }], each sprite { width, height,
   pixels } with its top left corner at (x, y) from the drawing's origin,
   later ones over earlier, index 0 clear. `rgb` may give the pieces
   another palette than the place's. Returns { points, x0, y0, width,
   height, count }: `points` zbShotBlurred's, moved so that x and y are
   from the origin, and `count` how many. */
function zbShotDrawing(env, pieces, rgb = env.rgb) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pieces) {
    x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x + p.sprite.width); y1 = Math.max(y1, p.y + p.sprite.height);
  }
  if (!pieces.length) return { points: [], x0: 0, y0: 0, width: 0, height: 0, count: 0 };
  const img = { width: x1 - x0, height: y1 - y0, pixels: new Uint8Array((x1 - x0) * (y1 - y0)) };
  for (const p of pieces) {
    const f = p.sprite;
    for (let y = 0; y < f.height; y++) {
      for (let x = 0; x < f.width; x++) {
        const v = f.pixels[y * f.width + x];
        if (v) img.pixels[(y + p.y - y0) * img.width + x + p.x - x0] = v;
      }
    }
  }
  const points = zbShotBlurred(img, rgb, env.blur);
  for (let p = 0; p < points.length; p += 7) { points[p] += x0; points[p + 1] += y0; }
  return { points, x0, y0, width: img.width, height: img.height, count: points.length / 7 };
}

/* How well a drawing fits the frame with its origin at (X, Y): { matched,
   close, known, value, fit, shown }. `known` counts its points that the
   frame shows, `matched` those within the tolerance in red, green and
   blue together, `close` the same but weighed as below, `value` close
   minus the others, `fit` matched over known and `shown` known over the
   drawing's points. `skip`, if given, is a Uint8Array over the frame,
   and a pixel it marks counts as not shown, as one under a Zoombini is.
   In a compressed frame (zbShotCompressed) a point within half the
   tolerance counts 1 in `close`, and a point further out counts from 1
   down to 0 at the tolerance. Elsewhere `close` is `matched`. Two looks
   that differ in a few pixels then no longer tie, since in a JPEG nearly
   every point is within the tolerance of both. */
function zbShotDrawingFit(env, drawing, X, Y, skip) {
  const pts = drawing.points, colors = env.colors, tolerance = env.tolerance, abs = Math.abs, near = env.compressed;
  let matched = 0, known = 0, close = 0;
  for (let p = 0; p < pts.length; p += 7) {
    const x = X + pts[p], y = Y + pts[p + 1];
    if (x < 0 || y < 0 || x >= ZB_SHOT_W || y >= ZB_SHOT_H) continue;
    const i = y * ZB_SHOT_W + x, o = 3 * i;
    if (colors[o] !== colors[o] || (skip && skip[i])) continue;
    known++;
    const d = abs(colors[o] - pts[p + 2]) + abs(colors[o + 1] - pts[p + 3]) + abs(colors[o + 2] - pts[p + 4]);
    if (d <= tolerance) {
      matched++;
      if (near) close += Math.min(1, 2 - 2 * d / tolerance);
    }
  }
  if (!near) close = matched;
  return { matched, close, known, value: 2 * close - known, fit: known ? matched / known : 0, shown: drawing.count ? known / drawing.count : 0 };
}

/* How well the place's picture fits the frame at a drawing's points with
   its origin at (X, Y), in the same terms as zbShotDrawingFit's. A piece
   that may be missing is there where it fits better than the picture
   under it. */
function zbShotPictureFit(env, drawing, X, Y, skip) {
  const pts = drawing.points, under = [];
  for (let p = 0; p < pts.length; p += 7) {
    const x = X + pts[p], y = Y + pts[p + 1];
    if (x < 0 || y < 0 || x >= ZB_SHOT_W || y >= ZB_SHOT_H) continue;
    const c = env.rgb[env.pixels[y * ZB_SHOT_W + x]];
    under.push(pts[p], pts[p + 1], c[0], c[1], c[2], 0, 0);
  }
  return zbShotDrawingFit(env, { points: under, count: drawing.count }, X, Y, skip);
}

/* The frame pixels the Zoombinis read cover, as a Uint8Array for
   zbShotDrawingFit's `skip`: each one's box, 44 wide and 62 high around
   its origin, which is near the middle of its body. */
function zbShotCovered(zoombinis) {
  const skip = new Uint8Array(ZB_SHOT_W * ZB_SHOT_H);
  for (const z of zoombinis) {
    for (let y = Math.max(0, z.y - 34); y < Math.min(ZB_SHOT_H, z.y + 28); y++) skip.fill(1, y * ZB_SHOT_W + Math.max(0, z.x - 22), y * ZB_SHOT_W + Math.min(ZB_SHOT_W, z.x + 22));
  }
  return skip;
}

/* A place's reader is ZB_SHOT_PUZZLES[its archive]: a function of the
   frame and the Zoombinis read that returns what it found. The readers in
   this file have a part of the page each (page-shot.js). One in a separate
   file (zb-shot-<archive in lower case>.js) adds itself to
   ZB_SHOT_PUZZLES and returns, besides what it found:
     zoombinis  all of them, in the order of the page's table, each with
                `where`, a few words on where it is ("in seat 3");
     state      what a person could read off the screenshot by eye, as
                plain JSON, for comparison in the check with the .json beside
                a screenshot;
     lines      sentences for the page, in order;
     link       { hash, text }, a link to take the puzzle apart, or null. */

/* The index of the place in `at` (x, y pairs) within 3 pixels of (x, y),
   or -1. */
function zbShotPlaceIn(at, x, y) {
  for (let i = 0; i < at.length / 2; i++) if (Math.abs(at[2 * i] - x) <= 3 && Math.abs(at[2 * i + 1] - y) <= 3) return i;
  return -1;
}

/* Allergic Cliffs. A Zoombini across stands at its bridge's next place
   (ZB_BRIDGE_ARRIVALS), so the place gives the bridge and the order it
   crossed in. One on the left of the chasm is waiting, one tumbling is
   sneezed back to wait again, and any other is on its way. The gate shows how many pegs the sneezes knocked out
   (ZB_BRIDGE_GATE). Returns { pegsGone, gateFit, upper, lower, waiting,
   crossing, levels }, the four lists of Zoombinis (across in the order
   they crossed), and for each level the rules that split them as they
   stand (zbBridgeRulesFitting) and, of those, the ones the program could
   deal if these Zoombinis are the whole band (zbBridgeCandidates), null
   where a trait is unread, and `zoombinis`, all of them in that order.
   It sets `where` on each Zoombini. */
function zbShotBridge(frame, zoombinis) {
  const { arc, keys, palKeys } = frame;
  const upper = [], lower = [], waiting = [], crossing = [];
  for (const z of zoombinis) {
    if (z.tumbling) { z.where = { side: 'waiting' }; waiting.push(z); continue; }
    const u = zbShotPlaceIn(ZB_BRIDGE_ARRIVALS.upper.at, z.x, z.y), l = zbShotPlaceIn(ZB_BRIDGE_ARRIVALS.lower.at, z.x, z.y);
    z.where = u >= 0 ? { side: 'upper', slot: u } : l >= 0 ? { side: 'lower', slot: l } : { side: z.x < 300 ? 'waiting' : 'crossing' };
    ({ upper, lower, waiting, crossing })[z.where.side].push(z);
  }
  upper.sort((a, b) => a.where.slot - b.where.slot);
  lower.sort((a, b) => a.where.slot - b.where.slot);

  /* the gate: each stage's sprite at its script's place */
  const sheet = decodeBitmapResource(arc.get('tBMP', 1200)).frames, regs = regsFor(arc, sheet.length);
  let pegsGone = null, gateFit = 0;
  for (let n = 0; n <= 6; n++) {
    const script = parseScript(arc.get('SCRB', ZB_BRIDGE_GATE.script + Math.min(n, 5)), 'SCRB');
    const ticks = zbFeatureTicks(script).filter(t => t.records.length);
    const shape = ZB_BRIDGE_GATE.shape + n, rec = (n < 6 ? ticks[0] : ticks[ticks.length - 1]).records.find(r => r.shape === shape);
    if (!rec) throw new Error(`SCRB ${ZB_BRIDGE_GATE.script + Math.min(n, 5)} does not draw the gate's shape ${shape}`);
    const fit = zbShotSpriteFit(keys, zbShotPoints(sheet[shape - 1], palKeys), rec.x - (regs ? regs.xs[shape] : 0), rec.y - (regs ? regs.ys[shape] : 0));
    const share = fit.known ? fit.matched / fit.known : 0;
    if (share > gateFit) { gateFit = share; pegsGone = n; }
  }

  const traits = list => list.map(z => z.traits);
  const band = [...upper, ...lower, ...waiting, ...crossing];
  const complete = band.every(z => ZB_SHOT_TRAITS.every(k => z.traits[k] != null));
  const levels = [1, 2, 3, 4].map(level => {
    const fitting = zbBridgeRulesFitting(level, traits(upper), traits(lower));
    let dealt = null;
    if (complete && band.length) {
      const c = zbBridgeCandidates(level, traits(band)), dealable = new Set(c.candidates.map(r => JSON.stringify(r)));
      dealt = fitting.filter(f => dealable.has(JSON.stringify(f.rule)));
    }
    return { level, fitting, dealt };
  });
  return { pegsGone, gateFit, upper, lower, waiting, crossing, levels, zoombinis: band };
}

/* Stone Cold Caves. A Zoombini let through stands at its cave's next
   place (ZB_TUNNELS_CAVES), so the place gives the tunnel it went through
   and the order. Any other is still to go. Returns { through, waiting,
   levels, zoombinis }: `through` the Zoombinis gone through each tunnel,
   0-3 from the left, in the order they went, `levels` for each level
   zbTunnelsRulesFitting's rules with, where every trait is read and the
   whole band shows, `dealt`, the pairs of them the program could deal
   that band (zbTunnelsPairCandidates, or at level 1 the side rules
   at the end of zbTunnelsL1Candidates), and `zoombinis` all of them, by tunnel.
   It sets `where` on each Zoombini. */
function zbShotTunnels(frame, zoombinis) {
  const through = [[], [], [], []], waiting = [];
  for (const z of zoombinis) {
    let cave = -1, slot = -1;
    if (!z.tumbling) ZB_TUNNELS_CAVES.at.forEach((at, c) => { const i = zbShotPlaceIn(at, z.x, z.y); if (i >= 0) { cave = c; slot = i; } });
    if (cave < 0) { z.where = { side: 'waiting' }; waiting.push(z); continue; }
    z.where = { side: 'cave', cave, slot, tunnel: ZB_TUNNELS_CAVES.entrance[cave] };
    through[z.where.tunnel].push(z);
  }
  for (const list of through) list.sort((a, b) => a.where.slot - b.where.slot);
  const band = [...through.flat(), ...waiting], traits = band.map(z => z.traits);
  const complete = band.length > 0 && band.every(z => ZB_SHOT_TRAITS.every(k => z.traits[k] != null));
  const key = r => JSON.stringify(r);
  const levels = [1, 2, 3, 4].map(level => {
    const fitting = zbTunnelsRulesFitting(level, through.map(l => l.map(z => z.traits)));
    let dealt = null;
    if (complete && level === 1) {
      const dealable = new Set(zbTunnelsL1Candidates(traits).candidates.map(key));
      dealt = fitting.side.filter(f => dealable.has(key(f.rule))).map(f => [f]);
    } else if (complete) {
      const dealable = new Set(zbTunnelsPairCandidates(zbTunnelsRules(level), traits).candidates.map(([a, b]) => key(a) + key(b)));
      dealt = [];
      for (const a of fitting.side) for (const b of fitting.upper) if (dealable.has(key(a.rule) + key(b.rule))) dealt.push([a, b]);
    }
    return { level, ...fitting, dealt };
  });
  return { through, waiting, levels, zoombinis: band };
}

/* Bubblewonder Abyss. The grid is one of MAZE2's layouts (zbMaze2Layouts),
   each square drawn from tBMP 5100 at its place in REGS 16000, minus the
   shape's registration point in REGS 18000 and 18001, as in ScummVM's
   renderGridCells: a whirlpool is shape 2 + its frame; an arrow
   its color's first shape, one more for each way it may point (+ 1 + way),
   its pointer (+ 5 + way) and, on a feature arrow, the feature (5 x the
   trait's number from 1 + the value + 5); a sticky square + 9 + its
   frame; a colored square + 19. Every way of drawing each square is
   compared with the frame in color, blurred as a smoothed frame is, a
   pixel within the tolerance counting for it and any other against. A
   layout's score is the sum of its squares' best, each color group taking
   the color that does best over its squares, and the best layout is read.
   Returns { layout, level, variant, score, cells, slots, shapes, turned,
   zoombinis }: `cells` the layout's with `dir`, `color`, the feature
   (`kind`, `value`, `slot`) and `fit`, the share of the drawing that
   counts for it; `slots` the feature arrows' slots in order and `shapes`
   each group's first shape, as a deal has them; `turned` the arrows that
   point another way than the layout starts them; `seats` the layout's
   launcher seats. `square`, [row, column], is on each Zoombini over the
   grid. `layout` is null when no layout scores above 0. */
function zbShotMaze2(frame, zoombinis) {
  const arc = frame.arc, W = ZB_SHOT_W, H = ZB_SHOT_H, abs = Math.abs;
  const smooth = !!frame.frame, blur = smooth ? frame.shot.blur : 0, tolerance = smooth ? frame.tolerance : 12;
  let colors = frame.frame;
  if (!colors) {
    colors = new Float32Array(W * H * 3).fill(NaN);
    for (let i = 0; i < W * H; i++) {
      const k = frame.keys[i];
      if (k < 0) continue;
      colors[3 * i] = (k >> 12) << 2; colors[3 * i + 1] = ((k >> 6) & 63) << 2; colors[3 * i + 2] = (k & 63) << 2;
    }
  }
  const sprites = decodeBitmapResource(arc.get('tBMP', 5100)).frames;
  const rx = parseRegs(arc.get('REGS', 18000)), ry = parseRegs(arc.get('REGS', 18001)), at = parseRegs(arc.get('REGS', 16000));
  const looks = new Map();
  /* shapes drawn one over another, as points from the square's place */
  const look = shapes => {
    const key = shapes.join(' ');
    if (!looks.has(key)) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const s of shapes) {
        const f = sprites[s - 1];
        x0 = Math.min(x0, -rx[s]); y0 = Math.min(y0, -ry[s]); x1 = Math.max(x1, f.width - rx[s]); y1 = Math.max(y1, f.height - ry[s]);
      }
      const img = { width: x1 - x0, height: y1 - y0, pixels: new Uint8Array((x1 - x0) * (y1 - y0)) };
      for (const s of shapes) {
        const f = sprites[s - 1];
        for (let y = 0; y < f.height; y++) {
          for (let x = 0; x < f.width; x++) {
            const v = f.pixels[y * f.width + x];
            if (v) img.pixels[(y - ry[s] - y0) * img.width + x - rx[s] - x0] = v;
          }
        }
      }
      const pts = zbShotBlurred(img, frame.rgb, blur);
      for (let p = 0; p < pts.length; p += 7) { pts[p] += x0; pts[p + 1] += y0; }
      looks.set(key, pts);
    }
    return looks.get(key);
  };
  const score = (shapes, row, col) => {
    const pts = look(shapes), X = at[2 * (row * 13 + col)], Y = at[2 * (row * 13 + col) + 1];
    let matched = 0, known = 0;
    for (let p = 0; p < pts.length; p += 7) {
      const x = X + pts[p], y = Y + pts[p + 1];
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const o = 3 * (y * W + x);
      if (colors[o] !== colors[o]) continue;
      known++;
      if (abs(colors[o] - pts[p + 2]) + abs(colors[o + 1] - pts[p + 3]) + abs(colors[o + 2] - pts[p + 4]) <= tolerance) matched++;
    }
    return { value: 2 * matched - known, fit: known ? matched / known : 0 };
  };
  /* a square's best drawing in one color: { value, fit, dir, slot } */
  const bestIn = (c, base) => {
    let best = null;
    const keep = (shapes, dir, slot) => {
      const s = score(shapes, c.row, c.col);
      if (!best || s.value > best.value) best = { ...s, dir, slot };
    };
    if (c.type === 1) for (let d = 0; d < 4; d++) keep([2 + d], c.dir, 0);
    else if (c.type >= 2 && c.type <= 4) {
      const ways = [0, 1, 2, 3].filter(d => c.ways[d]), may = ways.length ? ways : [0, 1, 2, 3];
      const under = [base, ...ways.map(d => base + d + 1)];
      for (const d of may) {
        if (c.type !== 2) { keep([...under, base + d + 5], d, 0); continue; }
        for (let slot = 0; slot <= 20; slot++) keep(slot ? [...under, base + d + 5, slot + 10] : [...under, base + d + 5], d, slot);
      }
    } else if (c.type === 5) for (let d = 0; d < 6; d++) keep([base + 9 + d], c.dir, 0);
    else if (c.type === 6) keep([base + 19], c.dir, 0);
    else if (c.type === 7) keep([base + 20], c.dir, 0);
    return best || { value: 0, fit: 0, dir: c.dir, slot: 0 };
  };
  const bases = ZB_MAZE2_COLOR_POOL.slice(2, 9);
  let read = null;
  for (const layout of Object.values(zbMaze2Layouts(arc))) {
    const shapes = new Array(9).fill(0), cells = new Array(layout.cells.length);
    shapes[1] = ZB_MAZE2_COLOR_POOL[1];
    let total = 0;
    for (const group of [...new Set(layout.cells.map(c => c.group))]) {
      const own = layout.cells.map((c, i) => i).filter(i => layout.cells[i].group === group);
      let top = null;
      for (const base of group === 1 ? [shapes[1]] : bases) {
        const each = own.map(i => bestIn(layout.cells[i], base)), value = each.reduce((n, e) => n + e.value, 0);
        if (!top || value > top.value) top = { base, each, value };
      }
      shapes[group] = top.base;
      total += top.value;
      own.forEach((i, k) => {
        const c = layout.cells[i], e = top.each[k];
        cells[i] = { ...c, index: i, start: c.dir, dir: e.dir, fit: e.fit, color: ZB_MAZE2_COLORS[top.base] };
        if (c.type === 2) Object.assign(cells[i], zbMaze2SlotTrait(e.slot), { slot: e.slot });
      });
    }
    if (!read || total > read.score) read = { layout: layout.id, score: total, cells, shapes };
  }
  if (!read || read.score <= 0) return { layout: null, zoombinis };
  const id = read.layout, small = id === ZB_MAZE2_SMALL_LAYOUT;
  const level = small ? 4 : [1, 2, 3, 4].find(l => id >= ZB_MAZE2_FIRST_LAYOUT[l] && id <= ZB_MAZE2_FIRST_LAYOUT[l] + (l === 4 ? 2 : 1));
  // The square a Zoombini floats over. In its bubble it is drawn 6 right of the square's place and 38 above.
  for (const z of zoombinis) {
    let near = 22;
    for (let k = 0; k < 169; k++) {
      const far = Math.hypot(at[2 * k] + 6 - z.x, at[2 * k + 1] - 38 - z.y);
      if (at[2 * k] && far < near) { near = far; z.square = [Math.floor(k / 13), k % 13]; }
    }
  }
  return { ...read, level, variant: small ? 0 : id - ZB_MAZE2_FIRST_LAYOUT[level], seats: zbMaze2Layouts(arc)[id].seats,
    slots: read.cells.filter(c => c.type === 2).map(c => c.slot),
    turned: read.cells.filter(c => c.type >= 2 && c.type <= 4 && c.dir !== c.start), zoombinis };
}

/* What each place's reader finds, by place. */
const ZB_SHOT_PUZZLES = { BRIDGE: zbShotBridge, TUNNELS: zbShotTunnels, MAZE2: zbShotMaze2 };

/* Where a place's Zoombinis come to stand, as x and y pairs: the places a
   smoothed reading tries whether or not a part was found there, and reads
   on less than elsewhere. For a reader in a separate file, its place's are
   in ZB_SHOT_STANDS[archive], a function of the opened archive. */
const ZB_SHOT_STANDS = { PICKER: () => ZB_WAITING.PICKER.at };
/* A place's picture with its fixed pieces drawn on it, for a reading that
   draws the whole scene (zbShotWholeTraits): ZB_SHOT_SCENES[archive] is a
   function of zbShotEnv's result, the picture's indices, the pixels of the
   Zoombinis read (zbShotDrawingFit's `skip`) and the Zoombinis read, and
   its result is the indices with the pieces on, or null. */
const ZB_SHOT_SCENES = {};

/* A place's picture with the pieces of its feature scripts that are in
   the frame drawn on it, for a place with no ZB_SHOT_SCENES entry: the
   indices, or null where none is in the frame. Each script of the place's
   archive is tried at its first and its last tick, a piece at rest, with
   its sprites placed by zbFeaturePlaced. A tick is drawn when most of it
   is in view, and where `skip` (the Zoombinis read) leaves 20 pixels or
   more of it, it fits the frame at `fit` or more and better than the
   picture under it. So a piece missing from the frame, or one that looks
   as the picture does, is left out. Mudball Wall's launcher plank (NET
   SCRB 8005), under the Zoombini standing on it, is one such piece, and
   Hotel Dimensia's open door behind a Zoombini in the doorway another. */
function zbShotSceneShown(env, pixels, skip = null, fit = 0.75) {
  const arc = env.arc, sheets = new Map(), out = Uint8Array.from(pixels);
  let drawn = 0;
  for (const { id } of arc.list('SCRB')) {
    const script = parseScript(arc.get('SCRB', id), 'SCRB'), s = zbFeatureSheet(arc, id, script);
    if (!s) continue;
    if (!sheets.has(s.id)) {
      const frames = decodeBitmapResource(arc.get('tBMP', s.id)).frames;
      sheets.set(s.id, { frames, regs: regsFor(arc, frames.length) });
    }
    const { frames, regs } = sheets.get(s.id), { ticks } = zbFeaturePlaced(script, frames, regs);
    const tried = new Set();
    for (const tick of [ticks[0], ticks[ticks.length - 1]]) {
      if (!tick || !tick.length || tried.has(tick)) continue;
      tried.add(tick);
      const pieces = tick.filter(p => p.width && p.height).map(p => ({ sprite: frames[p.shape - 1], x: p.x, y: p.y }));
      if (!pieces.length) continue;
      const d = zbShotDrawing(env, pieces), f = zbShotDrawingFit(env, d, 0, 0, skip);
      if (zbShotDrawingFit(env, d, 0, 0).shown < 0.5 || f.known < 20 || f.fit < fit || f.value <= zbShotPictureFit(env, d, 0, 0, skip).value) continue;
      for (const p of pieces) {
        for (let y = 0; y < p.sprite.height; y++) {
          for (let x = 0; x < p.sprite.width; x++) {
            const v = p.sprite.pixels[y * p.sprite.width + x], X = p.x + x, Y = p.y + y;
            if (v && X >= 0 && Y >= 0 && X < ZB_SHOT_W && Y < ZB_SHOT_H) out[Y * ZB_SHOT_W + X] = v;
          }
        }
      }
      drawn++;
    }
  }
  return drawn ? out : null;
}

/* The pixels of the walls in front of the Zoombinis in the Stone Cold Caves,
   SCRB 9000-9006 on tBMP 9000, or null at another place. */
function zbShotWalls(place, arc) {
  if (place !== 'TUNNELS') return null;
  const out = new Uint8Array(ZB_SHOT_W * ZB_SHOT_H), frames = decodeBitmapResource(arc.get('tBMP', 9000)).frames;
  for (let id = 9000; id <= 9006; id++) {
    for (const r of zbFeatureTicks(parseScript(arc.get('SCRB', id), 'SCRB')).find(t => t.records.length).records) {
      const f = frames[r.shape - 1];
      if (f) for (let i = 0; i < f.pixels.length; i++) {
        const x = r.x + i % f.width, y = r.y + Math.floor(i / f.width);
        if (f.pixels[i] && x >= 0 && y >= 0 && x < ZB_SHOT_W && y < ZB_SHOT_H) out[y * ZB_SHOT_W + x] = 1;
      }
    }
  }
  return out;
}

function zbShotStands(place, arc) {
  if (place === 'TUNNELS') return ZB_TUNNELS_CAVES.at.flat();
  if (place === 'BRIDGE') return [...ZB_BRIDGE_ARRIVALS.upper.at, ...ZB_BRIDGE_ARRIVALS.lower.at];
  return ZB_SHOT_STANDS[place] ? ZB_SHOT_STANDS[place](arc) : [];
}
