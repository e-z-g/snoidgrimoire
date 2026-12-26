/* zb-remake-scene.js -- what a scene of the 2015 remake draws as it opens:
   its sprites and its uniSWF clips, each placed in the world, in the order
   Unity draws them, and the camera's view.
   =========================================================================
   A scene file (level<n>) has GameObjects, each with a Transform and its
   components. A GameObject draws only where it and every parent are active.
   Each Transform has a local position, rotation and scale and a parent
   (m_Father). The world matrix is the parent's world matrix times the
   local one. The scenes are flat, so a rotation is read about z only.
   A SpriteRenderer draws its Sprite with the sprite's pivot at the origin,
   m_Rect's size divided by m_PixelsToUnits in world units, y up.
   A MovieClipBehaviour (pumpkin.swf, doc/remake/uniswf.md in the
   workbench) draws a clip of a .swf in Resources, in Flash's pixels with y
   down, scaled by its drawScale, on its MeshRenderer's sorting layer and
   order. Its frame is gotoAndStopLabel's or gotoAndStopFrame's, else the
   first.
   Unity sorts by sorting layer (TagManager's order), then order in layer,
   then distance from the camera, farthest first. A UI canvas lays its
   RectTransforms out on the screen, so a GameObject under a Canvas is left
   out, and so is one with no SpriteRenderer or clip.
   The scene's code moves things, turns them on and off and sets clips'
   frames as it runs, and the reader does none of that.

   The reader is given an accessor:
     api.objects(file)        [{ pathId, classId }]
     api.read(file, pathId)   a Promise of the object's fields, a
                              MonoBehaviour's with its script's fields
                              where the layouts are open
     api.target(file, pptr)   { file, pathId } or null
   =========================================================================
   Pure: no DOM. LOAD ORDER: after zb-unity.js. */

