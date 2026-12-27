/* zb-remake-tree.js -- every GameObject of a scene or a prefab of the 2015
   remake, on or off, as a tree, and the sprites and clips under any of them.
   =========================================================================
   The items of zbRemakeScene are the ones on as the scene opens. In play
   other GameObjects are turned on, prefabs are copied into place, and
   sprites and frames change. The parts for that are in the tree.

   The position of a RectTransform is zero in the file. In Unity it follows
   from the anchors, the pivot and the parent's rectangle, and here too. A
   VerticalLayoutGroup is a column of children, each as tall as its
   LayoutElement. A parent with a plain Transform is a rectangle of no size
   at its origin.
   The Images under a Canvas in world space are drawn on the Canvas's
   sorting layer, in the tree's order, each sprite stretched over its
   rectangle.
   =========================================================================
   Pure: no DOM. LOAD ORDER: after zb-remake-scene.js. */

/* The inverse of a 2D affine matrix. */
function zbSceneInverse(m) {
  const d = m[0] * m[3] - m[1] * m[2];
  const a = m[3] / d, b = -m[1] / d, c = -m[2] / d, e = m[0] / d;
  return [a, b, c, e, -(a * m[4] + c * m[5]), -(b * m[4] + e * m[5])];
}

/* The tree of a scene file, or of one GameObject in it (`root`). Returns
   { file, nodes, find, all }. A node is { go, name, on, m, z, sz, parent,
   kids, comps, rect, canvas }. `on` is its GameObject's switch alone, `m`
   its matrix in the world (or from the root's parent), `comps` a list of
   { id, classId }, `rect` a RectTransform's { x, y, w, h } around its pivot
   and `canvas` the { layer, order } of the Canvas above it, or null.
   find(name, under) is the first node of a name in the tree's order, and
   all(name, under) every one. A name may be a path, as 'Level 0/Seats'. */
