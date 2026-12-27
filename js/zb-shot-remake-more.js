/* zb-shot-remake-more.js -- the rest of ZB_REMAKE_READ and
   ZB_REMAKE_SEAT (js/zb-shot-remake-pieces.js): Titanic Tattooed Toads,
   Hotel Dimensia, Pizza Pass, Mudball Wall, Mirror Machine and Bubblewonder
   Abyss.
   =========================================================================
   Pure: no DOM. LOAD ORDER: after zb-shot-remake-pieces.js. */

/* The items that `add` would put on a stage. The stage stays as it was. */
async function zbRemakeTaken(stage, add) {
  const kept = stage.items;
  stage.items = [];
  await add();
  const items = stage.items;
  stage.items = kept;
  return items;
}

/* A shard of Mirror Machine: whether one is at a place, and each trait of
   the Zoombini on it, from 1, or 0 where the shard has none. `items(traits)`
   is a Promise of the shard's items. With `whole` the Zoombini is a whole
   one, a reflection's. Else it can have any of its parts, a filter's.
   `last` is for a Zoombini with no crystal of its shape behind it. Whether
   it is there is then read after its traits. `flat` is for a shard in the beam. */
async function zbRemakeReadShard(sight, items, { whole, maybe, last = false, flat = 0 }) {
  const blank = whole ? [1, 1, 1, 1] : [0, 0, 0, 0];
  if (maybe && !last) {
    const there = await sight.choose([{ there: false, items: [] }, { there: true, items: await items(blank) }], { flat });
    if (!there.seen || !there[0].look.there) return null;
  }
  const traits = blank;
  for (let turn = 0; turn < 2; turn++) for (const i of [3, 0, 1, 2]) {
    const looks = [];
    for (let v = whole ? 1 : 0; v <= 5; v++) { const t = [...traits]; t[i] = v; looks.push({ value: v, items: await items(t) }); }
    traits[i] = (await sight.choose(looks, { flat }))[0].look.value;
  }
  if (maybe && last) {
    const there = await sight.choose([{ there: false, items: [] }, { there: true, items: await items(traits) }], { flat });
    if (!there.seen || !there[0].look.there) return null;
  }
  await sight.read([{ items: await items(traits) }]);
  return traits;
}

