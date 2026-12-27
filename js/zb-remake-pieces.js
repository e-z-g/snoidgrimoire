/* zb-remake-pieces.js -- the pieces of a puzzle as read in a 1996
   screenshot, laid out in the 2015 remake's scene of that puzzle.
   =========================================================================
   ZB_REMAKE_LAY has a function for each puzzle, by its 1996 archive. Its
   arguments are a ZbRemakeStage and the puzzle's reading (the result of
   its reader in js/zb-shot*.js), and it returns { note, spots, over, shade }.
   `note` is the text above the drawing. `spots` is a Map from a Zoombini
   of the reading to [x, y] in the world, or [x, y, scale]. With
   `over` those Zoombinis are in front of everything. `shade`, if any, is how dark the whole drawing is, from 0 to 1.
   Titanic Tattooed Toads and Stone Rise are in zb-remake-scene.js and
   zb-shot-remake-floor.js.

   The place of each piece is from the remake's files: the slots of the
   scene's DestinationGroups, the RectTransforms of its canvases and the
   fields of its scripts. The pairing of the two games' colors, toppings and
   Fleen parts is the site's, by their look.
   =========================================================================
   Pure: no DOM. LOAD ORDER: after zb-remake-tree.js. */

/* The names of the white lights over the places where a Zoombini can be
   dropped. They cover the puzzle, so no drawing has them. */
const ZB_REMAKE_LIGHT = /^Highlight$|DropTarget\d*$|Spot-Glow$/;

/* A remake scene with its pieces changed. `items` starts as the scene's
   without the white lights.
   Its context is { api, layers, back, band, asset(path, classId),
   labels(swf, symbol) }. `back` is the remake's number, from 0, for each
   trait's 1996 value, from 1 (back.hair[v - 1]), and `band` the Zoombinis
   whose traits are all read. asset() is the { file, pathId } of a
   path in Resources, or null, and labels() a clip's labels, by name, with
   the frame count as `frames`. */
class ZbRemakeStage {
  constructor(scene, file, context) {
    Object.assign(this, { scene, file, ...context });
    this.items = scene.items.filter(it => !ZB_REMAKE_LIGHT.test(it.name));
  }
  async open() { this.tree = await zbRemakeTree(this.file, this.api, this.layers); return this; }
  find(path, under) {
    const n = this.tree.find(path, under);
    if (!n) throw new Error(`the remake's scene has no ${path}`);
    return n;
  }
  slots(path) { return zbRemakeSlots(this.tree, this.find(path)); }
  /* Take a node and the ones under it out of the drawing. */
  drop(node) {
    const gone = new Set();
    (function walk(n) { gone.add(n.go); n.kids.forEach(walk); })(node);
    this.items = this.items.filter(it => it.foreign || !gone.has(it.go));
  }
  /* Draw a node of the scene, with zbRemakeTreeItems's options. */
  async show(node, options) {
    this.drop(node);
    const items = (await zbRemakeTreeItems(this.tree, node, options)).filter(it => !ZB_REMAKE_LIGHT.test(it.name));
    this.items.push(...items);
    return items;
  }
  /* Draw another prefab's tree at a matrix. `foreign` marks its items,
     since its GameObjects are numbered in another file. */
  async put(tree, node, options) {
    const items = await zbRemakeTreeItems(tree, node, options);
    for (const it of items) it.foreign = true;
    this.items.push(...items);
    return items;
  }
  /* Draw a node's sprite though its renderer is off or empty in the file.
     `sprite` and `at` are for one of a prefab's nodes. */
  async picture(node, { tree = this.tree, sprite = null, at = node.m, z = node.z } = {}) {
    const r = await this.api.read(tree.file, node.comps.find(c => c.classId === 212).id);
    this.items.push({ kind: 'sprite', ...(sprite || this.target(r.m_Sprite)), matrix: at, color: r.m_Color, flipX: !!r.m_FlipX, flipY: !!r.m_FlipY,
      layer: tree.rank.get(r.m_SortingLayerID >>> 0) ?? 0, order: r.m_SortingOrder, go: node.go, name: node.name, z, foreign: tree !== this.tree });
  }
  /* The tree of a prefab, from a script's field or a path in Resources. */
  prefab(at) {
    this.prefabs ||= new Map();
    const k = at.file + '/' + at.pathId;
    if (!this.prefabs.has(k)) this.prefabs.set(k, zbRemakeTree(at.file, this.api, this.layers, at.pathId));
    return this.prefabs.get(k);
  }
  /* The fields of the scene's script with a field of that name. */
  async script(field) {
    for (const n of this.tree.nodes) {
      const v = await zbRemakeScript(this.tree, n, field);
      if (v) return v;
    }
    throw new Error(`the remake's scene has no script with ${field}`);
  }
  target(pptr) { return this.api.target(this.file, pptr); }
  /* The clips at a node set to a frame (from 1) or a label. */
  frame(node, frame) {
    for (const it of this.items) if (!it.foreign && it.go === node.go && it.kind === 'clip') Object.assign(it, typeof frame === 'string' ? { label: frame, frame: 0 } : { label: null, frame });
  }
  done() { return { ...this.scene, items: zbRemakeSorted(this.items) }; }
}

const zbRemakeAt = (x, y, s = 1, sx = s) => [sx, 0, 0, s, x, y];

/* Two lists of points paired, each scaled to its box, with the squares of
   the distances as small together as moves and swaps make them.
   Returns the index in `to` for each of `from`, and null past the end. */
