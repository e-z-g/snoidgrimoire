/* zb-shot-remake-pieces.js -- a puzzle's pieces in a screenshot of the 2015
   remake.
   =========================================================================
   ZB_REMAKE_READ is a function for each puzzle, by its 1996 archive. Its
   argument is a ZbRemakeSight. The result is the puzzle's state in the 1996
   numbers, in the form of the readers in js/zb-shot*.js where the piece is
   the same in both games. After it the sight's scene is the one in the
   screenshot, without the Zoombinis. They are read over that scene, since
   the bare one is unlike the screenshot at every piece. Then with
   ZB_REMAKE_SEAT each Zoombini is put in its place in the state.
   =========================================================================
   Pure: no DOM. LOAD ORDER: after zb-shot-remake-sight.js. */

const ZB_REMAKE_READ = {
  /* Allergic Cliffs: how many pegs are out. */
  async BRIDGE(sight) {
    const { stage } = sight, looks = [0, 1, 2, 3, 4, 5, 6].map(gone => ({ gone, items: [] }));
    for (const [name, symbol] of [['BridgeBackground', 'AllergicCliffsBackground'], ['BridgeForeground', 'AllergicCliffsForeground']]) {
      const node = stage.find(name), it = stage.items.find(q => q.go === node.go), at = (await stage.labels(it.swf, symbol)).labels;
      stage.drop(node);
      for (const l of looks) l.items.push({ ...it, label: null, frame: Math.max(1, (l.gone >= 6 ? at.space : at[`face1_peg${l.gone + 1}`]) - 1) });
    }
    await sight.open();
    const { look } = await sight.read(looks);
    return { pegsGone: look.gone, upper: [], lower: [], waiting: [], crossing: [] };
  },

  /* Stone Cold Caves: nothing but the Zoombinis. */
  async TUNNELS(sight) {
    await sight.open();
    return { through: [[], [], [], []], waiting: [] };
  },

  /* The Lion's Lair: the symbols on the wall and the pegs. */
  async CAVES(sight) {
    const { stage } = sight, looks = await stage.script('hair'), kinds = ZB_TRAIT_KINDS, rows = [], names = ['HieroglyphRowTop', 'HieroglyphRowBottom'];
    const gate = stage.find('GateController'), chain = stage.items.find(it => it.go === gate.go);
    for (const row of names) for (const k of stage.find(row).kids) if (/^spot_\d$/.test(k.name)) stage.drop(k);
    stage.drop(gate);
    await sight.open();
    for (const row of names) {
      const node = stage.find(row), v = await zbRemakeScript(stage.tree, node, '_spots'), spots = [];
      for (let i = 0; i < 5; i++) {
        const spot = node.kids.find(k => k.comps.some(c => c.id === v._spots[4 - i].m_PathID)), items = await zbRemakeTreeItems(stage.tree, spot), all = [{ trait: null, value: 0, items: [] }];
        for (const trait of kinds) for (let value = 1; value <= 5; value++) all.push({ trait, value, items: items.map(it => ({ ...it, ...stage.target(looks[trait][stage.back[trait][value - 1]]) })) });
        spots.push(await sight.choose(all));
      }
      // The symbols of a row are all of one trait.
      const best = kinds.map(trait => ({ trait, picks: spots.map(s => s.find(q => q.look.trait == null || q.look.trait === trait)) }))
        .map(q => ({ ...q, off: q.picks.reduce((a, p, i) => a + p.off * spots[i].seen, 0) })).sort((a, b) => a.off - b.off)[0];
      best.picks.forEach((p, i) => { if (spots[i].seen) sight.settle(p); });
      const values = best.picks.map((p, i) => (spots[i].seen > 20 ? p.look.value : null));
      rows.push({ trait: values.some(Boolean) ? best.trait : null, values });
    }
    // The symbols give the level, and at each level four mistakes and one more are allowed.
    const clip = await stage.labels(chain.swf, 'ChainPegsGate'), gates = [], wall = zbShotCavesLevel({ top: rows[0].values, below: rows[1].values });
    for (let allowed = 4; allowed <= 7; allowed++) for (let mistakes = 0; mistakes <= allowed; mistakes++) {
      if (wall && allowed !== wall + 3) continue;
      const without = new Set();
      for (let n = allowed + 1; n <= 7; n++) { without.add('peg_' + n); without.add('hole_' + n); }
      gates.push({ allowed, mistakes, items: [{ ...chain, label: null, frame: clip.labels[`peg${Math.min(7, mistakes + 1)}`], without }] });
    }
    gates.push({ down: true, items: [{ ...chain, label: null, frame: clip.frames }] });
    // With the next peg past the picture's edge two looks fit alike, and then the pegs are unread.
    const { look, seen, lead } = await sight.read(gates), up = seen > 40 && !look.down, sure = up && lead > 0.05, level = wall || (sure ? look.allowed - 3 : null);
    return { stones: Array(16).fill(null), state: { level, wallTraits: [rows[0].trait, rows[1].trait], wallTop: rows[0].values, wallBelow: rows[1].values,
      pegs: sure ? look.allowed - look.mistakes : null, allowed: level && level + 3, mistakes: sure ? look.mistakes : null, gate: look.down ? 'down' : 'up' } };
  },

  /* Fleens! At each place on the branch by the hive, on the cliffs and under
     the tree is a Fleen or none. */
  async FLEENS(sight) {
    const { stage } = sight, prefab = await stage.prefab(stage.target((await stage.script('_fleensPrefab'))._fleensPrefab));
    stage.drop(stage.find('ChaseBlurController'));
    await sight.open();
    const at = async ([x, y], faces) => {
      const v = { feet: 0, eyes: null, nose: null, hair: null }, look = more => zbRemakeFleen(prefab, { ...v, ...more }, x, y, faces);
      const some = async (kind, none) => {
        const looks = none ? [{ value: null, items: [] }] : [];
        for (let i = 0; i < 5; i++) looks.push({ value: i, items: await look({ [kind]: i }) });
        return sight.choose(looks);
      };
      const feet = await some('feet', true);
      if (feet[0].look.value == null || !feet.seen) return null;
      v.feet = feet[0].look.value;
      for (let turn = 0; turn < 2; turn++) for (const kind of ['hair', 'eyes', 'nose', 'feet']) v[kind] = (await some(kind, false))[0].look.value;
      const last = await sight.read([{ there: true, items: await look({}) }, { there: false, items: [] }]);
      if (!last.look.there) return null;
      const [sx, sy] = sight.toShot(x, y);
      return { x: sx, y: sy, world: [x, y], traits: Object.fromEntries(ZB_TRAIT_KINDS.map(t => [t, ZB_REMAKE_FLEEN[t].indexOf(v[t]) + 1])), fit: last.ranked[0].off };
    };
    const all = async (group, faces) => {
      // From the back to the front, since a nearer Fleen is over the ones behind it.
      const slots = await stage.slots(group), out = slots.map(() => null);
      for (const i of slots.map((_, k) => k).sort((a, b) => slots[b][1] - slots[a][1])) out[i] = await at(slots[i], faces);
      return out;
    };
    const cliffs = [...await all('FleenPlatformGroup', -1), ...await all('FleenCliffGroup', -1)];
    return { hive: await all('FleenBranchGroup', -1), others: cliffs, ground: await all('FleenChaseEndGroup', 1), tree: [], waiting: [], away: [] };
  },

  /* Captain Cajun's Ferryboat: which of the four rafts. */
  async FERRY(sight) {
    const { stage } = sight, looks = [];
    for (let i = 0; i < 4; i++) looks.push({ raft: i, items: (await zbRemakeTreeItems(stage.tree, stage.find(`Seats/Level ${i}`))).filter(it => !ZB_REMAKE_LIGHT.test(it.name)) });
    for (let i = 0; i < 4; i++) stage.drop(stage.find(`Seats/Level ${i}`));
    await sight.open();
    const { look } = await sight.read(looks), markers = [];
    for (const n of stage.find(`Level ${look.raft}/Spots Level ${look.raft}`).kids) {
      const v = await zbRemakeScript(stage.tree, n, 'adjacentIndices');
      if (v) markers[v.index] = { near: v.adjacentIndices, at: [n.m[4], n.m[5]] };
    }
    return { level: look.raft + 1, markers, seated: markers.map(() => null), dock: [] };
  },
};

