/* zb-shot-remake-floor.js -- Stone Rise's floor in a screenshot of the
   2015 remake: each stone's look, its symbol and its connectors.
   =========================================================================
   Needs zb-raster.js, and the floor of zb-remake-scene.js (zbSceneFloor).

   In the scene file every stone is the same placeholder, and its look in
   play comes from the game's code. So each look possible for a stone is
   compared with the screenshot at the stone's place, and the nearest is
   the reading:
     plain    the bare stone
     empty    an outline, a place for a Zoombini
     lit      an outline and a glow, a place with a Zoombini joined up to
              the start
     white    the same with a white outline
     solid    the start, a solid stone at the right edge
     symbol   hair, eyes, nose or feet, dark, or lit with the glow
   The stone under it is any of three. A connector is on a stone's upper
   left, left or lower left edge, dark or lit.

   The scene is found on a picture 256 wide, so the placement of a cropped
   screenshot can be a few pixels off. The placement is mended first, on the
   seams between the stones.

   Pure code. LOAD ORDER: after zb-raster.js and zb-remake-scene.js. */

const ZB_FLOOR_SYMBOLS = ['hair', 'eyes', 'nose', 'feet'];
const ZB_FLOOR_EDGES = ['upLeft', 'left', 'downLeft'];
const ZB_FLOOR_LOOKS = [
  { look: 'plain' },
  { look: 'empty', glow: 'glowEmpty' }, { look: 'lit', glow: 'glowLit' }, { look: 'white', glow: 'glowWhite' },
  { look: 'solid', glow: 'solid' },
  ...ZB_FLOOR_SYMBOLS.map(s => ({ look: 'symbol', symbol: s, lit: false, glyph: s })),
  ...ZB_FLOOR_SYMBOLS.map(s => ({ look: 'symbol', symbol: s, lit: true, glow: 'glowLit', glyph: s + 'Lit' })),
];

/* The floor in a screenshot. `shot` is the trimmed screenshot
   ({ rgba, width, height }), `fit` its placement in the scene's drawing
   ({ x0, y0, scale }), `gain` zbRemakeShotBackdrop's, `view` the matrix from
   the scene to its drawing and `floor` zbSceneFloor's. `pics` is a Map from a
   sprite's name in floor.sprites to a step ({ img, src, matrix }) in the
   sprite's units, and `cover` a list of { z, steps }, what is in front of the
   stones farther than z (zbRemakeFloorCover).
   `opts.zoombinis` is a Uint8Array at the screenshot's size, 1 on a
   Zoombini, for the pixels left out of the comparison. With `opts.placed`
   the placement is kept. Returns { fit, tiles }, a tile
   { row, col, x, y, wide, stone, look, symbol, lit, seen, lead, edges }, wide
   how far apart the stones of a row are in the screenshot, seen the
   share of the stone in view, lead how much worse the next look fits (a
   color's difference a pixel) and edges { upLeft, left, downLeft }, each
   null, 'dark' or 'lit'. A tile out of the picture is left out. A
   stone nearly all out of view is plain, with `unread` true. */