function zbRemakeNearest(from, to) {
  const unit = list => {
    const [x0, x1] = [Math.min(...list.map(p => p[0])), Math.max(...list.map(p => p[0]))], [y0, y1] = [Math.min(...list.map(p => p[1])), Math.max(...list.map(p => p[1]))];
    return list.map(p => [(p[0] - x0) / (x1 - x0 || 1), (p[1] - y0) / (y1 - y0 || 1)]);
  };
  const a = unit(from), b = unit(to), out = from.map(() => null), pairs = [];
  a.forEach((p, i) => b.forEach((q, j) => pairs.push([Math.hypot(p[0] - q[0], p[1] - q[1]), i, j])));
  const used = new Set();
  for (const [, i, j] of pairs.sort((p, q) => p[0] - q[0])) if (out[i] == null && !used.has(j)) { out[i] = j; used.add(j); }
  const cost = (i, j) => (j == null ? 0 : (a[i][0] - b[j][0]) ** 2 + (a[i][1] - b[j][1]) ** 2);
  for (let better = true; better;) {
    better = false;
    for (let i = 0; i < a.length; i++) {
      if (out[i] == null) continue;
      for (let j = 0; j < b.length; j++) {
        const k = out.indexOf(j), old = out[i];
        if (j === old || cost(i, j) + (k < 0 ? 0 : cost(k, old)) >= cost(i, old) + (k < 0 ? 0 : cost(k, j)) - 1e-9) continue;
        out[i] = j;
        if (k >= 0) out[k] = old;
        better = true;
      }
    }
  }
  return out;
}

/* The remake's Fleen parts for the 1996 values, in order. The 1996 gray
   nose is the remake's blue one. */
const ZB_REMAKE_FLEEN = { hair: [1, 0, 3, 2, 4], eyes: [0, 1, 4, 3, 2], nose: [0, 4, 1, 2, 3], feet: [0, 1, 4, 3, 2] };

/* A Fleen's items, standing at a point of the world. `v` is the remake's
   value of each trait, or null for a part to leave out, and `faces` is 1 to
   the right and -1 to the left. */
async function zbRemakeFleen(prefab, v, x, y, faces) {
  const top = prefab.tops[0], feet = v.feet ?? 0, items = [];
  for (const it of await zbRemakeTreeItems(prefab, top, { at: zbSceneMul([faces, 0, 0, 1, x, y], [top.m[0], 0, 0, top.m[3], 0, 0]), z: 0 })) {
    const s = /^fleens_feet_\d_(head|shadow|foot_front|foot_back|hair|eyes|nose_behind|nose)/.exec(it.symbol || '');
    if (!s) continue;
    const kind = s[1], trait = kind === 'nose_behind' ? 'nose' : kind;
    if (/^foot/.test(kind) ? v.feet == null : ZB_REMAKE_FLEEN[trait] && v[trait] == null) continue;
    // A Fleen nearer the front is over the ones behind it.
    items.push({ ...it, foreign: true, label: '34front', frame: 0, z: y - it.order * 1e-3, order: 20,
      symbol: `fleens_feet_${feet}_${kind}${ZB_REMAKE_FLEEN[trait] ? '_' + v[trait] : ''}` });
  }
  return items;
}