Object.assign(ZB_REMAKE_READ, {
  /* Titanic Tattooed Toads: each pad's shape and mark, each toad's tattoo
     and the wand. */
  async LILLY(sight) {
    const { stage } = sight, { pads, shapes, marks } = stage.scene.pond, byGo = new Map(stage.items.map(it => [it.go, it]));
    const rows = Math.max(...pads.map(p => p.row)) + 1, table = () => Array.from({ length: rows }, () => []), pond = { pads: { pattern: table(), shape: table(), color: table() }, unread: 0 };
    const bank = stage.items.filter(q => q.kind === 'clip' && q.symbol === 'Toads').sort((a, b) => b.matrix[5] - a.matrix[5]);
    const wand = stage.items.filter(q => /^(Under|Fill|Over)Layer$/.test(q.name)), out = new Set([...bank, ...wand, ...pads.flatMap(p => [byGo.get(p.pad), byGo.get(p.mark)])]);
    stage.items = stage.items.filter(it => !out.has(it) && it.name !== 'ZoombiniDropTarget');
    await sight.open();
    for (const p of pads) {
      const pad = byGo.get(p.pad), mark = byGo.get(p.mark), { row, col } = p;
      const shape = await sight.read([{ value: null, items: [] }, ...shapes.map((s, value) => ({ value, items: [{ ...pad, ...s }] }))]);
      let pattern = null, color = null;
      if (shape.look.value != null) {
        const looks = [{ pattern: null, color: null, items: [] }];
        ZB_REMAKE_PATTERNS.forEach((f, i) => ZB_REMAKE_MARK_COLORS.forEach((c, k) => looks.push({ pattern: i, color: k, items: [{ ...mark, ...marks[`${f}_${c}`] }] })));
        ({ pattern, color } = (await sight.read(looks)).look);
      }
      const read = pattern != null;
      pond.pads.shape[row][col] = read ? shape.look.value : null;
      pond.pads.pattern[row][col] = pattern;
      pond.pads.color[row][col] = color;
      if (!read) pond.unread++;
    }
    const toads = [];
    for (const [toad, it] of bank.entries()) {
      const looks = [{ tattoo: null, items: [] }];
      ZB_REMAKE_TATTOOS.forEach((_, k) => looks.push({ tattoo: k, items: [{ ...it, without: new Set(ZB_REMAKE_TATTOOS.filter((_, j) => j !== k)) }] }));
      const { look } = await sight.read(looks);
      if (look.tattoo != null) toads.push({ toad, tattoo: look.tattoo });
    }
    const there = wand.length ? (await sight.read([{ wand: null, items: [] }, { wand: 0, items: wand }])).look.wand : null;
    return { pond, toads, wand: there, swap: null, state: { pads: pond.unread === pads.length ? null : true } };
  },

  /* Hotel Dimensia. The background is one of four by the level and the view,
     and the one in the scene is stage.scene.hotel. */
  async HOTEL(sight) {
    const { stage } = sight, { near, narrow, level } = stage.scene.hotel;
    for (const name of ['Squirrel', 'Clock']) stage.drop(stage.find(name));
    if (!near) {
      await sight.open();
      return { level: null, doors: [], rooms: [], state: { view: 'far', level: null, chancesLeft: null, turnedAway: null, clock: null, boarded: [] } };
    }
    const grid = stage.find(`PlacementGrid_${narrow ? 'Narrow' : 'Large'}Doors_Game`), size = (await zbRemakeScript(stage.tree, grid, 'scaleFactor')).scaleFactor;
    const door = await stage.prefab(stage.asset('hoteldimensia/' + (narrow ? 'doorsnarrow' : 'doorwide'), 1)), top = door.tops[0], doors = [], boarded = [];
    const labels = narrow ? null : (await stage.labels('swf/HotelDimensia/ZMB_HotelDimensia_Animation.swf', 'doorWide_mc')).labels;
    const clock = stage.find('Clock'), v = await zbRemakeScript(stage.tree, clock, 'gamePos'), days = (await stage.script('_dayLengthPerLevel'))._dayLengthPerLevel;
    await sight.open();
    const stand = async (node, m) => (await zbRemakeSlots(door, node)).map(([x, y]) => { const w = zbSceneMul(m, [1, 0, 0, 1, x, y]); return [w[4], w[5]]; });
    for (let row = level === 1 ? 0 : 4; row >= 0; row--) for (let trunk = 0; trunk < 5; trunk++) {
      const m = zbRemakeAt(...stage.find(`Row${row}/Column${trunk}`, grid).m.slice(4), size), floor = 4 - row, items = (await zbRemakeTreeItems(door, top, { at: m, z: 50 + row })).map(it => ({ ...it, foreign: true }));
      if (narrow) {
        await sight.read([{ items: items.filter(it => it.name === 'doorsNarrow_frame') }]);
        for (let d = 0; d < 5; d++) {
          const swing = items.find(it => it.name === 'DoorAnimation' + d), at = (await stage.labels(swing.swf, swing.symbol)).labels, inside = items.filter(it => it.name === `doorsNarrow_interior${d + 1}`);
          const { look } = await sight.read([{ open: false, items: [{ ...swing, label: null, frame: 1 }] }, { open: true, items: [...inside, { ...swing, label: null, frame: at.door1_open_end }] }]);
          doors.push({ open: look.open, slot: 25 * trunk + 5 * floor + d, room: { trunk: trunk + 1, floor: floor + 1, door: d + 1 }, at: await stand(door.find(`Hallway${d}/DestinationGroup`), m) });
        }
        continue;
      }
      const slot = level === 1 ? 5 * trunk + 4 : 5 * trunk + floor, looks = [], swing = items.find(it => it.name === 'DoorAnimation');
      for (let look = 1; look <= 3; look++) {
        const shut = { ...swing, label: null, frame: labels[`door${look}_open`] };
        looks.push({ is: 'shut', items: [shut] }, { is: 'open', items: [...items.filter(it => it.name === 'doorsWide_interior' + look), { ...swing, label: null, frame: labels[`door${look}_open_end`] }] });
        looks.push({ is: 'boarded', items: [shut, ...items.filter(it => it.name === 'doorsWide_bar' + look)] });
      }
      const { look } = await sight.read(looks);
      doors.push({ open: look.is === 'open', slot, room: { trunk: trunk + 1, floor: floor + 1 }, at: await stand(door.find('DestinationGroup'), m) });
      if (look.is === 'boarded') boarded.push(slot);
    }
    boarded.sort((a, b) => a - b);
    // Levels 2 and 3 have the same picture, and only level 3 has boards.
    const is = level === 2 && boarded.length ? 3 : level;
    let left = null;
    {
      const face = (await zbRemakeTreeItems(stage.tree, clock, { at: zbRemakeAt(v.gamePos.x, v.gamePos.y, v.gameScaleFactor), z: 40 })), dial = face.find(it => it.go === clock.go), at = (await stage.labels(dial.swf, 'clock_mc')).labels, looks = [];
      for (let n = 0; n <= days[is - 1]; n++) looks.push({ left: n, items: face.map(it => (it === dial ? { ...it, label: null, frame: at[`time_${n}_end`] || at['time_' + n] || 1 } : it)) });
      const clocks = await sight.read(looks);
      left = clocks.seen > 20 && clocks.lead > 0.05 ? clocks.look.left : null;
    }
    return { level: is, doors, rooms: doors.filter(d => d.open), state: { view: 'near', level: is, chancesLeft: left, turnedAway: left == null ? null : days[is - 1] - left, clock: null, boarded } };
  },

  /* Pizza Pass: the machine's buttons and screen, and the meals. */
  async PIZZA(sight) {
    const { stage } = sight, canvas = stage.find('EntreeMachine/Canvas'), all = await zbRemakeTreeItems(stage.tree, canvas, { on: 'all' }), overlay = stage.find('ScreenNormal/Overlay');
    const of = (...nodes) => { const go = new Set(nodes.map(n => n.go)); return all.filter(it => go.has(it.go)); }, holders = ZB_REMAKE_TOPPINGS.map(t => stage.find(t.button + 'Holder')), trolls = ['Arno', 'Willa', 'Shyler'];
    // The trolls stand anywhere on the path in play, so they are no part of the reading.
    for (const name of trolls) stage.drop(stage.find('Trolls/' + name));
    stage.items.push(...of(stage.find('Canvas/ScreenNormal')));
    await sight.open();
    // While a meal is on its way the buttons that are up have half their light, the file's color for a button that is off.
    const button = (i, on, dim) => [...of(stage.find('Background', holders[i])).map(it => ({ ...it, dim })), ...of(stage.find('Background/Overlay', holders[i]), ...(on ? [stage.find('Background/Active', holders[i])] : []))];
    const looks = [];
    for (const dim of [1, 0.5]) for (let level = 1; level <= 4; level++) looks.push({ level, dim, items: zbRemakeButtonsMoved(stage, zbPizzaSlots(level).flatMap(i => button(i, false, dim)), zbPizzaSlots(level)) });
    const { look: { level, dim } } = await sight.read(looks);
    const slots = zbPizzaSlots(level), pressed = [];
    for (const i of slots) if ((await sight.read([{ on: false, items: [] }, { on: true, items: zbRemakeButtonsMoved(stage, button(i, true, dim), slots) }])).look.on) pressed.push(i);
    // From level 2 every meal has a pizza and an ice cream, even one with no topping.
    const sundae = level > 1, shown = i => stage.find(ZB_REMAKE_TOPPINGS[i].shown, overlay);
    await sight.read([{ items: of(stage.find('PizzaBase', overlay), ...(sundae ? [stage.find('SundaeBase', overlay)] : []), ...pressed.map(shown)) }]);
    const prefab = await stage.prefab(stage.target((await stage.script('entreeViewSwfPrefab')).entreeViewSwfPrefab)), top = prefab.tops[0], meals = [];
    const places = trolls.map(name => stage.find('IncompleteEntreeLocations/' + name)).concat(stage.find('RejectEntreeLocations')).map(n => n.kids.filter(k => /^Slot\d+$/.test(k.name)));
    for (const [w, list] of places.entries()) for (const slot of list) {
      if (w < 3 && w >= ZB_PIZZA_LEVELS[level - 1].trolls) continue;
      const drawn = await zbRemakeTreeItems(prefab, top, { at: zbRemakeAt(slot.m[4], slot.m[5]), z: slot.z + slot.m[5] * 1e-3 });
      let dx = 0, dy = 0;
      const meal = has => {
        const without = new Set(ZB_REMAKE_TOPPINGS.filter((t, i) => !has.includes(i)).map(t => t.part));
        if (!sundae) without.add('icecream_base_mc');
        return drawn.map(it => ({ ...it, foreign: true, matrix: zbSceneMul([1, 0, 0, 1, dx, dy], it.matrix), ...(it.kind === 'clip' ? { label: 'visible', frame: 0, without } : {}) }));
      };
      const there = await sight.choose([{ there: false, items: [] }, { there: true, items: meal([]) }]);
      if (!there.seen || !there[0].look.there) continue;
      // In play a meal comes to rest a few units from its slot.
      for (const step of [4, 2]) {
        const near = [], [x, y] = [dx, dy];
        for (let i = -2; i <= 2; i++) for (let k = -2; k <= 2; k++) { dx = x + i * step; dy = y + k * step; near.push({ dx, dy, items: meal([]) }); }
        ({ dx, dy } = (await sight.choose(near))[0].look);
      }
      let has = [];
      for (let turn = 0; turn < 2; turn++) for (const i of slots) {
        const rest = has.filter(k => k !== i);
        has = (await sight.choose([{ has: rest, items: meal(rest) }, { has: [...rest, i].sort((a, b) => a - b), items: meal([...rest, i]) }]))[0].look.has;
      }
      await sight.read([{ items: meal(has) }]);
      meals.push({ script: meals.length, where: w === 3 ? -1 : w, eaten: false, meal: has, unread: [] });
    }
    return { level, machine: { level, pressed, unread: [] }, meals, waiting: [], state: { level } };
  },

  /* Mudball Wall: the wall's squares, then the machine. */
  async NET(sight) {
    const { stage } = sight, { tree } = stage, wall = await stage.script('_small1'), balls = await stage.script('_noneSquare'), upper = s => s[0].toUpperCase() + s.slice(1), { colors, shapes } = ZB_REMAKE_MUD;
    const hard = stage.find('HardWall'), high = await zbRemakeTaken(stage, () => stage.show(hard)), low = await zbRemakeTaken(stage, () => stage.picture(stage.find('MachineCoverUp')));
    const ball = stage.find('MudBallClipController'), crystal = stage.find('Crystal');
    stage.drop(hard);
    const tank = stage.items.filter(it => it.go === crystal.go && it.kind === 'clip'), rest = await zbRemakeTaken(stage, () => stage.show(ball));
    stage.drop(ball);
    stage.items = stage.items.filter(it => !tank.includes(it));
    stage.items.push(...await zbRemakeTreeItems(tree, stage.find('Canvas/Machine/ArrowButton')));
    await sight.open();
    const many = (await sight.read([{ high: true, items: high }, { high: false, items: low }])).look.high, small = many ? 'small' : 'large', Small = upper(small), cells = [];
    for (const row of stage.find(many ? 'Canvas/Small' : 'Canvas/Large').kids) for (const column of row.kids) cells.push(...column.kids);
    const prefab = await stage.prefab(stage.target(balls._mudballPrefab)), marks = [], shots = [];
    for (const [cell, n] of cells.entries()) {
      const looks = [{ items: [] }], { m } = n;
      for (const dots of [1, 2, 3]) {
        looks.push({ dots, items: [{ ...await zbRemakeImage(stage.api, stage.target(wall[`_${small}${dots}`]), m, n.rect, n.canvas, null, true), go: n.go, name: n.name, z: n.z }] });
      }
      const splat = (color, shape, inner) => zbRemakeTaken(stage, async () => {
        for (const [part, field] of [['Base', `_${colors[color]}Splat${Small}`], ['Shape', `_${inner == null ? 'none' : colors[inner]}${upper(shapes[shape])}`]]) {
          await stage.picture(prefab.find(part), { tree: prefab, sprite: stage.target(balls[field]), at: zbRemakeAt(m[4], m[5]), z: m[5] * 1e-3 });
        }
      });
      for (let color = 0; color < 5; color++) looks.push({ color, items: await splat(color, 3, many ? color : null) });
      const first = await sight.choose(looks), { look } = first[0];
      if (look.dots) { marks.push({ cell, dots: look.dots, hit: false }); sight.settle(first[0]); }
      if (look.color == null) continue;
      const inside = [];
      for (let color = 0; color < 5; color++) for (let shape = 0; shape < 5; shape++) for (const inner of many ? [0, 1, 2, 3, 4] : [null]) if (color === look.color) inside.push({ color, shape, inner, items: await splat(color, shape, inner) });
      const { items, ...shot } = (await sight.read(inside)).look;
      shots.push({ cell, ...shot });
    }
    const group = async (name, words) => {
      const buttons = stage.find('Canvas/Machine/' + name).kids, looks = [];
      for (const value of [null, 0, 1, 2, 3, 4]) {
        const items = [];
        for (const b of buttons) items.push(...await zbRemakeTreeItems(tree, stage.find(value != null && b.name === upper(words[value]) ? 'DisabledButtonImage' : 'ButtonImage', b)));
        looks.push({ value, items });
      }
      return (await sight.read(looks)).look.value;
    };
    const color = await group('ColorGroup', colors), shape = await group('ShapeGroup', shapes), inner = many ? await group('ShapeColorGroup', colors) : null;
    const levels = [];
    if (tank.length) { const { frames } = await stage.labels(tank[0].swf, tank[0].symbol); for (let n = 0; n < frames; n++) levels.push({ tank: n, items: tank.map(it => ({ ...it, label: null, frame: n + 1 })) }); }
    const full = levels.length ? (await sight.read(levels)).look.tank : null;
    const base = stage.find('Base', ball), paint = stage.find('Paint', ball), form = stage.find('Shape', ball), loads = [{ loaded: null, items: [] }];
    for (let loaded = 0; loaded < 5; loaded++) for (const s of [null, 0, 1, 2, 3, 4]) {
      loads.push({ loaded, shape: s, items: rest.map(it => (it.kind !== 'clip' ? it : it.go === base.go ? { ...it, label: 'formed_ball', frame: 0 } : it.go === paint.go ? { ...it, label: colors[loaded] + '_paint_end', frame: 0 }
        : it.go === form.go ? { ...it, label: s == null ? 'none_none' : `${shapes[s]}_${many && inner != null ? colors[inner] : 'none'}`, frame: 0 } : it)) });
    }
    const { loaded } = (await sight.read(loads)).look;
    return { levels: many ? [3, 4] : [1, 2], marks, shots, machine: { chosen: [inner, shape, color], tank: full, loaded }, over: [], plank: [], waiting: [], moving: [], state: {} };
  },

  /* Mirror Machine: the level by the empty stands, then every shard, the
     crystal in the middle and the carts. */
  async SMOKE(sight) {
    const { stage } = sight, prefabs = await stage.script('_smallShardPrefab'), small = await stage.prefab(stage.target(prefabs._smallShardPrefab)), large = await stage.prefab(stage.target(prefabs._largeShardPrefab));
    const typeOf = level => (level < 3 ? 'TypeA' : 'TypeB'), nodeOf = level => stage.find(`${typeOf(level)}/Level${level - 1}`), back = stage.back;
    const figureOf = async (tree, figure, traits) => {
      const v = await zbRemakeScript(tree, figure, '_hairSprites'), lists = [v._hairSprites, v._eyeSprites, v._noseSprites, v._feetSprites], looks = new Map();
      for (const k of figure.kids) {
        const i = ZB_TRAIT_KINDS.indexOf(k.name.toLowerCase());
        if (i < 0 ? traits.every(Boolean) : traits[i]) looks.set(k, i < 0 ? {} : tree.api.target(tree.file, lists[i][back[ZB_TRAIT_KINDS[i]][traits[i] - 1]]));
      }
      return looks;
    };
    const shard = async (tree, top, traits, turned, at) => {
      const side = tree.find(turned ? 'Skewed' : 'Flat', top), figure = tree.find('ZMBFlat', side), looks = await figureOf(tree, figure, traits);
      const on = new Set([tree.find('FrontFace', side), tree.find('BackFace', side), figure, ...looks.keys()]), inside = zbSceneMul(zbSceneInverse(top.m), side.m);
      const byGo = new Map([...looks].map(([k, look]) => [k.go, look])), parts = new Set(figure.kids.map(k => k.go));
      return (await zbRemakeTreeItems(tree, side, { on, at: at ? zbSceneMul(zbRemakeAt(...at), inside) : side.m })).filter(it => !parts.has(it.go) || byGo.has(it.go)).map(it => ({ ...it, ...byGo.get(it.go), foreign: true }));
    };
    // The beam lights the shards while the machine compares them.
    const carts = stage.find('CartGenerator').kids, beam = Math.max(4, Math.round(30 / sight.fit.scale));
    for (const n of carts) stage.drop(n);
    for (const type of ['TypeA', 'TypeB']) stage.drop(stage.find(type));
    await sight.open();
    const hung = async level => {
      const node = nodeOf(level), wall = await stage.slots(typeOf(level) + '/DestinationGroups/ShardLayoutGroup'), home = level < 3 ? ZB_SMOKE_REFLECTIONS : ZB_SMOKE_FILTER_HOMES;
      const places = zbRemakeNearest(home.map(p => [p.x, -p.y]), wall), size = level < 3 ? small : large, out = [];
      for (let i = 0; i < home.length; i++) out.push(await zbRemakeReadShard(sight, t => shard(size, size.tops[0], t, false, wall[places[i]]), { whole: level < 3, maybe: true }));
      return { node, out };
    };
    // Each level's fixed shards, the ones beside the platform.
    const fixed = level => (level === 1 ? ['SmallShard'] : level === 2 ? ['SmallShard', 'Left0', 'Left1', 'Right0', 'Right1'] : level === 3 ? ['LeftReflectionShard', 'RightReflectionShard'] : ['LeftReflectionShard', 'RightReflectionShard0', 'RightReflectionShard4']);
    const looks = [];
    for (let level = 1; level <= 4; level++) {
      const node = nodeOf(level), items = (await zbRemakeTreeItems(stage.tree, node)).filter(it => !ZB_REMAKE_LIGHT.test(it.name));
      const names = new Set(fixed(level).flatMap(name => { const list = []; (function walk(n) { list.push(n.go); n.kids.forEach(walk); })(stage.find(name, node)); return list; }));
      const plain = items.filter(it => !names.has(it.go)), stands = [];
      for (const name of fixed(level)) stands.push(...await shard(stage.tree, stage.find(name, node), /^(Left|Right)\d$/.test(name) ? [0, 0, 0, 0] : [1, 1, 1, 1], true, null));
      looks.push({ level, plain, items: [...plain, ...stands] });
    }
    const { look } = (await sight.choose(looks, { flat: beam }))[0], { level } = look, node = nodeOf(level);
    await sight.read([{ items: look.plain }]);
    const beside = name => zbRemakeReadShard(sight, t => shard(stage.tree, stage.find(name, node), t, true, null), { whole: !/^(Left|Right)\d$/.test(name), maybe: false, flat: beam });
    const P = { level, levels: [level], reflections: Array(8).fill(null), filters: { home: Array(6).fill(null), cart: [], mirror: [] }, image: null, mirror: null, second: null, center: [null, null], cart: [], waiting: [], state: { level } };
    P.image = { traits: await beside(level < 3 ? 'SmallShard' : 'LeftReflectionShard') };
    const { out } = await hung(level);
    if (level < 3) {
      P.reflections = out.map(traits => traits && { traits });
      const at = stage.find('ShardDropTarget', node).m.slice(4), traits = await zbRemakeReadShard(sight, t => shard(small, small.tops[0], t, true, at), { whole: true, maybe: true, flat: beam });
      P.mirror = traits && { traits };
      for (const [side, list] of level === 2 ? [['Left', P.filters.cart], ['Right', P.filters.mirror]] : []) {
        for (const name of [0, 1].map(i => side + i).sort((a, b) => stage.find(a, node).m[4] - stage.find(b, node).m[4])) list.push({ traits: await beside(name) });
      }
    } else {
      P.filters.home = out;
      P.mirror = { traits: await beside(level === 3 ? 'RightReflectionShard' : 'RightReflectionShard0') };
      if (level === 4) P.second = { traits: await beside('RightReflectionShard4') };
      for (const [side, name] of [['Left', 'cart'], ['Right', 'mirror']]) {
        const sets = [{ at: [], items: [] }];
        for (let n = 1; n <= 3; n++) {
          const at = stage.find(`${side}DropTargets/${n} Drop`, node).kids.map(k => [k.m[4], k.m[5]]).sort((a, b) => a[0] - b[0]), items = [];
          for (const p of at) items.push(...await shard(large, large.tops[0], [0, 0, 0, 0], true, p));
          sets.push({ at, items });
        }
        for (const p of (await sight.choose(sets, { flat: beam }))[0].look.at) P.filters[name].push({ traits: await zbRemakeReadShard(sight, t => shard(large, large.tops[0], t, true, p), { whole: false, maybe: false, flat: beam }) });
      }
    }
    for (const [i, name] of ['ZMBLeft', 'ZMBRight'].entries()) {
      const n = stage.find('BigGemAnimation/' + name), items = await zbRemakeTreeItems(stage.tree, n);
      const traits = await zbRemakeReadShard(sight, async t => { const byGo = new Map([...await figureOf(stage.tree, n, t)].map(([k, v]) => [k.go, v])); return items.filter(it => it.go === n.go || byGo.has(it.go)).map(it => ({ ...it, ...byGo.get(it.go) })); }, { whole: true, maybe: true, last: true, flat: beam });
      P.center[i] = traits && { traits };
    }
    const cart = async (n, label) => { const items = (await zbRemakeTreeItems(stage.tree, n)).filter(it => !ZB_REMAKE_LIGHT.test(it.name)); return items.map(it => (it.kind === 'clip' && it.go === n.go ? { ...it, label, frame: 0 } : it)); };
    const one = await cart(carts[0], 'position2'), two = carts[1] ? await cart(carts[1], 'position1') : [];
    await sight.read([{ items: [] }, { items: one }, { items: [...one, ...two] }]);
    return P;
  },

  /* Bubblewonder Abyss: every square of the grid and the launchers' buttons. */
  async MAZE2(sight) {
    const { stage } = sight, S = { ...await stage.script('_bubblePrefab'), ...await stage.script('_upRed') }, grid = stage.find('Grid'), hues = ['red', 'purple', 'yellow', 'green'], upper = s => s[0].toUpperCase() + s.slice(1);
    const midground = stage.layers.findIndex(l => l.name === 'Midground'), square = (row, col) => stage.find(`Row${col + 1}/Node${row + 1}`, grid), cells = [];
    stage.frame(grid, 'power_up_end');
    await sight.open();
    const piece = async (field, m, z, label, after = 0) => {
      const tree = await stage.prefab(stage.target(S[field])), top = tree.tops[0], items = await zbRemakeTreeItems(tree, top, { at: zbSceneMul(m, top.m), z }), out = [];
      for (const it of items) out.push({ ...it, foreign: true, ...(it.kind !== 'clip' ? {} : after ? { label: null, frame: (await stage.labels(it.swf, it.symbol)).labels[label] + after } : { label, frame: 0 }) });
      return out;
    };
    for (let row = 0; row < 13; row++) for (let col = 0; col < 13; col++) {
      const { m, go, name } = square(row, col), z = m[5] * 1e-3, at = zbRemakeAt(m[4], m[5]);
      const sprite = (pptr, big, order) => ({ kind: 'sprite', foreign: true, ...stage.target(pptr), matrix: zbRemakeAt(m[4], m[5], big ? 1.25 : 1), color: null, flipX: false, flipY: false, go, name, layer: midground, order, z });
      const arrow = (dir, color, ways, big) => ZB_MAZE2_WAYS.flatMap((way, d) => (ways[d] || d === dir ? [sprite(S[`_${way}${d !== dir ? 'Inactive' : color === 'white' ? '' : upper(color)}`], big, 0)] : []));
      const looks = [{ type: 0, items: [] }, { type: 1, items: await piece('_vortexPrefab', at, z, 'idle') }];
      for (const color of hues) {
        looks.push({ type: 5, color, items: await piece('_stasisPrefab', at, z, color + '_idle', 40) }, { type: 6, color, items: await piece('_switchPrefab', at, z, color + '_neutral') });
      }
      for (const color of ['white', ...hues]) for (let dir = 0; dir < 4; dir++) for (const big of [false, true]) looks.push({ type: big ? 2 : 3, color, dir, big, items: arrow(dir, color, [], big) });
      const first = await sight.choose(looks), { look } = first[0];
      if (!first.seen || !look.type) continue;
      // A faint color on the red lines can fit a bare square a little better than the lines do.
      const bare = await sight.choose([looks[0], look]);
      if (!bare[0].look.type || bare.lead < 15) continue;
      if (look.dir == null) { sight.settle(first[0]); cells.push({ row, col, type: look.type, color: look.color || null, ways: [], dir: null, kind: null, value: null }); continue; }
      // The arrow's other ways, faint, and the feature on it.
      const { dir, color, big } = look, sets = [];
      for (let k = 0; k < 16; k++) if (k & (1 << dir)) { const ways = [0, 1, 2, 3].map(d => !!(k & (1 << d))); sets.push({ ways, items: arrow(dir, color, ways, big) }); }
      const { ways } = (await sight.read(sets)).look, features = [{ kind: null, value: null, items: [] }];
      if (big) for (const kind of ZB_TRAIT_KINDS) for (let value = 1; value <= 5; value++) features.push({ kind, value, items: [sprite(S['_zoombini' + upper(kind)][stage.back[kind][value - 1]], true, 1)] });
      const { kind, value } = (await sight.read(features)).look;
      cells.push({ row, col, type: big ? 2 : ways.filter(Boolean).length > 1 ? 4 : 3, color, ways, dir, kind, value });
    }
    const seats = [];
    for (const [s, [row, col, dir]] of ZB_MAZE2_SEATS.entries()) {
      const { m } = square(row, col), way = dir === 0 ? 'Up' : 'Right', tree = await stage.prefab(stage.target(S['_platformButtonPrefab' + way])), top = tree.tops[0], button = tree.find('Button', top);
      const items = (await zbRemakeTreeItems(tree, button, { at: zbSceneMul(zbRemakeAt(m[4] + top.m[4], m[5] + top.m[5]), zbSceneMul(zbSceneInverse(top.m), button.m)), z: m[5] * 1e-3 }))
        .map(it => ({ ...it, foreign: true, ...(it.kind === 'clip' ? { label: 'idle_' + way.toLowerCase(), frame: 0 } : {}) }));
      if ((await sight.read([{ on: false, items: [] }, { on: true, items }])).look.on) seats.push(s);
    }
    return { layout: null, cells, seats, state: {} };
  },
});

