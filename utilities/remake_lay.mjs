// The puzzles' layouts in the 2015 remake (js/zb-remake-pieces.js), tried in
// Node on readings made up here, for utilities/remake_check.mjs. There is a
// reading for each puzzle at each level, with every color, shape, topping
// and trait value in one of them. In each drawing every sprite and clip is
// looked up in the build, with the clip's label or frame, and every
// Zoombini in the puzzle is at a place where no other one is.
import { archiveBytes, haveDisc } from './load.mjs';

const KINDS = ['hair', 'eyes', 'nose', 'feet'];
// A remake number for each 1996 value, in any order.
const BACK = { hair: [1, 0, 3, 2, 4], eyes: [0, 1, 4, 3, 2], nose: [4, 0, 1, 2, 3], feet: [2, 1, 0, 3, 4] };

const zoombini = (i, more = {}) => ({ traits: Object.fromEntries(KINDS.map((k, t) => [k, (i + t * 2) % 5 + 1])), x: 40 + 30 * (i % 8), y: 300 + 30 * (i >> 3), ...more });
const four = i => KINDS.map((k, t) => (i + t) % 5 + 1);

function readings(S) {
  const out = [], add = (place, name, puzzle, check, band) => out.push({ place, name, puzzle, check, band: band || [] });

  for (const gone of [0, 2, 6]) {
    const band = [0, 1, 2, 3, 4].map(i => zoombini(i));
    add('BRIDGE', `${gone} pegs out`, { pegsGone: gone, upper: band.slice(0, 3), lower: band.slice(3) }, ({ spots, fail }) => {
      const ys = band.map(z => spots.get(z)[1]);
      if (Math.min(...ys.slice(0, 3)) <= Math.max(...ys.slice(3))) fail('the Zoombinis past the upper bridge are not above the others');
    });
  }

  const inCaves = [0, 1, 2, 3].map(cave => zoombini(cave, { where: { cave, slot: 0 } })).concat(zoombini(4, { where: { cave: 3, slot: 15 } }));
  add('TUNNELS', 'one in each cave', { through: [inCaves.slice(0, 2), inCaves.slice(2)] }, ({ spots, fail }) => {
    const [ul, ur, ll, lr] = inCaves.map(z => spots.get(z));
    if (!(ul[0] < ur[0] && ll[0] < lr[0] && ul[1] > ll[1] && ur[1] > lr[1])) fail('the four caves are not at the four corners');
  });

  for (const level of [1, 2, 3, 4]) for (const down of [false, true]) {
    const order = [4, 1, 5, 2, 3], show = keep => order.map((v, i) => (keep.includes(i) ? v : 0));
    const wallTop = show([[0, 1, 2, 3, 4], [1, 4], [0, 3], []][level - 1]), wallBelow = show(level === 3 ? [2, 4] : []);
    const z = zoombini(1), stones = Array.from({ length: 16 }, (_, k) => (k === 6 ? z : null));
    const state = { level, wallTraits: ['hair', level === 3 ? 'nose' : null], wallTop, wallBelow, pegs: 2, allowed: level + 3, mistakes: level + 1, gate: down ? 'down' : 'up' };
    add('CAVES', `level ${level}${down ? ', the gate down' : ''}`, { stones, state }, ({ spots, scene, drawn, fail }) => {
      if (spots.size !== 1 || spots.get(z) !== scene.lair[6]) fail('the Zoombini on the seventh stone is not drawn there');
      // The first symbol is at the ledge, on the left in both games.
      const symbols = drawn.filter(it => /^spot_\d$/.test(it.name)).sort((a, b) => a.matrix[4] - b.matrix[4]), expected = [...wallTop, ...wallBelow].filter(Boolean).length;
      if (symbols.length !== expected) fail(`${symbols.length} symbols on the wall for ${expected}`);
      if (level === 1 && symbols.map(it => `${it.file} ${it.pathId}`).join() !== order.map(v => scene.symbols.hair[BACK.hair[v - 1]]).join()) fail('the symbols from the ledge on are not in the 1996 order');
    });
  }

  const fleen = (i, x, y) => ({ x, y, traits: Object.fromEntries(KINDS.map((k, t) => [k, (i + t) % 5 + 1])) });
  const places = Array.from({ length: 11 }, (_, i) => fleen(i, 440 + 45 * (i % 4), 60 + 45 * (i >> 2)));
  const up = [zoombini(0), zoombini(1)];
  add('FLEENS', 'sixteen Fleens', { hive: [0, 1, 2].map(i => fleen(i + 2, 0, 0)), others: places, ground: [fleen(3, 0, 0), fleen(4, 0, 0)], tree: up }, ({ spots, drawn, fail }) => {
    const heads = drawn.filter(it => /^fleens_feet_\d_head/.test(it.symbol || ''));
    if (heads.length !== 16) fail(`${heads.length} Fleens for 16`);
    if (spots.size !== 2) fail('a Zoombini on the branch is not drawn there');
  });

  if (haveDisc()) {
    const ferry = S.openMohawk(archiveBytes('FERRY'));
    for (const level of [1, 2, 3, 4]) {
      const seats = S.zbFerryRaft(ferry, S.zbFerryRaftScript(level, 16)), near = S.zbFerryNeighbors(seats, level), seating = seats.map((s, i) => zoombini(i));
      add('FERRY', `level ${level}`, { level, seats, seating }, ({ spots, note, fail }) => {
        if (spots.size !== seats.length) return fail(`${spots.size} of ${seats.length} seats have a match (${note})`);
        const far = (i, j) => Math.hypot(...[0, 1].map(k => spots.get(seating[i])[k] - spots.get(seating[j])[k]));
        const mean = list => list.reduce((a, b) => a + b, 0) / list.length, pairs = seats.flatMap((s, i) => seats.map((t, j) => [i, j]).filter(([a, b]) => a < b));
        const [next, rest] = [true, false].map(is => mean(pairs.filter(([i, j]) => near[i].includes(j) === is).map(([i, j]) => far(i, j))));
        if (next * 1.5 > rest) fail('neighbors in the 1996 raft are not next to each other');
      });
    }
  }

  for (const level of [1, 2, 3, 4]) {
    const front = zoombini(0), behind = [zoombini(1), zoombini(2)], slot = level === 1 ? 9 : 7, boarded = level === 3 ? [2, 3] : [];
    add('HOTEL', `level ${level}`, { state: { view: 'near', level, boarded, chancesLeft: 5 }, rooms: [{ slot, front, behind }] }, ({ spots, shade, drawn, fail }) => {
      if (![front, ...behind].every(z => spots.has(z))) fail('a Zoombini in a room is not drawn there');
      if (!(shade > 0)) fail('no dusk after some were turned away');
      const bars = drawn.filter(it => /^doorsWide_bar/.test(it.name)).length;
      if (bars !== boarded.length) fail(`${bars} boarded doors for ${boarded.length}`);
    });
  }
  add('HOTEL', 'from far off', { state: { view: 'far', level: 3, boarded: [2] }, rooms: [] }, ({ spots, shade, fail }) => {
    if (spots.size !== 3 || shade) fail('the band is not in front of the hotel');
  }, [0, 1, 2].map(i => zoombini(i)));

  for (const level of [1, 2, 3, 4]) {
    const slots = S.zbPizzaSlots(level), trolls = S.ZB_PIZZA_LEVELS[level - 1].trolls;
    const meals = [...Array(trolls).keys(), -1].map((where, i) => ({ script: 12016 + i, where, meal: i ? slots : [slots[0]], unread: [], eaten: false }));
    add('PIZZA', `level ${level}`, { level, machine: { pressed: slots }, meals }, ({ drawn, fail }) => {
      const clips = drawn.filter(it => it.kind === 'clip' && it.without);
      if (clips.length !== meals.length) return fail(`${clips.length} meals for ${meals.length}`);
      for (const it of clips) for (const name of it.without) if (!it.parts.has(name)) fail(`no part of a meal's clip is named ${name}`);
    });
  }

  for (const levels of [[1, 2], [3, 4]]) {
    const high = levels[0] > 2, step = high ? 5 : 1, plank = [0, 1, 2].map(i => zoombini(i));
    const shots = Array.from({ length: 5 }, (_, i) => ({ cell: i * step * 5 + i, color: i, shape: (i + 1) % 5, inner: high ? (i + 2) % 5 : null }));
    const marks = [1, 2, 3].map(dots => ({ cell: 5 * dots, dots }));
    add('NET', `levels ${levels.join(' and ')}`, { levels, marks, shots, plank, over: [], waiting: [], machine: { chosen: [high ? 1 : null, 3, 2], tank: 5, loaded: 2 } }, ({ spots, drawn, fail }) => {
      const landed = drawn.filter(it => it.kind === 'sprite' && it.foreign);
      if (landed.length !== 2 * shots.length) fail(`${landed.length} sprites for ${shots.length} mudballs`);
      const xs = plank.map(z => spots.get(z)[0]);
      if (!(xs[0] > xs[1] && xs[1] > xs[2])) fail('the first on the plank is not the nearest to the machine');
    });
  }

  for (const level of [1, 2, 3, 4]) {
    const riders = level === 1 ? [zoombini(0)] : [zoombini(0), zoombini(1)], look = i => ({ traits: four(i) }), one = i => four(i).map((v, t) => (t === i % 4 ? v : 0));
    const filters = { home: Array.from({ length: 6 }, (_, i) => (level > 2 && i < 4 ? one(i) : null)), cart: level === 1 ? [] : [{ traits: one(1) }, { traits: one(2) }], mirror: level === 1 ? [] : [{ traits: one(3) }] };
    if (level === 2) filters.mirror.push({ traits: one(0) });
    const reflections = Array.from({ length: 8 }, (_, i) => (level < 3 ? look(i) : null));
    add('SMOKE', `level ${level}`, { level, levels: [level], filters, reflections, image: look(1), mirror: look(2), second: level === 4 ? look(3) : null, center: [look(0), look(4)], cart: riders, waiting: [] }, ({ spots, fail }) => {
      if (spots.size !== riders.length) fail('a rider is not in the cart');
      if (riders[1] && spots.get(riders[1])[0] >= spots.get(riders[0])[0]) fail('the second rider is not behind the first');
    });
  }

  const cells = [], colors = ['red', 'purple', 'yellow', 'green'];
  for (let k = 0; k < 4; k++) {
    cells.push({ type: 1, row: 0, col: k, color: 'white', ways: [] }, { type: 5, row: 1, col: k, color: colors[k], ways: [] }, { type: 6, row: 2, col: k, color: colors[k], ways: [] });
    cells.push({ type: 3, row: 3, col: k, color: 'white', dir: k, ways: [0, 1, 2, 3].map(d => d === k) }, { type: 4, row: 4 + k, col: k, color: colors[k], dir: k, ways: [true, true, true, true] });
    for (let v = 1; v <= 5; v++) cells.push({ type: 2, row: 7 + v, col: 5 + k, color: 'white', dir: k, ways: [0, 1, 2, 3].map(d => d === k), kind: KINDS[k], value: v });
  }
  const band = [zoombini(0, { square: [6, 6] }), zoombini(1, { x: 60, y: 380 }), zoombini(2, { x: 560, y: 60 })];
  add('MAZE2', 'every kind of square', { layout: 16604, cells, seats: [0, 1] }, ({ spots, drawn, fail }) => {
    if (spots.size !== 3) fail(`${spots.size} Zoombinis placed for 3`);
    // One for each white arrow and feature arrow, four for each turning one.
    const arrows = drawn.filter(it => it.kind === 'sprite' && it.foreign && it.order === 0).length;
    if (arrows !== 4 + 16 + 20) fail(`${arrows} arrows for 40`);
  }, band);
  return out;
}