/* A 2D affine matrix [a, b, c, d, tx, ty]: (x, y) -> (a x + c y + tx, b x + d y + ty). */
function zbSceneMul(m, n) {
  return [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
}

/* A Transform's local matrix about z, and its z. */
function zbSceneLocal(t) {
  const q = t.m_LocalRotation, p = t.m_LocalPosition, s = t.m_LocalScale;
  // The rotation's xy block, from the quaternion's full matrix.
  const r00 = 1 - 2 * (q.y * q.y + q.z * q.z), r01 = 2 * (q.x * q.y - q.z * q.w);
  const r10 = 2 * (q.x * q.y + q.z * q.w), r11 = 1 - 2 * (q.x * q.x + q.z * q.z);
  return { m: [r00 * s.x, r10 * s.x, r01 * s.y, r11 * s.y, p.x, p.y], z: p.z, sz: s.z };
}

/* The scene's draw list: { camera: { x, y, size } or null, items }, each
   item { kind: 'sprite', file, pathId, matrix, color, flipX, flipY } or
   { kind: 'clip', swf, symbol, label, frame, matrix, color }, with name
   (the GameObject's), layer, order and z, in drawing order. With root, a
   GameObject's path id, the list is of that GameObject and the ones under
   it, as for a prefab in Resources, and the root's position counts as well.
   Each item has `go`, its GameObject's path id. At Stone Rise the result has
   `floor` too (zbSceneFloor), the stones with each one's parts, and at
   Titanic Tattooed Toads `pond` (zbScenePond), the pads and their sprites. */
async function zbRemakeScene(file, api, sortingLayers = [], root = null) {
  const objs = api.objects(file);
  const byId = new Map(objs.map(o => [o.pathId, o]));
  const read = new Map();
  const get = async id => {
    if (!read.has(id)) read.set(id, await api.read(file, id));
    return read.get(id);
  };
  const local = pptr => pptr && pptr.m_FileID === 0 && byId.has(pptr.m_PathID) ? pptr.m_PathID : null;

  // Every GameObject's components, and every Transform's world matrix.
  const gos = new Map(), transformOf = new Map();
  if (root == null) { for (const o of objs) if (o.classId === 1) gos.set(o.pathId, await get(o.pathId)); }
  else for (const stack = [root]; stack.length;) {
    // The GameObjects under the root, through each Transform's children.
    const g = stack.pop(), go = await get(g);
    gos.set(g, go);
    for (const c of go.m_Component || []) {
      const cid = local(c.component);
      if (cid == null || ![4, 224].includes(byId.get(cid).classId)) continue;
      for (const child of (await get(cid)).m_Children || []) {
        const ct = local(child), cg = ct != null && local((await get(ct)).m_GameObject);
        if (cg != null && cg !== false) stack.push(cg);
      }
    }
  }
  const comps = new Map();   // GameObject id -> [{ id, classId }]
  for (const [id, go] of gos) {
    const list = [];
    for (const c of go.m_Component || []) {
      const cid = local(c.component);
      if (cid != null) list.push({ id: cid, classId: byId.get(cid).classId });
    }
    comps.set(id, list);
    const t = list.find(c => c.classId === 4 || c.classId === 224);
    if (t) transformOf.set(id, t.id);
  }
  const goOfTransform = new Map([...transformOf].map(([g, t]) => [t, g]));
  const world = new Map();
  const worldOf = async tid => {
    if (world.has(tid)) return world.get(tid);
    const t = await get(tid), l = zbSceneLocal(t), father = root == null || goOfTransform.get(tid) !== root ? local(t.m_Father) : null;
    let w;
    if (father == null) w = { m: l.m, z: l.z, sz: l.sz, active: true, canvas: false };
    else {
      const f = await worldOf(father);
      w = { m: zbSceneMul(f.m, l.m), z: f.z + l.z * f.sz, sz: f.sz * l.sz, active: f.active, canvas: f.canvas };
    }
    const g = goOfTransform.get(tid);
    if (g != null) {
      w.active = w.active && !!gos.get(g).m_IsActive;
      w.canvas = w.canvas || comps.get(g).some(c => c.classId === 223);
      w.name = gos.get(g).m_Name;
    }
    world.set(tid, w);
    return w;
  };

  // A renderer's layer id is signed, and TagManager's unsigned.
  const layerRank = new Map(sortingLayers.map((l, i) => [l.uniqueID >>> 0, i]));
  const items = [];
  let camera = null;
  for (const [g, list] of comps) {
    const tid = transformOf.get(g);
    if (tid == null) continue;
    const w = await worldOf(tid);
    if (!w.active || w.canvas) continue;
    const renderer = list.find(c => c.classId === 23);
    for (const c of list) {
      if (c.classId === 20) {
        const cam = await get(c.id);
        if (cam.m_Enabled && cam.orthographic && !camera) camera = { x: w.m[4], y: w.m[5], size: cam['orthographic size'], name: w.name };
      } else if (c.classId === 212) {
        const r = await get(c.id), at = api.target(file, r.m_Sprite);
        if (!r.m_Enabled || !at) continue;
        items.push({ kind: 'sprite', file: at.file, pathId: at.pathId, matrix: w.m, color: r.m_Color, flipX: !!r.m_FlipX, flipY: !!r.m_FlipY,
          go: g, name: w.name, layer: layerRank.get(r.m_SortingLayerID >>> 0) ?? 0, order: r.m_SortingOrder, z: w.z });
      } else if (c.classId === 114) {
        const b = await get(c.id);
        if (!b || !b.m_Enabled || typeof b.swf !== 'string' || typeof b.symbolName !== 'string' || !b.symbolName) continue;
        const r = renderer ? await get(renderer.id) : null;
        if (r && !r.m_Enabled) continue;
        const s = b.drawScale || { x: 1, y: 1 };
        // Flash's y is downward, and flipY is for the clip upside down.
        const m = zbSceneMul(w.m, [s.x, 0, 0, b.flipY ? s.y : -s.y, 0, 0]);
        items.push({ kind: 'clip', swf: b.swf, symbol: b.symbolName, label: b.gotoAndStopLabel || null, frame: b.gotoAndStopFrame || 0,
          matrix: m, color: b.colorTransform || null, go: g, name: w.name,
          layer: r ? layerRank.get(r.m_SortingLayerID >>> 0) ?? 0 : 0, order: r ? r.m_SortingOrder : 0, z: w.z });
      }
    }
  }
  // Unity's order is the layer, the order in layer, then the farther (larger z) first. Ties stay in the file's order.
  items.sort((p, q) => p.layer - q.layer || p.order - q.order || q.z - p.z);
  return { camera, items, arrival: root == null ? await zbSceneArrival(gos, comps, transformOf, get, local, worldOf) : null,
    floor: root == null ? await zbSceneFloor(file, api, comps, transformOf, get, local, worldOf) : null,
    pond: root == null ? await zbScenePond(file, api, comps, transformOf, get, local, worldOf) : null,
    lair: root == null ? await zbSceneLair(gos, comps, transformOf, get, local, worldOf) : null };
}

/* The Lion's Lair's sixteen stones, as [x, y] in the world, from the ledge
   to the far end of the path, or null for any other scene. They are the
   _slots of the DestinationGroup on the GameObject TileSpots, whose first
   is the far end. */
async function zbSceneLair(gos, comps, transformOf, get, local, worldOf) {
  for (const [g, go] of gos) {
    if (go.m_Name !== 'TileSpots') continue;
    for (const c of comps.get(g)) {
      const v = c.classId === 114 ? await get(c.id) : null;
      if (!v || !Array.isArray(v._slots) || v._slots.length !== 16) continue;
      const stones = [];
      for (const s of v._slots) { const w = await worldOf(transformOf.get(local(s.marker))); stones.unshift([w.m[4], w.m[5]]); }
      return stones;
    }
  }
  return null;
}

/* The remake's Lion's Lair with the Zoombinis on the stones as in a 1996
   screenshot (zbShotCaves's result): { scene, note, spots }, `spots` a Map
   from each of them to its place in the world. The path is sixteen stones
   from the ledge in both games. The lights over the stones (Highlight) are
   left out, since the remake lights them only as a Zoombini is carried. */
function zbRemakeLair(scene, puzzle) {
  const spots = new Map();
  puzzle.stones.forEach((z, i) => { if (z) spots.set(z, scene.lair[i]); });
  return { scene: { ...scene, items: scene.items.filter(it => it.name !== 'Highlight') }, spots,
    note: `${spots.size ? 'Each Zoombini on the path is on the same stone as in the screenshot. ' : ''}The symbols on the wall and the pegs are not drawn as read.` };
}

/* The remake's ferry for a 1996 band: { scene, note, spots }. The remake has
   one raft a level and the 1996 game twenty in all, so no seat of a 1996
   raft has its match there. `spots` is empty. The lights over the seats
   (Highlight) are left out, as at the Lion's Lair. */
function zbRemakeDock(scene) {
  return { scene: { ...scene, items: scene.items.filter(it => it.name !== 'Highlight') }, spots: new Map(),
    note: 'Nobody is seated here. The two games have different rafts.' };
}

/* The pads of Titanic Tattooed Toads. In the scene file every pad is a
   placeholder (a one-notch pad with an aqua cross), and its look in play
   comes from the game's code as a level starts (ToadsTileGridView's
   SetLilies and SetFlowers). The fields of the ToadsTileGridView are its
   rows (_rowsInGrid), the four pad shapes' sprites (_lilySprites) and the
   fifteen marks' (_flowerSprites, 5 x pattern + color). The fields of each
   tile in a row (_tilesInRow) are the renderers of its pad and its mark.
   Returns { pads, shapes, marks } or null for any other scene. A pad is
   { row, col, pad, mark }, rows from the top and columns from the left,
   `pad` and `mark` the GameObjects' path ids. `shapes` is the four sprites
   in the game's order, and `marks` is { <pattern>_<color>: sprite }, from
   the sprites' names. A sprite is { file, pathId }. */
async function zbScenePond(file, api, comps, transformOf, get, local, worldOf) {
  const goOf = new Map();   // a component's GameObject
  let view = null;
  for (const [g, list] of comps) for (const c of list) {
    goOf.set(c.id, g);
    if (c.classId !== 114 || view) continue;
    const v = await get(c.id);
    if (v && v._lilySprites && v._flowerSprites && v._rowsInGrid) view = v;
  }
  if (!view) return null;
  const rows = [];
  for (const r of view._rowsInGrid) {
    const row = [];
    for (const t of (await get(local(r)))._tilesInRow) {
      const tile = await get(local(t)), pad = goOf.get(local(tile._lilySprite)), mark = goOf.get(local(tile._flowerSprite));
      const m = (await worldOf(transformOf.get(pad))).m;
      row.push({ pad, mark, x: m[4], y: m[5] });
    }
    rows.push(row.sort((a, b) => a.x - b.x));
  }
  rows.sort((a, b) => b[0].y - a[0].y);
  const marks = {};
  for (const p of view._flowerSprites) {
    const at = api.target(file, p), name = (await api.read(at.file, at.pathId)).m_Name;
    marks[name.split('_').slice(-2).join('_')] = at;
  }
  return { pads: rows.flatMap((list, row) => list.map(({ pad, mark }, col) => ({ row, col, pad, mark }))),
    shapes: view._lilySprites.map(p => api.target(file, p)), marks };
}

/* The remake's names for the marks at Titanic Tattooed Toads, by the 1996
   numbers (ZB_LILLY_VALUE_WORDS). The remake has no orange and no beige.
   Its yellow is here for beige, the nearer of the two, and its blue, the
   one color left, for orange. */
const ZB_REMAKE_PATTERNS = ['diamond', 'cross', 'flower'];
const ZB_REMAKE_MARK_COLORS = ['pink', 'red', 'blue', 'aqua', 'yellow'];
const ZB_REMAKE_TATTOOS = [...ZB_REMAKE_PATTERNS, 'lily1', 'lily2', 'lily3', 'lily4', ...ZB_REMAKE_MARK_COLORS];

/* The remake's toads scene with the pond as read in a 1996 screenshot
   (zbShotLilly's result): { scene, note }, the scene to draw and the text
   above the drawing. Each pad has the sprites of its shape and mark, and
   an unread pad is left out. The toads on the bank are the ones read, from
   the top, each with its tattoo alone. The wand is there where one was
   read. The white lights on the first column (ZoombiniDropTarget) are left
   out, since they cover its pads. */
function zbRemakePond(scene, puzzle) {
  const { shapes, marks, pads } = scene.pond, read = puzzle.pond.pads, looks = new Map();
  for (const p of pads) {
    const shape = read.shape[p.row][p.col], pattern = read.pattern[p.row][p.col], color = read.color[p.row][p.col];
    looks.set(p.pad, shape == null ? null : shapes[shape]);
    looks.set(p.mark, pattern == null || color == null ? null : marks[`${ZB_REMAKE_PATTERNS[pattern]}_${ZB_REMAKE_MARK_COLORS[color]}`]);
  }
  const bank = scene.items.filter(q => q.kind === 'clip' && q.symbol === 'Toads').sort((a, b) => b.matrix[5] - a.matrix[5]);
  const tattooOf = new Map(puzzle.toads.map(t => [bank[t.toad], t.tattoo]));
  const wand = puzzle.wand != null && puzzle.wand < 6;
  const items = [];
  for (const q of scene.items) {
    if (looks.has(q.go) && q.kind === 'sprite') {
      if (looks.get(q.go)) items.push({ ...q, ...looks.get(q.go) });
    } else if (q.kind === 'clip' && q.symbol === 'Toads') {
      if (tattooOf.has(q)) items.push({ ...q, without: new Set(ZB_REMAKE_TATTOOS.filter((_, k) => k !== tattooOf.get(q))) });
    } else if (q.name !== 'ZoombiniDropTarget' && (wand || !/^(Under|Fill|Over)Layer$/.test(q.name))) items.push(q);
  }
  const gone = puzzle.pond.unread;
  const missing = !gone ? '' : gone === 1 ? ' One pad is missing here. Something covers it in the screenshot.'
    : ` There are ${gone} pads missing here. Something covers them in the screenshot.`;
  return { scene: { ...scene, items },
    note: `The pads and the waiting toads are as read.${missing} The remake has no orange or beige marks. Here blue is for orange. Yellow is for beige. The drawing leaves out anyone on the water.` };
}

/* Stone Rise's stones. In the scene file every stone is a placeholder (a lit
   outline and the hair symbol), and its look in play comes from the game's
   code as a level starts (StoneRiseTile, StoneRiseGrid). The fields of a
   StoneRiseTile are the renderers of its parts: the glow (_highlight), the
   symbol (_glyph) and the connectors on its three left edges, over the
   stone's top. The sprites for them are fields of StoneRiseGrid and
   StoneRiseController. The glows are found by name in the file of the
   stones' sprites, since only animation clips point at them.
   Returns { tiles, sprites } or null for any other scene. A tile is
   { row, col, x, y, parts: { stone, glow, glyph, upLeft, left, downLeft }, near },
   a part { go, matrix, z }, rows from the top and columns from the left.
   `near` is the tile past each of the three connectors, or null.
   `sprites` is { <name>: { file, pathId } }. */
async function zbSceneFloor(file, api, comps, transformOf, get, local, worldOf) {
  const tiles = [], sprites = {}, goOf = new Map();   // goOf: a component's GameObject
  for (const [g, list] of comps) for (const c of list) goOf.set(c.id, g);
  const take = (v, fields) => { for (const [k, field] of Object.entries(fields)) { const at = api.target(file, v[field]); if (at) sprites[k] = at; } };
  for (const [g, list] of comps) for (const c of list) {
    if (c.classId !== 114) continue;
    const v = await get(c.id);
    if (!v) continue;
    if (v._connectionHorizontalActive) {
      take(v, { nose: '_nose', noseLit: '_noseActive', hair: '_hair', hairLit: '_hairActive', eyes: '_eyes', eyesLit: '_eyesActive', feet: '_feet', feetLit: '_feetActive',
        upLeft: '_connectionDiagonalLeft', upLeftLit: '_connectionDiagonalLeftActive', left: '_connectionHorizontal', leftLit: '_connectionHorizontalActive',
        downLeft: '_connectionDiagonalRight', downLeftLit: '_connectionDiagonalRightActive' });
    } else if (v._tileTop1) take(v, { stone1: '_tileTop1', stone2: '_tileTop2', stone3: '_tileTop3' });
    else if (v._glyph && v._diagonalLeft && v._highlight) {
      const parts = {};
      for (const [k, p] of [['stone', null], ['glow', v._highlight], ['glyph', v._glyph], ['upLeft', v._diagonalLeft], ['left', v._horizontal], ['downLeft', v._diagonalRight]]) {
        const go = p ? goOf.get(local(p)) : g;
        if (go == null || !transformOf.has(go)) continue;
        const w = await worldOf(transformOf.get(go));
        parts[k] = { go, matrix: w.m, z: w.z };
      }
      if (Object.keys(parts).length === 6) tiles.push({ x: parts.stone.matrix[4], y: parts.stone.matrix[5], parts });
    }
  }
  if (!tiles.length || !sprites.stone1 || !sprites.left) return null;
  const glows = { tile_glow_ring1: 'glowLit', tile_glow_ring2: 'glowWhite', tile_glow_ring3: 'glowEmpty', column_top_selected: 'solid' };
  for (const o of api.objects(sprites.stone1.file)) {
    if (o.classId !== 213) continue;
    const s = await api.read(sprites.stone1.file, o.pathId);
    if (glows[s.m_Name]) sprites[glows[s.m_Name]] = { file: sprites.stone1.file, pathId: o.pathId };
  }
  // The stones of a row differ by a few units in y, and rows are 64 apart.
  tiles.sort((a, b) => b.y - a.y);
  let row = -1, top = Infinity;
  for (const t of tiles) {
    if (top - t.y > 25) { row++; top = t.y; }
    t.row = row;
  }
  tiles.sort((a, b) => a.row - b.row || a.x - b.x);
  tiles.forEach((t, i) => { t.col = i && tiles[i - 1].row === t.row ? tiles[i - 1].col + 1 : 0; });
  // A connector is halfway to the stone it joins.
  for (const t of tiles) {
    t.near = {};
    for (const e of ['upLeft', 'left', 'downLeft']) {
      const m = t.parts[e].matrix, x = 2 * m[4] - t.x, y = 2 * m[5] - t.y;
      t.near[e] = tiles.find(o => o !== t && Math.abs(o.x - x) < 40 && Math.abs(o.y - y) < 25) || null;
    }
  }
  return { tiles, sprites };
}

/* Where a puzzle's band stands as it comes in: the slots of the scene's
   DestinationGroup the band walks into, as [x, y] in the world. A
   DestinationGroup's slots are its GameObject's children. In each
   puzzle the group for Zoombinis coming in is
   EntryZoombiniSlots, IntroDestinationGroup, ZMBIntroGroup or, at Shelter
   Rock, GroundSpots. A group whose slots all stand on one spot is a door,
   so the group with the most separate spots is taken. Null where no group
   has two. */
async function zbSceneArrival(gos, comps, transformOf, get, local, worldOf) {
  let best = null;
  for (const [g, go] of gos) {
    if (!/^(EntryZoombiniSlots|IntroDestinationGroup|ZMBIntroGroup|GroundSpots)$/.test(go.m_Name)) continue;
    if (!comps.get(g).some(c => c.classId === 114) || !transformOf.has(g)) continue;
    const slots = [];
    for (const child of (await get(transformOf.get(g))).m_Children || []) {
      const ct = local(child);
      if (ct != null) { const w = await worldOf(ct); slots.push([w.m[4], w.m[5]]); }
    }
    const spots = new Set(slots.map(([x, y]) => Math.round(x) + ',' + Math.round(y))).size;
    if (spots > 1 && (!best || spots > best.spots)) best = { slots, spots, name: go.m_Name };
  }
  return best && best.slots;
}

/* A sprite's quad: { texture (a PPtr), src [x, y, w, h] from the texture's
   top left, dst [x0, y0, x1, y1] in the sprite's units with y up,
   rotation (the packing's) }. A packed sprite's tight rect sits at
   textureRectOffset within m_Rect. */
function zbSceneSpriteQuad(sprite, texHeight) {
  const rd = sprite.m_RD, tr = rd.textureRect, off = rd.textureRectOffset, ppu = sprite.m_PixelsToUnits;
  const rect = sprite.m_Rect, piv = sprite.m_Pivot;
  const x0 = (off.x - piv.x * rect.width) / ppu, y0 = (off.y - piv.y * rect.height) / ppu;
  return {
    texture: rd.texture,
    src: [tr.x, texHeight - tr.y - tr.height, tr.width, tr.height],
    dst: [x0, y0, x0 + tr.width / ppu, y0 + tr.height / ppu],
    rotation: (rd.settingsRaw >> 2) & 15,
  };
}