async function zbRemakeTree(file, api, sortingLayers = [], root = null) {
  const byId = new Map(api.objects(file).map(o => [o.pathId, o.classId]));
  const rank = new Map(sortingLayers.map((l, i) => [l.uniqueID >>> 0, i])), layerOf = new Map(sortingLayers.map((l, i) => [l.name, i]));
  const nodes = [], tops = [];
  const compsOf = go => (go.m_Component || []).map(c => c.component.m_PathID).filter(id => byId.has(id)).map(id => ({ id, classId: byId.get(id) }));
  const isTransform = c => c.classId === 4 || c.classId === 224;

  const make = async (g, parent) => {
    const go = await api.read(file, g), comps = compsOf(go), at = comps.find(isTransform);
    if (!at) return null;
    const t = await api.read(file, at.id), l = zbSceneLocal(t);
    const node = { go: g, name: go.m_Name, on: !!go.m_IsActive, comps, parent, kids: [], rect: null, canvas: parent ? parent.canvas : null, transform: t, tall: null };
    if (at.classId === 224) {
      const p = parent && parent.rect ? parent.rect : { x: 0, y: 0, w: 0, h: 0 };
      const lo = t.m_AnchorMin, hi = t.m_AnchorMax, w = t.m_SizeDelta.x + (hi.x - lo.x) * p.w, h = t.m_SizeDelta.y + (hi.y - lo.y) * p.h;
      l.m[4] = p.x + p.w * (lo.x + (hi.x - lo.x) * t.m_Pivot.x) + t.m_AnchoredPosition.x;
      l.m[5] = p.y + p.h * (lo.y + (hi.y - lo.y) * t.m_Pivot.y) + t.m_AnchoredPosition.y;
      node.rect = { x: -t.m_Pivot.x * w, y: -t.m_Pivot.y * h, w, h };
    }
    node.local = l;
    for (const c of comps) {
      if (c.classId === 223) {
        const v = await api.read(file, c.id);
        node.canvas = { layer: rank.get(v.m_SortingLayerID >>> 0) ?? 0, order: v.m_SortingOrder };
      } else if (c.classId === 114 && node.rect) {
        const v = await api.read(file, c.id);
        if (v && typeof v.m_MinHeight === 'number') node.tall = v.m_MinHeight;
        else if (v && v.m_ChildControlHeight && typeof v.m_Spacing === 'number') node.stack = v;
      }
    }
    nodes.push(node);
    for (const child of t.m_Children || []) {
      const ct = await api.read(file, child.m_PathID), kid = await make(ct.m_GameObject.m_PathID, node);
      if (kid) node.kids.push(kid);
    }
    return node;
  };
  if (root != null) tops.push(await make(root, null));
  else {
    for (const [id, classId] of byId) {
      if (classId !== 4 && classId !== 224) continue;
      const t = await api.read(file, id);
      if (!t.m_Father || !t.m_Father.m_PathID) tops.push(await make(t.m_GameObject.m_PathID, null));
    }
  }

  // A column's children are centered in it (m_ChildAlignment 4, the one
  // alignment in the remake's puzzles).
  for (const n of nodes) {
    if (!n.stack || !n.kids.length || n.kids.some(k => k.tall == null)) continue;
    const total = n.kids.reduce((s, k) => s + k.tall, 0) + n.stack.m_Spacing * (n.kids.length - 1);
    let top = n.rect.y + (n.rect.h + total) / 2;
    for (const k of n.kids) {
      k.rect = { x: 0, y: -k.tall * k.transform.m_Pivot.y, w: 0, h: k.tall };
      k.local.m[4] = n.rect.x + n.rect.w / 2;
      k.local.m[5] = top - k.tall * (1 - k.transform.m_Pivot.y);
      top -= k.tall + n.stack.m_Spacing;
      for (const c of k.kids) if (c.rect) c.local.m[5] = k.rect.y + k.rect.h * c.transform.m_AnchorMin.y + c.transform.m_AnchoredPosition.y;
    }
  }
  for (const n of nodes) {
    const p = n.parent;
    n.m = p ? zbSceneMul(p.m, n.local.m) : n.local.m;
    n.z = p ? p.z + n.local.z * p.sz : n.local.z;
    n.sz = (p ? p.sz : 1) * n.local.sz;
  }

  const under = (n, top) => { for (let p = n; p; p = p.parent) if (p === top) return true; return false; };
  const matches = (n, names) => { for (let i = names.length - 1, p = n; i >= 0; i--, p = p.parent) if (!p || p.name !== names[i]) return false; return true; };
  const all = (path, top = null) => nodes.filter(n => matches(n, path.split('/')) && (!top || under(n, top)));
  return { file, api, rank, layerOf, nodes, tops, all, find: (path, top = null) => all(path, top)[0] || null };
}

/* The items of a node and the ones under it, in the form of zbRemakeScene's
   and unsorted. The node counts as on. A node under it that is off is left
   out, unless it is in `on` (a Set of nodes) or `on` is 'all'. With `at`, a
   matrix, the node is drawn there, as for a prefab put into a scene, at the
   depth `z`. */