/* Try every reading. `build` is { sceneList, sceneApi, sortingLayers, atPath,
   swfAt, readAt, targetOf } of remake_check.mjs. Returns how many readings
   were drawn, and in how many places. */
export async function checkLayouts(S, build, fail) {
  const { sceneApi: api, sortingLayers: layers } = build, letters = s => s.toLowerCase().replace(/[^a-z]/g, ''), scenes = new Map(), places = new Set();
  const sceneOf = async key => {
    if (scenes.has(key)) return scenes.get(key);
    const name = letters(S.ZB_PLACE_BY_KEY.get(key).name);
    const n = build.sceneList.findIndex(p => { const w = letters(p.split('/').pop().replace(/\.unity$/, '')); return w.length > 4 && name.includes(w); });
    if (n < 0) throw new Error(`no scene is named as ${key} is`);
    const file = 'level' + n, scene = await S.zbRemakeScene(file, api, layers);
    if (key === 'CAVES') {
      // The wall's symbols, by trait, from the script with the four lists.
      const tree = await S.zbRemakeTree(file, api, layers);
      for (const node of tree.nodes) {
        const v = await S.zbRemakeScript(tree, node, 'hair');
        if (v) { scene.symbols = { hair: v.hair.map(p => { const t = build.targetOf(file, p); return `${t.file} ${t.pathId}`; }) }; break; }
      }
    }
    scenes.set(key, { file, scene });
    return scenes.get(key);
  };
  const labels = async (swfPath, symbol) => {
    const swf = build.swfAt(swfPath), clip = swf && swf.byClass[symbol];
    return { labels: (clip && clip.labels) || {}, frames: clip ? clip.frames.length : 1 };
  };
  let count = 0;
  for (const { place, name, puzzle, check, band } of readings(S)) {
    const bad = m => fail(`${place}, ${name}: ${m}`);
    try {
      const { file, scene } = await sceneOf(place);
      const laid = await S.zbRemakeLay(place, scene, file, { api, layers, back: BACK, band, labels, asset: (p, cls) => build.atPath(p, cls) }, puzzle);
      if (!laid) { bad('there is no drawing'); continue; }
      for (const it of laid.scene.items) {
        if (it.kind === 'sprite') {
          const v = it.file && build.readAt(it.file, it.pathId);
          if (!v || !v.m_RD || !build.targetOf(it.file, v.m_RD.texture)) bad(`${it.name}: its sprite is not found`);
        } else {
          const swf = build.swfAt(it.swf), clip = swf && swf.byClass[it.symbol];
          if (!clip) { bad(`${it.name}: the clip ${it.symbol} of ${it.swf} is not found`); continue; }
          if (it.label && !(it.label in clip.labels)) bad(`${it.name}: no label of ${it.symbol} is ${it.label}`);
          if (!it.label && !(it.frame >= 0 && it.frame <= clip.frames.length)) bad(`${it.name}: frame ${it.frame} of ${it.symbol}'s ${clip.frames.length}`);
          if (it.without) {
            it.parts = new Set();
            for (const op of S.zbUniSwfFrame(swf, it.symbol, (clip.labels[it.label] || it.frame || 1) - 1, { showHidden: true })) for (const part of op.chain) it.parts.add(part);
          }
        }
        if (!it.matrix.every(Number.isFinite)) bad(`${it.name}: its place is not a number`);
      }
      const spots = [...laid.spots.values()];
      if (spots.some(p => !p || !p.every(Number.isFinite))) bad('a Zoombini’s place is not a number');
      else if (new Set(spots.map(p => p.slice(0, 2).join())).size !== spots.length) bad('two Zoombinis are at one place');
      check({ ...laid, scene, drawn: laid.scene.items, fail: bad });
      count++;
      places.add(place);
    } catch (e) { bad(e.message); }
  }
  return { count, places: places.size };
}