const ZB_REMAKE_LAY = {
  /* Allergic Cliffs. The bridges' clips are one long run, with a stretch
     for each peg that goes. */
  async BRIDGE(stage, P) {
    const spots = new Map();
    for (const [path, list] of [['UpperExitZoombiniSlots', P.upper], ['LowerExitZoombiniSlots', P.lower]]) {
      const slots = await stage.slots(path);
      list.forEach((z, i) => { if (slots[i]) spots.set(z, slots[i]); });
    }
    const gone = P.pegsGone;
    for (const [name, symbol] of [['BridgeBackground', 'AllergicCliffsBackground'], ['BridgeForeground', 'AllergicCliffsForeground']]) {
      const node = stage.find(name), it = stage.items.find(q => q.go === node.go), at = (await stage.labels(it.swf, symbol)).labels;
      const next = gone >= 6 ? at.space : at[`face1_peg${(gone || 0) + 1}`];
      stage.frame(node, Math.max(1, next - 1));
    }
    return { spots, note: 'Each Zoombini across is on the same bridge’s side as in the screenshot, in the same order.'
      + (gone == null ? '' : gone === 0 ? ' All six pegs are in.' : gone >= 6 ? ' All six pegs are out.' : ` The pegs are as read, with ${gone} out.`) };
  },

  /* Stone Cold Caves. */
  async TUNNELS(stage, P) {
    const spots = new Map();
    const caves = ['UpperLeft', 'UpperRight', 'LowerLeft', 'LowerRight'];
    let past = false;
    for (let c = 0; c < 4; c++) {
      const slots = await stage.slots(caves[c] + 'CaveSlots'), n = slots.length;
      for (const z of P.through.flat()) {
        if (!z.where || z.where.cave !== c) continue;
        const i = z.where.slot;
        // The remake has 15 places in a cave and the 1996 game 16. The last goes on along the back row.
        if (i >= n) past = true;
        spots.set(z, slots[i] || [2 * slots[n - 1][0] - slots[n - 2][0], 2 * slots[n - 1][1] - slots[n - 2][1]]);
      }
    }
    return { spots, note: 'Each Zoombini let through is in the same cave as in the screenshot.' + (past ? ' The remake has fifteen places in a cave. The sixteenth Zoombini is past the last of them.' : '') };
  },

  /* The Lion's Lair: the path, the symbols on the wall and the pegs. */
  async CAVES(stage, P) {
    const spots = new Map(), S = P.state;
    P.stones.forEach((z, i) => { if (z) spots.set(z, stage.scene.lair[i]); });
    const looks = await stage.script('hair');
    let shown = 0;
    for (const [row, trait, values] of [['HieroglyphRowTop', S.wallTraits[0], S.wallTop], ['HieroglyphRowBottom', S.wallTraits[1], S.wallBelow]]) {
      const node = stage.find(row), v = await zbRemakeScript(stage.tree, node, '_spots');
      // The cover over the row's sockets is under the same node, and it stays.
      for (const k of node.kids) if (/^spot_\d$/.test(k.name)) stage.drop(k);
      for (let i = 0; i < 5; i++) {
        if (!trait || !values[i]) continue;
        // The 1996 wall starts at the ledge, and the remake's _spots at the far end of the path (AssignPossibleSpotsToZoombinis).
        const spot = node.kids.find(k => k.comps.some(c => c.id === v._spots[4 - i].m_PathID));
        const items = await stage.show(spot);
        for (const it of items) Object.assign(it, stage.target(looks[trait][stage.back[trait][values[i] - 1]]));
        shown += items.length;
      }
    }
    // The gate's clip has a stretch for each peg that goes, and the last one is the chain.
    const gate = stage.find('GateController'), labels = (await stage.labels(stage.items.find(it => it.go === gate.go).swf, 'ChainPegsGate')).labels;
    if (S.gate === 'up' && S.pegs != null && S.allowed != null) {
      stage.frame(gate, labels[`peg${Math.min(7, S.mistakes + 1)}`]);
      const without = new Set();
      for (let n = S.allowed + 1; n <= 7; n++) { without.add('peg_' + n); without.add('hole_' + n); }
      for (const it of stage.items) if (it.go === gate.go) it.without = without;
    } else if (S.gate === 'down') stage.frame(gate, (await stage.labels(stage.items.find(it => it.go === gate.go).swf, 'ChainPegsGate')).frames);
    const unread = [...S.wallTop, ...S.wallBelow].filter(v => v == null).length;
    return { spots, over: true, note: (spots.size ? 'Each Zoombini on the path is on the same stone as in the screenshot. ' : '')
      + (shown ? `The symbols on the wall are as read.${unread ? ' Something covers part of the wall in the screenshot, and that part is bare here.' : ''}` : unread ? 'The symbols on the wall are unread.' : 'The wall has no symbols.')
      + (S.gate === 'down' ? ' The gate is down.' : S.pegs == null ? '' : ` The gate has ${S.pegs === 1 ? 'one peg' : S.pegs + ' pegs'} left.`) };
  },

  /* Fleens! */
  async FLEENS(stage, P) {
    const spots = new Map(), prefab = await stage.prefab(stage.target((await stage.script('_fleensPrefab'))._fleensPrefab));
    // The blur of a chase, which is over by the time a screenshot is read.
    stage.drop(stage.find('ChaseBlurController'));
    let part = 0, count = 0;
    const draw = async (f, [x, y], faces) => {
      const v = t => (f.traits[t] == null ? null : ZB_REMAKE_FLEEN[t][f.traits[t] - 1]);
      count++;
      if (ZB_TRAIT_KINDS.some(t => f.traits[t] == null)) part++;
      stage.items.push(...await zbRemakeFleen(prefab, { hair: v('hair'), eyes: v('eyes'), nose: v('nose'), feet: v('feet') }, x, y, faces));
    };
    const branch = await stage.slots('FleenBranchGroup'), cliffs = [...await stage.slots('FleenPlatformGroup'), ...await stage.slots('FleenCliffGroup')];
    for (let i = 0; i < P.hive.length; i++) if (P.hive[i]) await draw(P.hive[i], branch[i], -1);
    const others = P.others.filter(Boolean), place = zbRemakeNearest(others.map(f => [f.x, -f.y]), cliffs);
    for (let i = 0; i < others.length; i++) if (place[i] != null) await draw(others[i], cliffs[place[i]], -1);
    const ground = await stage.slots('FleenChaseEndGroup'), tree = await stage.slots('ZMBChaseEndGroup');
    const down = P.ground.filter(Boolean);
    for (let i = 0; i < down.length; i++) if (ground[i]) await draw(down[i], ground[i], 1);
    P.tree.filter(Boolean).forEach((z, i) => { if (tree[i]) spots.set(z, tree[i]); });
    return { spots, note: `The ${count} Fleens are as read, ${down.length ? 'with the same ones under the tree. ' : ''}Each one on the cliffs is at the nearest place the remake has.`.replace('as read, Each', 'as read. Each')
      + (part ? ` ${part === 1 ? 'One of them has' : part + ' of them have'} a part missing here, since it is unread.` : '')
      + ' The remake’s blue nose is here for the gray one.' };
  },

  /* Captain Cajun's Ferryboat. The remake's raft at a level is the one
     where each seat has the neighbors of a seat of the 1996 raft. */
  async FERRY(stage, P) {
    if (!P.seats || !P.level) return null;
    const spots = new Map(), next = zbFerryNeighbors(P.seats, P.level), places = P.seats.map(s => [s.x, -s.y]);
    let raft = null, seats = null, at = null;
    for (let i = 0; i < 4 && !seats; i++) {
      const markers = [], spotsNode = stage.find(`Level ${i}/Spots Level ${i}`);
      for (const n of spotsNode.kids) {
        const v = await zbRemakeScript(stage.tree, n, 'adjacentIndices');
        if (v) markers[v.index] = { near: v.adjacentIndices, at: [n.m[4], n.m[5]] };
      }
      seats = zbRemakeSameGraph(next, markers.map(m => m.near), places, markers.map(m => m.at));
      if (seats) { raft = i; at = markers.map(m => m.at); }
    }
    for (let i = 0; i < 4; i++) stage.drop(stage.find(`Seats/Level ${i}`));
    await stage.show(stage.find(`Seats/Level ${raft ?? P.level - 1}`));
    if (!seats) return { spots, note: 'Nobody is seated here. This raft’s seats are unlike those of every raft in the remake.' };
    P.seating.forEach((z, i) => { if (z) spots.set(z, at[seats[i]]); });
    return { spots, note: `The remake’s raft at level ${raft + 1} has the same seats next to each other as this one.${spots.size ? ' Each Zoombini aboard is in the matching seat.' : ''}` };
  },

  /* Hotel Dimensia, from near and from far. In the remake a door's look is
     one of three at random, and here it goes by the door's place. */
  async HOTEL(stage, P) {
    const S = P.state, near = S.view !== 'far', level = S.level || 1, spots = new Map(), narrow = level === 4;
    const background = stage.asset(`hoteldimensia/${!near ? 'zmb_hoteldimensia_bg_intro' : narrow ? 'zmb_hoteldimensia_bg_hard' : level === 1 ? 'zmb_hoteldimensia_easy_bg_level1' : 'zmb_hoteldimensia_easy_bg_level2'}`, 1);
    const picture = await stage.prefab(background);
    await stage.put(picture, picture.tops[0]);
    stage.drop(stage.find('Squirrel'));

    const grid = stage.find(`PlacementGrid_${narrow ? 'Narrow' : 'Large'}Doors_${near ? 'Game' : 'Intro'}`);
    const size = (await zbRemakeScript(stage.tree, grid, 'scaleFactor')).scaleFactor;
    const door = await stage.prefab(stage.asset('hoteldimensia/' + (narrow ? 'doorsnarrow' : 'doorwide'), 1)), top = door.tops[0];
    const boarded = new Set(S.boarded || []), rooms = new Map((P.rooms || []).map(r => [r.slot, r]));
    const wide = narrow ? null : { looks: (await door.find('Bars')).kids, insides: door.find('Interior Backgrounds').kids };
    const labels = narrow ? null : (await stage.labels(door.find('DoorAnimation').kids.length ? '' : 'swf/HotelDimensia/ZMB_HotelDimensia_Animation.swf', 'doorWide_mc')).labels;
    const rows = level === 1 ? 1 : 5, stand = async (node, m, room) => {
      const slots = (await zbRemakeSlots(door, node)).map(([x, y]) => { const w = zbSceneMul(m, [1, 0, 0, 1, x, y]); return [w[4], w[5], size]; });
      [room.front, ...room.behind].filter(Boolean).forEach((z, i) => spots.set(z, slots[Math.min(i, slots.length - 1)]));
    };
    for (let row = 0; row < rows; row++) for (let trunk = 0; trunk < 5; trunk++) {
      const m = zbRemakeAt(...stage.find(`Row${row}/Column${trunk}`, grid).m.slice(4), size), z = 50 + row;
      // The remake's rows are from the lowest floor up, and the 1996 floors from the top down.
      const floor = 4 - row;
      const items = await zbRemakeTreeItems(door, top, { at: m, z });
      const keep = new Set();
      if (narrow) {
        keep.add('doorsNarrow_frame');
        for (let d = 0; d < 5; d++) {
          const room = rooms.get(25 * trunk + 5 * floor + d), swing = items.find(it => it.name === 'DoorAnimation' + d);
          keep.add(swing.name);
          const at = (await stage.labels(swing.swf, swing.symbol)).labels;
          Object.assign(swing, { label: null, frame: room ? at.door1_open_end : 1 });
          if (!room) continue;
          for (const it of items) if (new RegExp(`^doorsNarrow_interior${d + 1}$`).test(it.name)) keep.add(it.name);
          await stand(door.find(`Hallway${d}/DestinationGroup`), m, room);
        }
      } else {
        const slot = level === 1 ? 5 * trunk + 4 : 5 * trunk + floor, room = rooms.get(slot), look = slot * 7 % 3 + 1;
        const swing = items.find(it => it.name === 'DoorAnimation');
        keep.add(swing.name);
        Object.assign(swing, { label: null, frame: room ? labels[`door${look}_open_end`] : labels[`door${look}_open`] });
        if (room) { keep.add('doorsWide_interior' + look); await stand(door.find('DestinationGroup'), m, room); }
        if (boarded.has(slot)) keep.add('doorsWide_bar' + look);
      }
      for (const it of items) if (keep.has(it.name)) stage.items.push({ ...it, foreign: true });
    }

    const clock = stage.find('Clock'), v = await zbRemakeScript(stage.tree, clock, 'gamePos'), days = (await stage.script('_dayLengthPerLevel'))._dayLengthPerLevel;
    const left = S.chancesLeft ?? days[level - 1], face = stage.items.find(it => it.go === clock.go);
    if (near) {
      stage.drop(clock);
      const items = await zbRemakeTreeItems(stage.tree, clock, { at: zbRemakeAt(v.gamePos.x, v.gamePos.y, v.gameScaleFactor), z: 40 });
      stage.items.push(...items);
    }
    if (face) { const at = (await stage.labels(face.swf, 'clock_mc')).labels; stage.frame(clock, at[`time_${left}_end`] || at['time_' + left] || 1); }

    const waiting = stage.band.filter(z => !spots.has(z)), stands = await stage.slots(near ? 'MainDestinationGroup' : 'IntroDestinationGroup');
    waiting.forEach((z, i) => { if (stands[i]) spots.set(z, [...stands[i], near ? 1 : size]); });
    const open = rooms.size, away = days[level - 1] - left;
    return { spots, shade: near && away > 0 ? 0.4 * away / days[level - 1] : 0,
      note: (near ? (open ? `The ${open === 1 ? 'room with Zoombinis in it is' : open + ' rooms with Zoombinis in them are'} as read.` : 'The rooms are empty.') : 'This is the hotel from far off.')
        + (boarded.size ? ` The ${boarded.size} boarded doors are as read.` : '')
        + (near && S.chancesLeft != null ? ` The clock and the dusk are for ${left === 1 ? 'one chance' : left + ' chances'} left.` : '')
        + ' The others wait below.' };
  },

  /* Pizza Pass: the machine's buttons, and the meals on the rocks and in the pit. */
  async PIZZA(stage, P) {
    if (!P.level) return null;
    const canvas = stage.find('EntreeMachine/Canvas'), slots = zbPizzaSlots(P.level), pressed = new Set(P.machine.pressed);
    const items = await zbRemakeTreeItems(stage.tree, canvas, { on: 'all' }), keep = new Set();
    const take = n => keep.add(n.go), overlay = stage.find('ScreenNormal/Overlay');
    take(stage.find('Canvas/ScreenNormal'));
    ZB_REMAKE_TOPPINGS.forEach((t, i) => {
      if (!slots.includes(i)) return;
      const holder = stage.find(t.button + 'Holder');
      take(stage.find('Background', holder));
      take(stage.find('Background/Overlay', holder));
      if (!pressed.has(i)) return;
      take(stage.find('Background/Active', holder));
      take(stage.find(t.shown, overlay));
    });
    // From level 2 the screen and every meal have a pizza and an ice cream, even one with no topping.
    const both = P.level > 1;
    take(stage.find('PizzaBase', overlay));
    if (both) take(stage.find('SundaeBase', overlay));
    stage.items.push(...zbRemakeButtonsMoved(stage, items.filter(it => keep.has(it.go)), slots));

    const trolls = ['Arno', 'Willa', 'Shyler'], here = ZB_PIZZA_LEVELS[P.level - 1].trolls;
    trolls.forEach((name, i) => { if (i >= here) stage.drop(stage.find('Trolls/' + name)); });
    const prefab = await stage.prefab(stage.target((await stage.script('entreeViewSwfPrefab')).entreeViewSwfPrefab)), top = prefab.tops[0];
    const places = trolls.map(name => stage.find('IncompleteEntreeLocations/' + name)).concat(stage.find('RejectEntreeLocations')).map(n => n.kids.filter(k => /^Slot\d+$/.test(k.name)));
    const used = [0, 0, 0, 0];
    let unread = 0;
    for (const meal of [...P.meals].sort((a, b) => (a.script || 0) - (b.script || 0))) {
      const w = meal.where < 0 ? 3 : meal.where, slot = places[w][used[w]++];
      if (!slot) continue;
      if (meal.unread && meal.unread.length) unread++;
      const has = new Set(meal.meal);
      const without = new Set(ZB_REMAKE_TOPPINGS.filter((t, i) => !has.has(i)).map(t => t.part));
      if (!both) without.add('icecream_base_mc');
      // The slot gives the meal's place. Its size is another one.
      const drawn = await stage.put(prefab, top, { at: zbRemakeAt(slot.m[4], slot.m[5]), z: slot.z + slot.m[5] * 1e-3 });
      for (const it of drawn) if (it.kind === 'clip') Object.assign(it, { label: 'visible', frame: 0, without });
    }
    const n = P.meals.length, words = P.meals.some(m => m.meal.includes(0)) || slots.includes(0) ? ' The remake has no olives and no cherry. Here pineapple is for olives, and sprinkles are for the cherry.' : '';
    return { spots: new Map(), note: `The buttons on the machine are as read.${n ? ` The ${n === 1 ? 'meal' : n + ' meals'} on the rocks and in the pit ${n === 1 ? 'is' : 'are'} as read.` : ''}`
      + (P.meals.some(m => m.eaten) ? ' The meal a troll has eaten is on its rock here.' : '')
      + (unread ? ` ${unread === 1 ? 'One meal has' : unread + ' meals have'} a topping missing here, since it is unread.` : '') + words };
  },

  /* Mudball Wall: the dots, the mudballs that have landed and the machine.
     The wall has five squares by five at levels 1 and 2 and five by
     twenty-five at levels 3 and 4, in both games and in the same order. */
  async NET(stage, P) {
    const high = P.levels.some(l => l > 2), tree = stage.tree, wall = await stage.script('_small1'), balls = await stage.script('_noneSquare'), spots = new Map();
    const color = c => ZB_REMAKE_MUD.colors[c], shape = s => ZB_REMAKE_MUD.shapes[s], upper = s => s[0].toUpperCase() + s.slice(1), cells = [];
    for (const row of stage.find(high ? 'Canvas/Small' : 'Canvas/Large').kids) for (const column of row.kids) cells.push(...column.kids);
    for (const m of P.marks) {
      const n = cells[m.cell];
      if (m.dots) stage.items.push({ ...await zbRemakeImage(stage.api, stage.target(wall[`_${high ? 'small' : 'large'}${m.dots}`]), n.m, n.rect, n.canvas, null, true), go: n.go, name: n.name, z: n.z });
    }
    const prefab = await stage.prefab(stage.target(balls._mudballPrefab));
    for (const s of P.shots) {
      const { m } = cells[s.cell], fill = s.inner == null ? 'none' : color(s.inner);
      for (const [part, field] of [['Base', `_${color(s.color)}Splat${high ? 'Small' : 'Large'}`], ['Shape', `_${fill}${upper(shape(s.shape))}`]]) {
        await stage.picture(prefab.find(part), { tree: prefab, sprite: stage.target(balls[field]), at: zbRemakeAt(m[4], m[5]), z: m[5] * 1e-3 });
      }
    }
    // Levels 1 and 2 have the plain wall and a cover over the third row of buttons.
    if (!high) {
      stage.drop(stage.find('HardWall'));
      await stage.picture(stage.find('MachineCoverUp'));
    }
    const [inner, chosenShape, chosenColor] = P.machine.chosen;
    for (const [group, value, name] of [['ColorGroup', chosenColor, color], ['ShapeGroup', chosenShape, shape], ...(high ? [['ShapeColorGroup', inner, color]] : [])]) {
      for (const button of stage.find('Canvas/Machine/' + group).kids) {
        const pressed = value != null && button.name === upper(name(value));
        stage.items.push(...await zbRemakeTreeItems(tree, stage.find(pressed ? 'DisabledButtonImage' : 'ButtonImage', button)));
      }
    }
    await stage.show(stage.find('Canvas/Machine/ArrowButton'));
    if (P.machine.tank != null) stage.frame(stage.find('Crystal'), P.machine.tank + 1);
    const ball = stage.find('MudBallClipController');
    if (P.machine.loaded == null) stage.drop(ball);
    else {
      stage.frame(stage.find('Base', ball), 'formed_ball');
      stage.frame(stage.find('Paint', ball), color(P.machine.loaded) + '_paint_end');
      stage.frame(stage.find('Shape', ball), chosenShape == null ? 'none_none' : `${shape(chosenShape)}_${high && inner != null ? color(inner) : 'none'}`);
    }
    zbRemakeStand(spots, P.over, ZB_SHOT_NET.over, await stage.slots('WallZoombiniSlots'));
    zbRemakeStand(spots, P.waiting, ZB_WAITING.NET.at, await stage.slots('EntryZoombiniSlots'));
    const planks = (await stage.slots('CatapultGroup')).sort((a, b) => b[0] - a[0]);
    P.plank.forEach((z, i) => { if (planks[i]) spots.set(z, planks[i]); });
    const purple = [...P.shots.flatMap(s => [s.color, s.inner]), inner, chosenColor, P.machine.loaded].includes(4);
    return { spots, note: `The ${P.marks.length ? 'dots, the ' : ''}mudballs on the wall and the buttons pressed are as read.` + (purple ? ' The remake’s pink is here for purple.' : '') };
  },

  /* Mirror Machine. A shard, the remake's reflection or filter, is flat on
     the wall and turned beside the platform. */
  async SMOKE(stage, P) {
    const spots = new Map(), level = P.level || P.levels[0], type = level < 3 ? 'TypeA' : 'TypeB', node = stage.find(`${type}/Level${level - 1}`);
    const prefabs = await stage.script('_smallShardPrefab');
    const small = await stage.prefab(stage.target(prefabs._smallShardPrefab)), large = await stage.prefab(stage.target(prefabs._largeShardPrefab));
    await stage.show(node);
    /* The parts of a figure as read: which of its nodes to draw, and their sprites. */
    const figureOf = async (tree, figure, traits) => {
      const v = await zbRemakeScript(tree, figure, '_hairSprites'), lists = [v._hairSprites, v._eyeSprites, v._noseSprites, v._feetSprites], looks = new Map();
      for (const k of figure.kids) {
        const i = ZB_TRAIT_KINDS.indexOf(k.name.toLowerCase());
        if (i < 0 ? traits.every(Boolean) : traits[i]) looks.set(k, i < 0 ? {} : tree.api.target(tree.file, lists[i][stage.back[ZB_TRAIT_KINDS[i]][traits[i] - 1]]));
      }
      return looks;
    };
    /* A shard with the parts read, at a point or, without one, where it is
       in the scene. */
    const shard = async (tree, top, traits, turned, at) => {
      const side = tree.find(turned ? 'Skewed' : 'Flat', top), figure = tree.find('ZMBFlat', side);
      const looks = traits ? await figureOf(tree, figure, traits) : new Map(), on = new Set([tree.find('FrontFace', side), tree.find('BackFace', side), figure, ...looks.keys()]);
      const inside = zbSceneMul(zbSceneInverse(top.m), side.m), byGo = new Map([...looks].map(([k, look]) => [k.go, look])), parts = new Set(figure.kids.map(k => k.go));
      for (const it of await zbRemakeTreeItems(tree, side, { on, at: at ? zbSceneMul(zbRemakeAt(...at), inside) : side.m })) {
        if (!parts.has(it.go) || byGo.has(it.go)) stage.items.push({ ...it, ...byGo.get(it.go), foreign: true });
      }
    };
    const fixed = async (path, traits) => {
      const n = stage.find(path, node);
      stage.drop(n);
      await shard(stage.tree, n, traits, true, null);
    };
    const traits = q => (q ? q.traits : null), F = P.filters;
    await fixed(level < 3 ? 'SmallShard' : 'LeftReflectionShard', traits(P.image));
    const wall = await stage.slots(type + '/DestinationGroups/ShardLayoutGroup'), home = level < 3 ? ZB_SMOKE_REFLECTIONS : ZB_SMOKE_FILTER_HOMES;
    const places = zbRemakeNearest(home.map(p => [p.x, -p.y]), wall), hung = level < 3 ? P.reflections.map(traits) : F.home, size = level < 3 ? small : large;
    for (let i = 0; i < hung.length; i++) if (hung[i]) await shard(size, size.tops[0], hung[i], false, wall[places[i]]);
    if (level < 3) {
      if (P.mirror) await shard(small, small.tops[0], traits(P.mirror), true, stage.find('ShardDropTarget', node).m.slice(4));
      for (const [side, list] of level === 2 ? [['Left', F.cart], ['Right', F.mirror]] : []) {
        const names = [0, 1].map(i => side + i).sort((a, b) => stage.find(a, node).m[4] - stage.find(b, node).m[4]);
        for (let i = 0; i < 2; i++) await fixed(names[i], traits(list[i]));
      }
    } else {
      await fixed(level === 3 ? 'RightReflectionShard' : 'RightReflectionShard0', traits(P.mirror));
      if (level === 4) await fixed('RightReflectionShard4', traits(P.second));
      for (const [side, list] of [['Left', F.cart], ['Right', F.mirror]]) {
        if (!list.length) continue;
        const targets = stage.find(`${side}DropTargets/${list.length} Drop`, node).kids.map(n => [n.m[4], n.m[5]]).sort((a, b) => a[0] - b[0]);
        for (let i = 0; i < list.length; i++) await shard(large, large.tops[0], list[i].traits, true, targets[i]);
      }
    }
    // The crystal in the middle, with the two looks it compares.
    for (const [name, look] of [['ZMBLeft', P.center[0]], ['ZMBRight', P.center[1]]]) {
      if (!look) continue;
      const n = stage.find('BigGemAnimation/' + name), looks = new Map([...await figureOf(stage.tree, n, look.traits)].map(([k, v]) => [k.go, v]));
      for (const it of await stage.show(n)) Object.assign(it, looks.get(it.go));
    }
    // The first cart is at the platform and the second behind it, at two stops of the carts' clip.
    const carts = stage.find('CartGenerator').kids, first = stage.find('TypeA/Level0/DropTargets/LeftDropTargets/1 Drop/ZoombiniDropTarget').m, count = Math.max(1, P.cart.length);
    carts.forEach((n, i) => (i < count && i < 2 ? stage.frame(n, i ? 'position1' : 'position2') : stage.drop(n)));
    P.cart.slice(0, 2).forEach((z, i) => spots.set(z, [first[4] - 135 * i, first[5] + 22]));
    if (level < 3) zbRemakeStand(spots, P.waiting, ZB_WAITING.SMOKE.at, await stage.slots('TypeA/DestinationGroups/ZMBIntroGroup'));
    return { spots, note: (level < 3 ? `The reflections on the wall${level === 2 ? ' and the filters' : ''} are as read.` : 'The filters and the reflections are as read.')
      + (P.level ? '' : ' The screenshot fits levels 3 and 4, and this is level 3.') };
  },

  /* Bubblewonder Abyss. Both games' grids are thirteen squares by thirteen,
     and each square read is at the same row and column here. */
  async MAZE2(stage, P) {
    if (!P.layout) return null;
    const S = { ...await stage.script('_bubblePrefab'), ...await stage.script('_upRed') }, grid = stage.find('Grid'), spots = new Map(), square = ([row, col]) => stage.find(`Row${col + 1}/Node${row + 1}`, grid);
    stage.frame(grid, 'power_up_end');
    // The remake has red, purple, yellow and green. Any other color becomes one of those that no other group has.
    const have = ['red', 'purple', 'yellow', 'green'], used = [...new Set(P.cells.map(c => c.color).filter(c => c && c !== 'white'))];
    const hue = new Map(used.filter(c => have.includes(c)).map(c => [c, c])), changed = used.filter(c => !have.includes(c));
    for (const c of changed) hue.set(c, have.find(h => ![...hue.values()].includes(h)) || 'purple');
    const upper = s => s[0].toUpperCase() + s.slice(1), midground = stage.layers.findIndex(l => l.name === 'Midground');
    const clips = (items, label) => { for (const it of items) if (it.kind === 'clip') Object.assign(it, { label, frame: 0 }); };
    // `after` is how many frames past the label. The sparkles are faint at first.
    const piece = async (field, m, z, label, after = 0) => {
      const tree = await stage.prefab(stage.target(S[field])), top = tree.tops[0], items = await stage.put(tree, top, { at: zbSceneMul(m, top.m), z });
      clips(items, label);
      if (after) for (const it of items) Object.assign(it, { label: null, frame: (await stage.labels(it.swf, it.symbol)).labels[label] + after });
    };
    for (const c of P.cells) {
      const { m, go, name } = square([c.row, c.col]), z = m[5] * 1e-3, at = zbRemakeAt(m[4], m[5]), color = hue.get(c.color) || 'yellow';
      if (c.type === 1) await piece('_vortexPrefab', at, z, 'idle');
      else if (c.type === 5) await piece('_stasisPrefab', at, z, color + '_idle', 40);
      else if (c.type === 6) await piece('_switchPrefab', at, z, color + '_neutral');
      else if (c.type >= 2 && c.type <= 4) {
        // An arrow with a feature is a quarter larger (BubblewonderAbyssTileDirectional.AddZoombiniFilter).
        const sprite = (pptr, order) => stage.items.push({ kind: 'sprite', foreign: true, ...stage.target(pptr), matrix: zbRemakeAt(m[4], m[5], c.type === 2 ? 1.25 : 1), color: null, flipX: false, flipY: false, go, name, layer: midground, order, z });
        ZB_MAZE2_WAYS.forEach((way, d) => { if (c.ways[d] || d === c.dir) sprite(S[`_${way}${d !== c.dir ? 'Inactive' : c.color === 'white' ? '' : upper(color)}`], 0); });
        if (c.type === 2 && c.kind) sprite(S['_zoombini' + upper(c.kind)][stage.back[c.kind][c.value - 1]], 1);
      }
    }
    // The buttons of the launchers in use.
    for (const s of P.seats || []) {
      const [row, col, dir] = ZB_MAZE2_SEATS[s], { m } = square([row, col]), way = dir === 0 ? 'Up' : 'Right';
      const tree = await stage.prefab(stage.target(S['_platformButtonPrefab' + way])), top = tree.tops[0], button = tree.find('Button', top);
      clips(await stage.put(tree, button, { at: zbSceneMul(zbRemakeAt(m[4] + top.m[4], m[5] + top.m[5]), zbSceneMul(zbSceneInverse(top.m), button.m)), z: m[5] * 1e-3 }), 'idle_' + way.toLowerCase());
    }
    // A Zoombini on the grid is over a square, in a bubble. The others stand on the ledge at their corner.
    const ledges = { UpperLeft: [], Exit: [], Entry: [], BottomRight: [] };
    let afloat = 0;
    for (const z of stage.band) {
      if (z.square) {
        const { m } = square(z.square);
        spots.set(z, [m[4], m[5]]);
        // The clip's bubble is 180 by 208 with its middle 122 right of the clip's place and 125 below.
        await piece('_bubblePrefab', zbRemakeAt(m[4] - 122, m[5] + 125 + 45), 0, 'idle');
        afloat++;
      } else ledges[z.y < 240 ? (z.x < 320 ? 'UpperLeft' : 'Exit') : z.x < 420 ? 'Entry' : 'BottomRight'].push(z);
    }
    zbRemakeStand(spots, ledges.Entry, ZB_WAITING.MAZE2.at, await stage.slots('EntryZoombiniSlots'));
    for (const k of ['UpperLeft', 'Exit', 'BottomRight']) {
      const slots = await stage.slots(k + 'ZoombiniSlots');
      ledges[k].forEach((z, i) => { if (slots[i]) spots.set(z, slots[i]); });
    }
    return { spots, note: 'Each arrow, whirlpool and colored square is where it is in the screenshot and points the same way.'
      + (changed.length ? ` The remake has no ${changed.join(' or ')}. Here ${changed.map(c => `${hue.get(c)} is for ${c}`).join(' and ')}.` : '')
      + (afloat ? ` ${afloat === 1 ? 'The Zoombini over the grid is' : `The ${afloat} Zoombinis over the grid are`} at the same square as in the screenshot.` : '') };
  },
};