function zbRemakeFloorRead(shot, fit, gain, view, floor, pics, cover, opts = {}) {
  const W = shot.width, H = shot.height, px = shot.rgba, CAP = 120, hidden = opts.zoombinis;
  const baseOf = f => zbRasterMul([1 / f.scale, 0, 0, 1 / f.scale, -f.x0 / f.scale, -f.y0 / f.scale], view);
  const boxOf = (t, base) => {
    const m = zbRasterMul(base, t.parts.stone.matrix), kx = Math.abs(m[0]), ky = Math.abs(m[3]);
    const x0 = Math.max(0, Math.floor(m[4] - 92 * kx)), y0 = Math.max(0, Math.floor(m[5] - 58 * ky));
    const x1 = Math.min(W, Math.ceil(m[4] + 84 * kx)), y1 = Math.min(H, Math.ceil(m[5] + 58 * ky));
    return x1 - x0 > 4 && y1 - y0 > 4 ? { x0, y0, w: x1 - x0, h: y1 - y0 } : null;
  };
  // A part alone in a box of the screenshot, premultiplied.
  const drawn = (name, matrix, box, base) => {
    const pic = zbRasterNew(box.w, box.h), p = pics.get(name);
    if (p) zbRasterStep(pic, { img: p.img, src: p.src, alpha: 1, blend: 0 }, zbRasterMul([1, 0, 0, 1, -box.x0, -box.y0], zbRasterMul(base, zbRasterMul(matrix, p.matrix))));
    return pic.acc;
  };
  const over = (acc, top) => {
    for (let i = 0; i < acc.length; i += 4) {
      const keep = 1 - top[i + 3] / 255;
      if (keep === 1) continue;
      for (let q = 0; q < 4; q++) acc[i + q] = top[i + q] + acc[i + q] * keep;
    }
  };
  // The difference at a pixel, capped: acc's at i, the screenshot's at o.
  const off = (acc, i, o) => Math.min(CAP, Math.abs(gain[0][0] * acc[i] + gain[0][1] - px[o])
    + Math.abs(gain[1][0] * acc[i + 1] + gain[1][1] - px[o + 1]) + Math.abs(gain[2][0] * acc[i + 2] + gain[2][1] - px[o + 2]));
  const pixelAt = (box, i) => (box.y0 + ((i / box.w) | 0)) * W + box.x0 + i % box.w;

  // The looks of the tiles at a placement. Pixels under a possible connector,
  // under the scene's front and on a Zoombini are left out.
  const looksAt = (f, tiles) => {
    const base = baseOf(f), join = new Uint8Array(W * H), boxes = new Map(), out = [];
    // The depth of the nearest thing at each pixel, stones and what is in
    // front of them.
    const nearest = new Float32Array(W * H).fill(Infinity);
    for (const c of cover) {
      const pic = zbRasterNew(W, H);
      zbRasterSteps(pic, c.steps, base);
      for (let o = 0; o < W * H; o++) if (pic.acc[4 * o + 3] > 8 && c.z < nearest[o]) nearest[o] = c.z;
    }
    for (const t of floor.tiles) {
      const box = boxOf(t, base);
      if (!box) continue;
      boxes.set(t, box);
      const top = drawn('stone1', t.parts.stone.matrix, box, base), z = t.parts.stone.z;
      for (let i = 0; i < box.w * box.h; i++) if (top[4 * i + 3] > 128) { const o = pixelAt(box, i); if (z < nearest[o]) nearest[o] = z; }
      for (const e of ZB_FLOOR_EDGES) {
        if (!t.near[e]) continue;
        const acc = drawn(e, t.parts[e].matrix, box, base);
        for (let i = 0; i < box.w * box.h; i++) if (acc[4 * i + 3] > 12) join[pixelAt(box, i)] = 1;
      }
    }
    for (const t of tiles) {
      const box = boxes.get(t);
      if (!box) continue;
      const stones = ['stone1', 'stone2', 'stone3'].map(s => drawn(s, t.parts.stone.matrix, box, base)), parts = new Map(), at = [];
      const part = (name, where) => { if (!parts.has(name)) parts.set(name, drawn(name, t.parts[where].matrix, box, base)); return parts.get(name); };
      for (let i = 0; i < box.w * box.h; i++) {
        if (stones[0][4 * i + 3] < 250) continue;
        const o = pixelAt(box, i);
        if (!join[o] && nearest[o] >= t.parts.stone.z && !(hidden && hidden[o])) at.push(4 * i, 4 * o);
      }
      // A stone's top is about 0.7 of its sprite's box.
      const mid = zbRasterMul(base, t.parts.stone.matrix), full = 156 * 91 * 0.7 * Math.abs(mid[0] * mid[3]);
      const read = { row: t.row, col: t.col, x: mid[4], y: mid[5], tile: t, box, wide: 143 * Math.abs(mid[0]), seen: Math.min(1, at.length / 2 / full), stone: 1, look: 'plain', off: 0, lead: 0, unread: true };
      if (read.seen >= 0.04) {
        const scores = ZB_FLOOR_LOOKS.map(L => {
          let best = null;
          for (let s = 0; s < 3; s++) {
            const acc = Float32Array.from(stones[s]);
            if (L.glow) over(acc, part(L.glow, 'glow'));
            if (L.glyph) over(acc, part(L.glyph, 'glyph'));
            let sum = 0;
            for (let j = 0; j < at.length; j += 2) sum += off(acc, at[j], at[j + 1]);
            if (!best || sum < best.sum) best = { sum, stone: s + 1, L };
          }
          best.sum /= at.length / 2;
          return best;
        }).sort((a, b) => a.sum - b.sum);
        Object.assign(read, { unread: false, stone: scores[0].stone, ...scores[0].L, off: scores[0].sum, lead: scores[1].sum - scores[0].sum, next: scores[1].L });
      }
      out.push(read);
    }
    return { base, nearest, out };
  };

  // The mean difference of the stones as read from the screenshot at a placement.
  const offAt = (f, reads) => {
    const base = baseOf(f);
    let sum = 0, n = 0;
    for (const r of reads) {
      const acc = drawn('stone' + r.stone, r.tile.parts.stone.matrix, r.box, base);
      if (r.glow) over(acc, drawn(r.glow, r.tile.parts.glow.matrix, r.box, base));
      if (r.glyph) over(acc, drawn(r.glyph, r.tile.parts.glyph.matrix, r.box, base));
      for (let i = 0; i < r.box.w * r.box.h; i++) {
        if (acc[4 * i + 3] < 250) continue;
        const o = pixelAt(r.box, i);
        if (hidden && hidden[o]) continue;
        sum += off(acc, 4 * i, 4 * o); n++;
      }
    }
    return n ? sum / n : Infinity;
  };
  let at = { ...fit };
  if (!opts.placed) for (const steps of [[3, 1.5], [1, 0.5]]) {
    const reads = looksAt(at, floor.tiles.filter((t, i) => i % 3 === 0)).out.filter(r => r.seen > 0.6);
    let cur = offAt(at, reads);
    for (const step of steps) for (let it = 0, moved = true; it < 4 && moved; it++) {
      moved = false;
      for (const [dx, dy, ds] of [[step, 0, 0], [-step, 0, 0], [0, step, 0], [0, -step, 0], [0, 0, step], [0, 0, -step]]) {
        // A step of size is that many pixels at the picture's edge, about its middle.
        const scale = at.scale * (1 + 2 * ds / W);
        const f = { ...at, scale, x0: at.x0 + dx * at.scale + (at.scale - scale) * W / 2, y0: at.y0 + dy * at.scale + (at.scale - scale) * H / 2 };
        const s = offAt(f, reads);
        if (s < cur) { cur = s; at = f; moved = true; }
      }
    }
  }

  const { base, nearest, out } = looksAt(at, floor.tiles);
  // The connectors, over the stones as read, the farthest first.
  const whole = zbRasterNew(W, H);
  const parts = out.flatMap(r => [[r, 'stone', 'stone' + r.stone], [r, 'glow', r.glow], [r, 'glyph', r.glyph]]).filter(p => p[2]);
  for (const [r, k, name] of parts.sort((a, b) => b[0].tile.parts[b[1]].z - a[0].tile.parts[a[1]].z)) {
    const p = pics.get(name);
    if (p) zbRasterStep(whole, { img: p.img, src: p.src, alpha: 1, blend: 0 }, zbRasterMul(base, zbRasterMul(r.tile.parts[k].matrix, p.matrix)));
  }
  const c = new Float32Array(4);
  for (const r of out) {
    r.edges = {}; r.edgeLeads = {};
    for (const e of ZB_FLOOR_EDGES) {
      r.edges[e] = null; r.edgeLeads[e] = 0;
      if (!r.tile.near[e]) continue;
      const { box } = r, dark = drawn(e, r.tile.parts[e].matrix, box, base), lit = drawn(e + 'Lit', r.tile.parts[e].matrix, box, base), sums = [0, 0, 0];
      let n = 0, area = 0;
      for (let i = 0; i < box.w * box.h; i++) {
        if (dark[4 * i + 3] < 200) continue;
        area++;
        const o = pixelAt(box, i);
        if (nearest[o] < r.tile.parts[e].z || (hidden && hidden[o])) continue;
        n++;
        for (let j = 0; j < 3; j++) {
          const top = [null, dark, lit][j], keep = top ? 1 - top[4 * i + 3] / 255 : 1;
          for (let q = 0; q < 3; q++) c[q] = (top ? top[4 * i + q] : 0) + whole.acc[4 * o + q] * keep;
          sums[j] += off(c, 0, 4 * o);
        }
      }
      const order = [0, 1, 2].sort((a, b) => sums[a] - sums[b]);
      r.edges[e] = area && n > 0.3 * area ? [null, 'dark', 'lit'][order[0]] : null;
      r.edgeLeads[e] = n ? (sums[order[1]] - sums[order[0]]) / n : 0;
    }
  }
  return { fit: at, tiles: out };
}