async function zbRemakeTreeItems(tree, node, { on = null, at = null, z = null } = {}) {
  const items = [], shift = at ? zbSceneMul(at, zbSceneInverse(node.m)) : null, { file, api, rank, layerOf } = tree;
  const walk = async n => {
    const m = shift ? zbSceneMul(shift, n.m) : n.m, depth = z == null ? n.z : n.z - node.z + z;
    const renderer = n.comps.find(c => c.classId === 23), from = items.length;
    let sorted = null;   // a clip's sorting layer and order in play, from its SortedEntityAnimationController
    for (const c of n.comps) {
      if (c.classId === 212) {
        const r = await api.read(file, c.id), s = api.target(file, r.m_Sprite);
        if (!r.m_Enabled || !s) continue;
        items.push({ kind: 'sprite', file: s.file, pathId: s.pathId, matrix: m, color: r.m_Color, flipX: !!r.m_FlipX, flipY: !!r.m_FlipY,
          layer: rank.get(r.m_SortingLayerID >>> 0) ?? 0, order: r.m_SortingOrder });
      } else if (c.classId === 114) {
        const b = await api.read(file, c.id);
        if (!b || !b.m_Enabled) continue;
        if (typeof b._orderInLayer === 'number' && layerOf.has(b._sortingLayerName)) sorted = { layer: layerOf.get(b._sortingLayerName), order: b._orderInLayer };
        if (typeof b.symbolName === 'string' && b.symbolName && typeof b.swf === 'string') {
          const r = renderer ? await api.read(file, renderer.id) : null, s = b.drawScale || { x: 1, y: 1 };
          items.push({ kind: 'clip', swf: b.swf, symbol: b.symbolName, label: b.gotoAndStopLabel || null, frame: b.gotoAndStopFrame || 0,
            matrix: zbSceneMul(m, [s.x, 0, 0, b.flipY ? s.y : -s.y, 0, 0]), color: b.colorTransform || null,
            layer: r ? rank.get(r.m_SortingLayerID >>> 0) ?? 0 : 0, order: r ? r.m_SortingOrder : 0 });
        } else if (n.canvas && n.rect && b.m_PreserveAspect !== undefined && b.m_Sprite) {
          const s = api.target(file, b.m_Sprite);
          if (s) items.push(await zbRemakeImage(api, s, m, n.rect, n.canvas, b.m_Color));
        }
      }
    }
    for (let i = from; i < items.length; i++) Object.assign(items[i], { go: n.go, name: n.name, z: depth }, items[i].kind === 'clip' ? sorted : null);
    for (const k of n.kids) if (k.on || on === 'all' || (on && on.has(k))) await walk(k);
  };
  await walk(node);
  // Under a Canvas the order is the tree's, whatever the depths.
  items.forEach((it, i) => { if (it.ui) it.z -= i * 1e-4; });
  return items;
}

/* A sprite stretched over a rectangle of a Canvas, as an item. */
async function zbRemakeImage(api, sprite, m, rect, canvas, color, native = false) {
  const s = await api.read(sprite.file, sprite.pathId), ppu = s.m_PixelsToUnits, w = s.m_Rect.width / ppu, h = s.m_Rect.height / ppu;
  // With `native` the picture is at its sprite's size, around the middle of the rectangle.
  if (native) rect = { x: rect.x + (rect.w - s.m_Rect.width) / 2, y: rect.y + (rect.h - s.m_Rect.height) / 2, w: s.m_Rect.width, h: s.m_Rect.height };
  return { kind: 'sprite', ...sprite, color: color || null, flipX: false, flipY: false, ui: true, layer: canvas.layer, order: canvas.order,
    matrix: zbSceneMul(m, [rect.w / w, 0, 0, rect.h / h, rect.x + rect.w * s.m_Pivot.x, rect.y + rect.h * s.m_Pivot.y]) };
}

/* Items sorted into Unity's drawing order, the same as in zbRemakeScene. */
function zbRemakeSorted(items) {
  return items.sort((p, q) => p.layer - q.layer || p.order - q.order || q.z - p.z);
}

/* The slots of a DestinationGroup, as [x, y] in the world, in the order of
   its script's _slots. */
async function zbRemakeSlots(tree, node) {
  const v = await zbRemakeScript(tree, node, '_slots');
  if (!v) return node.kids.map(k => [k.m[4], k.m[5]]);
  return v._slots.map(s => { const n = tree.nodes.find(q => q.go === s.marker.m_PathID); return [n.m[4], n.m[5]]; });
}

/* The fields of the first script on a node with a field of that name, or null. */
async function zbRemakeScript(tree, node, field) {
  for (const c of node.comps) {
    const v = c.classId === 114 ? await tree.api.read(tree.file, c.id) : null;
    if (v && v[field] !== undefined) return v;
  }
  return null;
}