/* The remake's names for the mudballs' colors and shapes, by their 1996
   numbers (ZB_NET_COLORS, ZB_NET_SHAPES). */
const ZB_REMAKE_MUD = { colors: ['yellow', 'blue', 'green', 'red', 'pink'], shapes: ['square', 'triangle', 'star', 'circle', 'diamond'] };

/* Zoombinis that stand at places of the 1996 game put at the remake's
   slots. `table` is the 1996 places as x, y, x, y, .... Each place is paired
   with the nearest slot once both sets fill the same box, and a Zoombini is
   at the slot of the place where it stands. */
function zbRemakeStand(spots, zoombinis, table, slots) {
  const places = [];
  for (let i = 0; i < table.length; i += 2) places.push([table[i], -table[i + 1]]);
  const to = zbRemakeNearest(places, slots), free = new Set(to.filter(i => i != null));
  for (const z of zoombinis) {
    const order = places.map((p, i) => [Math.hypot(p[0] - z.x, p[1] + z.y), to[i]]).filter(q => free.has(q[1])).sort((a, b) => a[0] - b[0]);
    if (!order.length) return;
    free.delete(order[0][1]);
    spots.set(z, slots[order[0][1]]);
  }
}

/* The remake's toppings for the 1996 ones, by number: the machine's button,
   the layer of the meal on its screen and the part of the meal's clip. */