/* The scene's draw list with its floor as read: each stone's parts with the
   sprites of its look, in place of the placeholder's. */
function zbRemakeFloorItems(scene, read) {
  const { floor } = scene, sprite = new Map(), added = [];
  const byTile = new Map(read.tiles.map(r => [r.tile, r]));
  for (const t of floor.tiles) {
    const r = byTile.get(t) || { stone: 1, edges: {} };
    sprite.set(t.parts.stone.go, floor.sprites['stone' + r.stone]);
    sprite.set(t.parts.glow.go, r.glow ? floor.sprites[r.glow] : null);
    sprite.set(t.parts.glyph.go, r.glyph ? floor.sprites[r.glyph] : null);
    for (const e of ZB_FLOOR_EDGES) if (r.edges[e]) added.push([t.parts[e], floor.sprites[r.edges[e] === 'lit' ? e + 'Lit' : e]]);
  }
  const items = [];
  let like = null;
  for (const it of scene.items) {
    if (!sprite.has(it.go)) { items.push(it); continue; }
    like = like || it;
    if (sprite.get(it.go)) items.push({ ...it, ...sprite.get(it.go) });
  }
  if (like) for (const [p, s] of added) items.push({ ...like, ...s, go: p.go, matrix: p.matrix, z: p.z, name: 'Connection' });
  return items.sort((p, q) => p.layer - q.layer || p.order - q.order || q.z - p.z);
}