Object.assign(ZB_REMAKE_SEAT, {
  async LILLY() {},
  async HOTEL(sight, P, zoombinis) {
    // A Zoombini can cover all of a narrow doorway, so a door with one in it is open too.
    const covered = zbRemakeSeated(zoombinis, P.doors.map(d => d.at[0]), 30);
    P.rooms = P.doors.filter((d, i) => d.open || covered[i]).sort((a, b) => a.slot - b.slot);
    // The first place in a room is at its door, and the others are behind it.
    const places = P.rooms.flatMap(r => r.at.map((at, i) => ({ r, i, at }))), seats = zbRemakeSeated(zoombinis, places.map(p => p.at), 45);
    for (const r of P.rooms) {
      const here = seats.map((z, k) => ({ z, ...places[k] })).filter(q => q.z && q.r === r).sort((a, b) => a.i - b.i).map(q => q.z);
      Object.assign(r, { count: here.length, front: here[0] || null, behind: here.slice(1) });
    }
    P.waiting = zoombinis.filter(z => !seats.includes(z));
  },
  async PIZZA(sight, P, zoombinis) { P.waiting = [...zoombinis]; },
  async NET({ stage }, P, zoombinis) {
    const wall = await stage.slots('WallZoombiniSlots'), entry = await stage.slots('EntryZoombiniSlots'), planks = (await stage.slots('CatapultGroup')).sort((a, b) => b[0] - a[0]);
    const seats = zbRemakeSeated(zoombinis, [...planks, ...entry, ...wall], 80), n = planks.length;
    P.plank = seats.slice(0, n).filter(Boolean);
    P.waiting = seats.slice(n, n + entry.length).filter(Boolean);
    P.over = seats.slice(n + entry.length).filter(Boolean);
    P.moving = zoombinis.filter(z => !seats.includes(z));
  },
  async SMOKE({ stage }, P, zoombinis) {
    const { m } = stage.find('TypeA/Level0/DropTargets/LeftDropTargets/1 Drop/ZoombiniDropTarget'), seats = zbRemakeSeated(zoombinis, [0, 1].map(i => [m[4] - 135 * i, m[5] + 22]), 70);
    P.cart = seats.filter(Boolean);
    // One over the platforms is the light of the beam on a reflection.
    const beam = z => !seats.includes(z) && z.world[0] > m[4] + 100 && Math.abs(z.world[1] - m[5]) < 90;
    P.zoombinis = zoombinis.filter(z => !beam(z));
    P.waiting = P.zoombinis.filter(z => !seats.includes(z));
  },
  async MAZE2({ stage }, P, zoombinis) {
    const grid = stage.find('Grid'), squares = [];
    for (let row = 0; row < 13; row++) for (let col = 0; col < 13; col++) squares.push({ row, col, at: stage.find(`Row${col + 1}/Node${row + 1}`, grid).m.slice(4) });
    // A square of the slanted grid is 72 across, and the ledges are outside it.
    const stands = (await Promise.all(['UpperLeft', 'Exit', 'Entry', 'BottomRight'].map(k => stage.slots(k + 'ZoombiniSlots')))).flat();
    for (const z of zoombinis) {
      const near = q => Math.hypot(z.world[0] - q[0], z.world[1] - q[1]), best = squares.map(s => [near(s.at), s]).sort((a, b) => a[0] - b[0])[0];
      if (best[0] < 60 && best[0] < Math.min(...stands.map(near))) z.square = [best[1].row, best[1].col];
    }
    P.waiting = zoombinis.filter(z => !z.square);
  },
});