const ZB_REMAKE_TOPPINGS = [
  { button: 'Pineapple', shown: 'Pineapple', part: 'pineapple_mc' }, { button: 'Peppers', shown: 'Peppers', part: 'peppers_mc' },
  { button: 'Pepperoni', shown: 'Pepperoni', part: 'pepperoni_mc' }, { button: 'Mushroom', shown: 'Mushrooms', part: 'mushrooms_mc' },
  { button: 'Cheese', shown: 'Cheese', part: 'cheese_mc' }, { button: 'Sprinkles', shown: 'Sprinkles', part: 'extras_mc' },
  { button: 'Whip', shown: 'Whip', part: 'cream_mc' }, { button: 'Fudge', shown: 'Fudge', part: 'chocolate_mc' },
];

/* The items of Pizza Pass's machine with its buttons where they are in play.
   Each of the two columns of buttons is centered on its panel, and with
   fewer buttons than in the file it is lower by half of each one missing. */
function zbRemakeButtonsMoved(stage, items, slots) {
  const by = new Map();
  for (const list of [[0, 1, 2, 3, 4], [6, 5, 7]]) {
    const holders = list.map(i => stage.find(ZB_REMAKE_TOPPINGS[i].button + 'Holder')), down = (holders[0].m[5] - holders[1].m[5]) / 2 * list.filter(i => !slots.includes(i)).length;
    for (const h of holders) (function walk(n) { by.set(n.go, down); n.kids.forEach(walk); })(h);
  }
  return items.map(it => (by.get(it.go) ? { ...it, matrix: zbSceneMul([1, 0, 0, 1, 0, -by.get(it.go)], it.matrix) } : it));
}