/* The places in the Stone Cold Caves, [{ cave, slot, at }], `at` in the world. */
async function zbRemakeCavePlaces(stage) {
  const places = [];
  for (const [cave, name] of ['UpperLeft', 'UpperRight', 'LowerLeft', 'LowerRight'].entries()) (await stage.slots(name + 'CaveSlots')).forEach((at, slot) => places.push({ cave, slot, at }));
  return places;
}

/* The places in the screenshot for zbRemakeShotZoombinis's `stands`, or null.
   They are for the Stone Cold Caves, where each Zoombini is half behind the
   next. */
async function zbRemakeShotStands({ key, sight }) {
  return key === 'TUNNELS' ? (await zbRemakeCavePlaces(sight.stage)).map(p => sight.toShot(...p.at)) : null;
}

/* Each Zoombini put in its place in the state. A Zoombini's `world` is its
   place in the remake's world. */
const ZB_REMAKE_SEAT = {
  async BRIDGE({ stage }, P, zoombinis) {
    const upper = await stage.slots('UpperExitZoombiniSlots'), lower = await stage.slots('LowerExitZoombiniSlots'), entry = stage.scene.arrival || [];
    const seats = zbRemakeSeated(zoombinis, [...upper, ...lower, ...entry], 90);
    P.upper = seats.slice(0, upper.length).filter(Boolean);
    P.lower = seats.slice(upper.length, upper.length + lower.length).filter(Boolean);
    P.waiting = seats.slice(upper.length + lower.length).filter(Boolean);
    P.crossing = zoombinis.filter(z => !seats.includes(z));
  },
  async TUNNELS({ stage }, P, zoombinis) {
    const places = await zbRemakeCavePlaces(stage), seats = zbRemakeSeated(zoombinis, places.map(p => p.at), 90);
    seats.forEach((z, i) => { if (z) { z.where = { cave: places[i].cave, slot: places[i].slot }; P.through[places[i].cave].push(z); } });
    P.waiting = zoombinis.filter(z => !seats.includes(z));
  },
  async CAVES({ stage }, P, zoombinis) { P.stones = zbRemakeSeated(zoombinis, stage.scene.lair, 60); },
  async FLEENS({ stage }, P, zoombinis) {
    P.tree = zbRemakeSeated(zoombinis, await stage.slots('ZMBChaseEndGroup'), 70);
    P.waiting = zoombinis.filter(z => !P.tree.includes(z));
  },
  async FERRY(sight, P, zoombinis) {
    P.seated = zbRemakeSeated(zoombinis, P.markers.map(m => m.at), 80);
    P.dock = zoombinis.filter(z => !P.seated.includes(z));
  },
};