/* The remake's stone for a cell of the 1996 field. Both fields are 13 rows,
   the odd ones half a stone to the left. A 1996 row is 9 cells, counted from
   the right. A remake row is 9 or 10 stones here, counted from the left, and
   the tenth is past the right end of the 1996 field. */
function zbRemakeFloorTile(floor, cell) {
  const row = Math.floor(cell / 9), col = 8 - cell % 9;
  return floor.tiles.find(t => t.row === row && t.col === col) || null;
}

/* The remake's Stone Rise with the field as read in a 1996 screenshot
   (zbShotSlides's result): { scene, note, spots }. `spots` is a Map from
   each Zoombini on a stone to its place [x, y] in the world. A stone to
   stand on has the outline, lit where the 1996 one is red or blue. A base
   is a solid stone, and a joining stone has its symbol, dark or lit. A
   plain joining stone has no symbol, and lit it has the lit outline. A
   connector is lit between two lit stones. An unread cell is a plain stone. */
function zbRemakeStones(scene, puzzle) {
  const { cells, kinds, standing } = puzzle, { floor } = scene, reads = new Map(), spots = new Map();
  const lookOf = (look, symbol = null, lit = false) => ZB_FLOOR_LOOKS.find(L => L.look === look && (!symbol || (L.symbol === symbol && L.lit === lit)));
  const lit = cells.map(c => c.look === 'red' || c.look === 'blue');
  cells.forEach((c, i) => {
    const tile = zbRemakeFloorTile(floor, i), kind = kinds[i];
    const L = kind === 'base' ? lookOf('solid') : kind === 'join' && c.icon >= 0 ? lookOf('symbol', ZB_FLOOR_SYMBOLS[c.icon], lit[i])
      : kind === 'stone' ? lookOf(lit[i] ? 'lit' : 'empty') : (kind === 'join' || kind === 'risen') && lit[i] ? lookOf('lit') : lookOf('plain');
    reads.set(tile, { tile, stone: 1 + (2 * tile.row + tile.col) % 3, ...L, edges: {} });
  });
  cells.forEach((c, i) => c.arcs.forEach((arc, k) => {
    const n = zbShotSlidesNeighbor(i, k);
    if (n < 0) return;
    // An arc under a Zoombini is a link here on the same terms as in zbShotSlidesField.
    const pair = [kinds[i], kinds[n]].sort().join(' ');
    if (!arc && !(arc == null && (pair === 'join stone' || pair === 'base base' || pair === 'base stone'))) return;
    const a = zbRemakeFloorTile(floor, i), b = zbRemakeFloorTile(floor, n);
    for (const [from, to] of [[a, b], [b, a]]) for (const e of ZB_FLOOR_EDGES) if (from.near[e] === to) reads.get(from).edges[e] = lit[i] && lit[n] ? 'lit' : 'dark';
  }));
  for (const { cell, zoombini } of standing) { const t = zbRemakeFloorTile(floor, cell); spots.set(zoombini, [t.x, t.y]); }
  const unread = kinds.filter(k => k == null).length;
  return { scene: { ...scene, items: zbRemakeFloorItems(scene, { tiles: [...reads.values()] }) }, spots,
    note: 'The stones and the Zoombinis on them are as read.'
      + (unread === 1 ? ' One stone is unread. It is plain here.' : unread ? ` There are ${unread} unread stones. They are plain here.` : '')
      + (cells.some(c => c.height) ? ' In the screenshot some stones have risen. They are flat here.' : '') };
}

/* The other way: a floor read in the remake (zbRemakeFloorRead) as the 1996
   field for zb1996Scene, { cells, kinds, standing, past }, `standing` with
   the Zoombinis of `zoombinis` at their stones (zbRemakeFloorPaths). `past`
   is how many stones of a path have no cell. Where a path reaches the tenth
   stone of a row, every path is one stone to the left, if none is lost. */