/* A pairing of two graphs' nodes under which the same nodes are neighbors,
   or null. Each graph is a list of neighbor lists. Of several pairings it is
   one with each node near its partner, from the nodes' places. */
function zbRemakeSameGraph(a, b, placesA, placesB) {
  if (a.length !== b.length) return null;
  const unit = list => {
    const xs = list.map(p => p[0]), ys = list.map(p => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0 || 1, h = Math.max(...ys) - y0 || 1;
    return list.map(p => [(p[0] - x0) / w, (p[1] - y0) / h]);
  };
  const pa = unit(placesA), pb = unit(placesB), out = a.map(() => -1), used = new Set(), sets = b.map(l => new Set(l));
  const far = (i, j) => Math.hypot(pa[i][0] - pb[j][0], pa[i][1] - pb[j][1]);
  const go = i => {
    if (i === a.length) return true;
    for (const j of b.map((_, k) => k).filter(k => !used.has(k) && b[k].length === a[i].length).sort((p, q) => far(i, p) - far(i, q))) {
      if (out.some((o, k) => o >= 0 && a[i].includes(k) !== sets[j].has(o))) continue;
      out[i] = j; used.add(j);
      if (go(i + 1)) return true;
      out[i] = -1; used.delete(j);
    }
    return false;
  };
  return go(0) ? out : null;
}

/* The scene of a puzzle laid out as read: { scene, note, spots, shade }, or
   null where ZB_REMAKE_LAY has no function for it. */
async function zbRemakeLay(place, scene, file, context, puzzle) {
  const lay = ZB_REMAKE_LAY[place];
  if (!lay) return null;
  const stage = await new ZbRemakeStage(scene, file, context).open(), out = await lay(stage, puzzle);
  return out && { ...out, scene: stage.done() };
}