function zbRemakeStonesRead(read, zoombinis) {
  const used = read.tiles.filter(r => r.look !== 'plain'), cols = used.map(r => r.col);
  const shift = cols.includes(9) && !cols.includes(0) ? 1 : 0, cellOf = new Map(), standing = [];
  const cells = Array.from({ length: 13 * 9 }, () => ({ look: 'none', outline: null, icon: null, arcs: [null, null, null], height: 0 })), kinds = cells.map(() => 'none');
  for (const r of used) {
    const col = r.col - shift, i = 9 * r.row + 8 - col;
    if (col < 0 || col > 8 || r.row > 12) continue;
    cellOf.set(r.tile, i);
    const lit = r.look === 'lit' || r.look === 'solid' || (r.look === 'symbol' && r.lit);
    cells[i] = { look: lit ? 'red' : 'gray', outline: !lit && r.look !== 'symbol', icon: r.look === 'symbol' ? ZB_FLOOR_SYMBOLS.indexOf(r.symbol) : -1, arcs: [false, false, false], height: 0 };
    kinds[i] = r.look === 'symbol' ? 'join' : r.look === 'solid' ? 'base' : 'stone';
    if (r.zoombini != null) standing.push({ cell: i, zoombini: zoombinis[r.zoombini] });
  }
  for (const r of read.tiles) for (const e of ZB_FLOOR_EDGES) {
    const a = cellOf.get(r.tile), b = r.edges[e] ? cellOf.get(r.tile.near[e]) : null;
    if (a == null || b == null) continue;
    for (let k = 0; k < 3; k++) for (const [from, to] of [[a, b], [b, a]]) if (zbShotSlidesNeighbor(from, k) === to) cells[from].arcs[k] = true;
  }
  return { cells, kinds, standing, past: used.length - cellOf.size };
}

/* What is in front of the stones, as { z, item }: the items after the first
   stone that are no part of one. A cliff's edge between two rows is in front
   of the stones farther than its z, and an item of a later layer or order is
   in front of them all. */
function zbRemakeFloorCover(scene) {
  const parts = new Set(scene.floor.tiles.flatMap(t => Object.values(t.parts).map(p => p.go)));
  const first = scene.items.findIndex(it => parts.has(it.go)), stone = scene.items[first];
  return scene.items.slice(first).filter(it => !parts.has(it.go))
    .map(it => ({ item: it, z: it.layer === stone.layer && it.order === stone.order ? it.z : -Infinity }));
}

/* The paths on the floor: the stones joined by connectors, each path
   { places, symbols, start, line }. A place is a stone with an outline, with
   `zoombini` the index of the one standing on it, or null. A symbol is a
   stone with `joins`, the stones next to it on the path. `line` is the
   stones from left to right where the path is one row, and otherwise null.
   `zoombinis` are zbRemakeShotZoombinis's, each with its feet at (x, y). */
function zbRemakeFloorPaths(read, zoombinis = []) {
  const byTile = new Map(read.tiles.map(r => [r.tile, r])), next = new Map(read.tiles.map(r => [r, []]));
  for (const r of read.tiles) for (const e of ZB_FLOOR_EDGES) if (r.edges[e]) {
    const o = byTile.get(r.tile.near[e]);
    if (o) { next.get(r).push(o); next.get(o).push(r); }
  }
  for (const r of read.tiles) r.zoombini = null;
  zoombinis.forEach((z, i) => {
    let best = null;
    for (const r of read.tiles) {
      const dx = Math.abs(z.x - r.x) / r.wide, dy = Math.abs(z.y - r.y) / r.wide;
      if (r.look !== 'plain' && r.look !== 'solid' && dx < 0.3 && dy < 0.25 && (!best || dx + dy < best.d)) best = { r, d: dx + dy };
    }
    if (best) best.r.zoombini = i;
  });
  const done = new Set(), paths = [];
  for (const r of read.tiles) {
    if (done.has(r) || r.look === 'plain') continue;
    const group = [], queue = [r];
    done.add(r);
    while (queue.length) {
      const q = queue.pop();
      group.push(q);
      for (const o of next.get(q)) if (!done.has(o)) { done.add(o); queue.push(o); }
    }
    group.sort((a, b) => a.row - b.row || a.col - b.col);
    const places = group.filter(q => ['empty', 'lit', 'white'].includes(q.look)), symbols = group.filter(q => q.look === 'symbol');
    if (!places.length && !symbols.length) continue;
    paths.push({ places, symbols: symbols.map(q => ({ stone: q, joins: next.get(q) })), start: group.some(q => q.look === 'solid'), line: group.every(q => q.row === group[0].row) ? group : null });
  }
  return paths;
}
