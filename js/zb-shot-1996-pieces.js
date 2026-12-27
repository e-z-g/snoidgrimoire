/* zb-shot-1996-pieces.js -- a puzzle's pieces drawn in the 1996 game's scene,
   from a reading of a screenshot of the 2015 remake.
   =========================================================================
   ZB_1996_LAY is a function for each puzzle, by its archive. Its arguments
   are a Zb1996Stage and the puzzle's state, in the form of ZB_REMAKE_READ's
   results (js/zb-shot-remake-pieces.js) and of the readers in js/zb-shot*.js.
   With it the pieces go on the stage, each a sprite at its place in the
   program. The places, the sheets and the shapes are those the 1996 readers
   use, with their sources in those files. The result is { spots, note }.
   `spots` is a Map from a Zoombini in the puzzle to its place [x, y, box],
   `box` the part of the frame it shows in, if not all of it.
   zb1996Scene draws the frame, the Zoombinis with no spot at the program's
   places for a band coming to the puzzle.
   =========================================================================
   Pure: no DOM. LOAD ORDER: after the zb-shot-*.js files. */

class Zb1996Stage {
  constructor(arc, zarc, key) {
    Object.assign(this, { arc, zarc, key, back: [], front: [], snoids: [], picture: null, shade: null, kept: new Map() });
  }
  keep(k, make) { if (!this.kept.has(k)) this.kept.set(k, make()); return this.kept.get(k); }
  sheet(id) { return this.keep('t' + id, () => decodeBitmapResource(this.arc.get('tBMP', id)).frames); }
  regs(id) { return this.keep('r' + id, () => parseRegs(this.arc.get('REGS', id))); }
  /* A feature script's ticks that have records. */
  ticks(id) { return this.keep('s' + id, () => zbFeatureTicks(parseScript(this.arc.get('SCRB', id), 'SCRB')).filter(t => t.records.length)); }
  /* A sheet's shape with its corner at (x, y), minus its registration point
     where the first of the two REGS is given. */
  put(sheet, shape, x, y, regs = null, list = this.back) {
    const sprite = this.sheet(sheet)[shape - 1];
    if (sprite) list.push({ sprite, x: x - (regs == null ? 0 : this.regs(regs)[shape]), y: y - (regs == null ? 0 : this.regs(regs + 1)[shape]) });
  }
  /* A tick of a feature script, from the end where `tick` is below 0. */
  script(id, sheet, tick = 0, regs = null, list = this.back) {
    const ticks = this.ticks(id), t = ticks[tick < 0 ? ticks.length + tick : tick];
    if (t) for (const r of t.records) if (r.shape > 0) this.put(sheet, r.shape, r.x, r.y, regs, list);
  }
}

/* Sprites copied over a frame of indices. */
function zb1996Copy(pixels, list) {
  for (const { sprite: f, x: X, y: Y, box } of list) {
    if (!f) continue; // the part of an unread trait
    for (let y = 0; y < f.height; y++) {
      for (let x = 0; x < f.width; x++) {
        const v = f.pixels[y * f.width + x], px = X + x, py = Y + y;
        if (!v || px < 0 || py < 0 || px >= ZB_SHOT_W || py >= ZB_SHOT_H) continue;
        if (!box || (px >= box[0] && py >= box[1] && px < box[2] && py < box[3])) pixels[py * ZB_SHOT_W + px] = v;
      }
    }
  }
}

/* The puzzle at `key` drawn as read: { pixels, picture, shade, note, left },
   640 x 480 indices, the picture's tBMP number, the palette's change (a function
   of the palette, or null), the text over the drawing and how many
   Zoombinis are left out. It is null where ZB_1996_LAY has no function for
   the puzzle or the state is not enough for a drawing. */
function zb1996Scene(arc, zarc, key, P, zoombinis) {
  const lay = ZB_1996_LAY[key];
  if (!lay || !P) return null;
  const stage = new Zb1996Stage(arc, zarc, key), laid = lay(stage, P);
  if (!laid) return null;
  stage.picture ||= zbPlacePicture(arc, key, 1).layers[0].id;
  const pixels = Uint8Array.from(stage.pixels || stage.sheet(stage.picture)[0].pixels), sheet = zbSnoidSheet(zarc), W = laid.waiting || ZB_WAITING[key], at = W ? W.at : [];
  const rest = zoombinis.filter(z => !laid.spots.has(z)), stand = [...laid.spots].map(([z, [x, y, box, tick]]) => ({ z, x, y, box, tick, sheet }));
  rest.forEach((z, i) => { if (2 * i < at.length) stand.push({ z, x: at[2 * i], y: at[2 * i + 1], sheet: W.small ? zbSnoidSheet(zarc, 'small') : sheet }); });
  zb1996Copy(pixels, stage.back);
  for (const s of [...stand, ...stage.snoids].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const placed = s.tick ? zbSnoidPlacements(s.sheet, s.z.traits, s.tick) : zbZoombiniPlacements(s.sheet, s.z.traits);
    zb1996Copy(pixels, placed.map(p => ({ sprite: s.sheet.frames[p.frame], x: s.x + p.x, y: s.y + p.y, box: s.box })));
  }
  zb1996Copy(pixels, stage.front);
  const waiting = Math.min(rest.length, at.length / 2);
  return { pixels, picture: stage.picture, shade: stage.shade, left: rest.length - waiting,
    note: laid.note + (waiting ? ` ${laid.spots.size ? 'The other Zoombinis stand' : 'The band stands'} at the 1996 program’s spots for a band coming here.` : '') };
}

/* How a number of pieces unread is put in the text over a drawing. */
const zb1996Unread = (n, one, many, then) => (n ? ` ${n === 1 ? `One ${one} is` : `${n} ${many} are`} unread and ${then}.` : '');

/* A snoid's tick with its first record at (0, 0), for a script whose place is
   the first record's. */
function zb1996Tick(arc, script, tick, facing = 0) {
  const ticks = zbSnoidTicks(parseScript(arc.get('SCRS', script), 'SCRS')), t = ticks[tick < 0 ? ticks.length + tick : tick], [a] = t.records;
  return { layout: t.layout, facing, records: t.records.map(r => ({ ...r, x: r.x - a.x, y: r.y - a.y })) };
}

const ZB_1996_LAY = {
  /* Allergic Cliffs: the gate with its pegs, and the Zoombinis across. */
  BRIDGE(stage, P) {
    const spots = new Map(), A = ZB_BRIDGE_ARRIVALS, G = ZB_BRIDGE_GATE, gone = P.pegsGone ?? 0, regs = regsFor(stage.arc, stage.sheet(1200).length);
    // The two bridges, the jars their ropes are tied to, and the gate.
    for (const id of [1201, 1200]) stage.script(id, 1200);
    for (const id of [1103, 1104, 1105, 1106]) stage.script(id, 1100);
    const ticks = stage.ticks(G.script + Math.min(gone, 5));
    for (const r of ticks[gone < 6 ? 0 : ticks.length - 1].records) if (r.shape > 0) stage.back.push({ sprite: stage.sheet(1200)[r.shape - 1], x: r.x - (regs ? regs.xs[r.shape] : 0), y: r.y - (regs ? regs.ys[r.shape] : 0) });
    // The trees in front of a waiting band.
    for (const id of [1100, 1101, 1102]) stage.script(id, 1100, 0, null, stage.front);
    for (const [list, { at }] of [[P.upper, A.upper], [P.lower, A.lower]]) list.forEach((z, i) => { if (2 * i < at.length) spots.set(z, [at[2 * i], at[2 * i + 1]]); });
    return { spots, note: 'The Zoombinis across each bridge and the pegs left are as read.' };
  },

  /* Stone Cold Caves: the Zoombinis let through, each in its cave. */
  TUNNELS(stage, P) {
    // In the caves they are turned partly to the right, as in ZOOMBINI's snoid script 101.
    const spots = new Map(), turned = zb1996Tick(stage.zarc, 101, 0);
    for (const z of P.through.flat()) { const at = z.where && ZB_TUNNELS_CAVES.at[z.where.cave]; if (at) spots.set(z, [at[2 * z.where.slot], at[2 * z.where.slot + 1], null, turned]); }
    // The walls in front of the caves, and the four guardians.
    for (let id = 9000; id <= 9006; id++) stage.script(id, 9000, 0, null, stage.front);
    for (let id = 6000; id <= 6003; id++) stage.script(id, 6000, 0, null, stage.front);
    return { spots, note: 'Each Zoombini let through is in the same cave as in the screenshot.' };
  },

  /* Pizza Pass: the machine with its buttons, the meals, the trolls and the
     stone in front of Arno. */
  PIZZA(stage, P) {
    const K = ZB_SHOT_PIZZA, { level } = P;
    if (!level) return null;
    stage.script(7000, K.machineSheet, -1);
    // The meal on the machine's screen: the pizza, its toppings, the sundae and its toppings.
    const screen = { 61: 4, 60: 3, 59: 2, 58: 1, 57: 0, 69: 7, 68: 6, 67: 5 };
    for (const r of stage.ticks(7000 + level)[0].records) if (!(r.shape in screen) || P.machine.pressed.includes(screen[r.shape])) stage.put(K.machineSheet, r.shape, r.x, r.y);
    zbPizzaSlots(level).forEach((topping, k) => stage.script(K.buttons[level - 1] + 2 * k + (P.machine.pressed.includes(topping) ? 1 : 0), K.machineSheet));
    const places = zbShotPizzaPlaces(stage.arc, level), taken = new Set(), eaten = new Set(P.meals.filter(m => m.eaten).map(m => m.where));
    for (const m of P.meals) {
      const place = places.find(p => p.script === m.script && !taken.has(p)) || places.find(p => p.where === m.where && p.eaten === m.eaten && !taken.has(p));
      if (!place) continue;
      taken.add(place);
      for (const l of place.layers) if (l.topping < 0 || m.meal.includes(l.topping)) stage.back.push(l);
    }
    for (let t = 0; t < ZB_PIZZA_LEVELS[level - 1].trolls; t++) if (!eaten.has(t) && !(P.waiting && P.waiting[t] === false)) stage.script(K.waiting[t], K.eaten[t].sheet);
    stage.script(8033, K.eaten[0].sheet);
    const has = new Set([...P.machine.pressed, ...P.meals.flatMap(m => m.meal)]), names = [[0, 'pineapple is olives here'], [7, 'sprinkles are a cherry here']].filter(([t]) => has.has(t)).map(q => q[1]);
    return { spots: new Map(), note: `The buttons and the meals are as read, at level ${level}. The trolls stand where they wait.`
      + (names.length ? ` The remake’s ${names.join(', and its ')}.` : '') };
  },

  /* Captain Cajun's Ferryboat: the raft of the level that has the same
     seats next to each other, and the Zoombinis aboard. */
  FERRY(stage, P) {
    const K = ZB_SHOT_FERRY, spots = new Map(), { level } = P;
    if (!level) return null;
    let script = P.script, seated = P.seating, seats = null;
    const first = K.first + 5 * (level - 1), rafts = [0, 1, 2, 3, 4].map(k => first + k).filter(s => stage.arc.has('SCRB', s));
    if (script) seats = zbFerryRaft(stage.arc, script);
    else {
      const near = P.markers.map(m => m.near), at = P.markers.map(m => [m.at[0], -m.at[1]]);
      for (const s of rafts) {
        const list = zbFerryRaft(stage.arc, s), same = zbRemakeSameGraph(near, zbFerryNeighbors(list, level), at, list.map(q => [q.x, q.y]));
        if (!same) continue;
        [script, seats] = [s, list];
        seated = list.map(() => null);
        P.seated.forEach((z, i) => { if (z) seated[same[i]] = z; });
        break;
      }
    }
    const { frames } = parseScript(stage.arc.get('SCRB', script || first), 'SCRB');
    stage.script(1601, 1600);
    stage.script(1800, 1800);
    for (let k = 0; k < frames[0].records.length; k++) for (const r of [frames[0].records[k], frames[1].records[k]]) if (r && r.shape > 0) stage.put(ZB_FERRY_SEAT.sheet, r.shape, r.x, r.y);
    if (!seats) return { spots, note: 'Nobody is seated here. The seats of this raft are on no raft of the 1996 game.' };
    seated.forEach((z, i) => { if (z) spots.set(z, [seats[i].x + K.dropX, seats[i].y + K.dropY]); });
    return { spots, note: `This raft, at level ${level}, has the same seats next to each other as the one in the screenshot.${spots.size ? ' Each Zoombini aboard is in the matching seat.' : ''}` };
  },

  /* Titanic Tattooed Toads: the pads, the toads on the bank and the wand. */
  LILLY(stage, P) {
    const K = ZB_SHOT_LILLY, { pads } = P.pond, rowX = stage.regs(K.rowX), rowY = stage.regs(K.rowY);
    let unread = 0;
    for (let row = 0; row < 12; row++) for (let col = 0; col < 12; col++) {
      const shape = pads.shape[row][col], x = K.stepX * col + rowX[row + 1], y = K.columnY[col] + rowY[row + 1];
      if (shape == null) { unread++; continue; }
      stage.put(K.sheet, shape + 1, x, y, K.shapeX);
      stage.put(K.sheet, 5 + 3 * pads.color[row][col] + pads.pattern[row][col], x, y, K.shapeX);
    }
    for (const { toad, tattoo } of P.toads) {
      const [body, mark] = stage.ticks(K.toads + toad)[0].records;
      stage.put(K.toadSheet, body.shape, body.x, body.y, K.toadRegs);
      stage.put(K.toadSheet, mark.shape + tattoo, mark.x, mark.y, K.toadRegs);
    }
    if (P.wand != null) stage.put(K.toadSheet, K.wand + P.wand, ...K.wandAt);
    return { spots: new Map(), note: 'The pads and the toads’ tattoos are as read. The remake’s blue is orange here, and its yellow is beige.'
      + zb1996Unread(unread, 'pad', 'pads', 'left out') };
  },

  /* Stone Rise: every stone, its symbol and its links. */
  SLIDES(stage, P) {
    const S = ZB_SHOT_SLIDES, at = zbShotSlidesPieces(stage.arc), sprites = stage.sheet(S.sheet), spots = new Map(), blue = P.cells.some(c => c.look === 'blue');
    const order = stage.ticks(S.cell)[0].records.map(r => r.shape), standing = new Map(P.standing.map(s => [s.cell, s.zoombini]));
    P.cells.forEach((cell, c) => {
      const { x: X, y: Y } = zbSlidesCellXY(c), look = cell.look || 'none', shapes = [];
      if (look === 'none') shapes.push([S.none, at[S.none].sprite]);
      else {
        shapes.push([S.gray, at[S.gray].sprite]);
        const lit = look !== 'gray';
        if (lit) shapes.push([blue ? S.blue : S.red, at[blue ? S.blue : S.red].sprite]);
        if (cell.outline && !standing.has(c)) shapes.push([S.outline, at[S.outline].sprite]);
        if (cell.icon >= 0 && cell.icon != null) shapes.push([S.icons[cell.icon], at[S.icons[cell.icon]].sprite]);
        cell.arcs.forEach((on, k) => {
          const n = zbShotSlidesNeighbor(c, k);
          if (!on || n < 0) return;
          shapes.push([S.arcs[k], sprites[S.arcs[k] - 1]]);
        });
      }
      for (const [shape, sprite] of shapes.sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))) stage.back.push({ sprite, x: X + at[shape].x, y: Y + at[shape].y });
      if (standing.has(c)) spots.set(standing.get(c), [X + S.stand[0], Y + S.stand[1]]);
    });
    for (let id = 7004; id <= 7011; id++) stage.script(id, S.sheet, 0, null, id < 7011 ? stage.back : stage.front);
    return { spots, note: 'The stones and the Zoombinis on them are as read.' + (P.past ? ' In some rows of the remake there is a tenth stone. It is left out here.' : '') };
  },

  /* Fleens! The Fleens on the branches and under the tree, and the Zoombinis
     on the tree's branch. */
  FLEENS(stage, P) {
    const K = ZB_SHOT_FLEENS, sheet = zbSnoidSheet(stage.arc, 'fleen'), spots = new Map(), stand = zb1996Tick(stage.arc, K.standing, 0);
    const put = (list, places) => list.forEach((f, i) => { if (f && places[i]) stage.snoids.push({ z: { traits: Object.fromEntries(ZB_TRAIT_KINDS.map(t => [t, f.traits[t] || 1])) }, x: places[i][0], y: places[i][1], sheet, tick: { ...stand, facing: f.facing || 0 } }); });
    put(P.hive, zbShotFleensPoints(stage.arc.get('REGS', K.hive)));
    put(P.others, zbShotFleensPoints(stage.arc.get('REGS', K.others)));
    const row = ({ x, y, step }) => Array.from({ length: K.places }, (_, i) => [x + i * step, y]);
    put(P.ground, row(K.ground));
    P.tree.forEach((z, i) => { if (z && i < K.places) spots.set(z, [...row(K.tree)[i], null, zb1996Tick(stage.arc, K.sitting[(z.traits.feet || 1) - 1], -1)]); });
    stage.script(1000, 1000);
    for (let id = 1201; id <= 1206; id++) stage.script(id, 1200, 0, null, stage.front);
    return { spots, note: 'The Fleens on the branches and the pairs at the tree are as read.' + ([...P.hive, ...P.others, ...P.ground].some(f => f && f.traits.nose === 1) ? ' A Fleen’s blue nose is gray in the 1996 game.' : '') };
  },

  /* Hotel Dimensia, from near and from far. */
  HOTEL(stage, P) {
    const { arc } = stage, S = P.state, H = zbShotHotelParts(arc), spots = new Map(), level = S.level || 1;
    const boards = first => (S.boarded || []).forEach((slot, i) => { const { shape } = H.ticks(first + i % 4)[0].records[0]; stage.back.push({ sprite: H.sheet(11000)[shape - 1], x: H.regs(first)[slot + 1] - H.regs(11002)[shape], y: H.regs(first + 1 - first % 2)[slot + 1] - H.regs(11003)[shape] }); });
    if (S.view === 'far') {
      stage.picture = 5000;
      stage.script(S.level === 4 ? 11502 : S.level === 1 ? 11500 : 11501, 11500);
      boards(11000);
      return { spots, note: 'The hotel is here as from far off.' + (S.level ? '' : ' The screenshot does not show the level, so these are the rooms of levels 2 and 3.') };
    }
    stage.picture = level === 4 ? 5002 : 5001;
    stage.pixels = zbShotHotelBoard(arc, level);
    const mask = H.ticks(level === 1 ? 11504 : level === 4 ? 11505 : 11503)[0].records.map(r => ({ sprite: H.sheet(11500)[r.shape - 1], x: r.x, y: r.y }));
    for (const r of P.rooms) stage.back.push(...zbShotHotelPieces(arc, level, r.slot, 'door', level === 4 ? 4 : 3));
    stage.back.push(...mask, ...zbShotHotelSlots(level).flatMap(s => zbShotHotelPieces(arc, level, s, 'platform', 0)));
    boards(11004);
    for (const r of P.rooms) [...(r.front ? [r.front] : []), ...(r.behind || [])].forEach((z, i) => spots.set(z, [...zbShotHotelStand(level, r.slot, i + 1), zbShotHotelDoorway(arc, level, r.slot)]));
    // The clock's step and the darkness go by the chances left.
    const first = ZB_HOTEL_FIRST_STEP[level - 1], all = ZB_HOTEL_LAST_STEP - first, left = S.chancesLeft == null ? null : Math.min(all, S.chancesLeft), away = left == null ? 0 : all - left;
    if (level < 4) { const t = H.ticks(6000 + first + away).filter(q => q.records.length).pop(); for (const r of t.records) stage.back.push({ sprite: H.sheet(6000)[r.shape - 1], x: r.x, y: r.y }); }
    const percent = ZB_SHOT_HOTEL_SHADE[level - 1];
    stage.shade = pal => { for (let n = 0; n < away; n++) pal = pal.map((c, i) => (i >= 10 && i <= 245 ? c.map(v => Math.floor(v * percent / 100)) : c)); return pal; };
    return { spots, waiting: { at: ZB_SHOT_HOTEL_NEAR }, note: `The rooms open and the Zoombinis in them are as read, at level ${level}.`
      + (left == null ? ' The chances left are unread, so the light here is the light at the start.' : ` ${left === 1 ? 'One chance is' : `${left || 'No'} chances are`} left, and the light goes by that.`) };
  },

  /* Mudball Wall: the dots, the mudballs that landed and the machine. */
  NET(stage, P) {
    const K = ZB_SHOT_NET, high = P.levels ? P.levels[0] >= 3 : !!P.high, spots = new Map(), hit = new Set(P.shots.map(s => s.cell));
    stage.picture = high ? 5001 : 5000;
    for (const m of P.marks) {
      const [r] = stage.ticks(K.marks + (high ? 25 : 0) + m.cell)[0].records;
      stage.put(K.markSheet, r.shape, r.x, r.y, K.markRegs);
      if (m.dots && !hit.has(m.cell)) stage.put(K.markSheet, (high ? 153 : 150) + m.dots, r.x, r.y, K.markRegs);
    }
    stage.script(8005, 8000);
    const at = high ? K.high : K.low, [sx, sy] = K.symbolAt[high ? 1 : 0];
    for (const s of P.shots) {
      const x = at[2 * s.cell], y = at[2 * s.cell + 1];
      stage.put(K.ballSheet, K.splash[high ? 1 : 0] + 22 * K.colorSlot[s.color], x, y, K.ballRegs);
      if (s.shape != null) stage.put(K.ballSheet, s.inner == null ? 1 + K.shapeSlot[s.shape] : 6 + K.shapeSlot[s.shape] + 12 * K.colorSlot[s.inner], x + sx, y + sy, K.ballRegs);
    }
    const { chosen, tank, loaded } = P.machine;
    K.buttons.forEach((first, k) => { if (k || high) stage.script(first + (chosen[k] ?? 0), K.buttonSheet, chosen[k] == null ? 0 : 1); });
    if (tank != null) stage.script(K.tank - Math.min(15, tank), K.ballSheet, -1, K.ballRegs);
    if (loaded != null) stage.put(K.ballSheet, K.loaded[0] + 22 * K.colorSlot[loaded], K.loaded[1], K.loaded[2], K.ballRegs);
    if (loaded != null && loaded === chosen[2] && chosen[1] != null) stage.put(K.ballSheet, chosen[0] == null || !high ? 1 + K.shapeSlot[chosen[1]] : 6 + K.shapeSlot[chosen[1]] + 12 * K.colorSlot[chosen[0]], K.loaded[1] + 8, K.loaded[2] + 3, K.ballRegs);
    stage.script(7018, K.ballSheet, 0, K.ballRegs);
    if (loaded != null) stage.script(10017, K.buttonSheet, -1);
    P.over.forEach((z, i) => { if (2 * i < K.over.length) spots.set(z, [K.over[2 * i], K.over[2 * i + 1]]); });
    // Three Zoombinis on the plank in a screenshot of the 1996 game stood at these places.
    P.plank.forEach((z, i) => { const p = [[403, 308], [360, 316], [326, 320]][i]; if (p) spots.set(z, p); });
    const purple = P.shots.some(s => s.color === 4 || s.inner === 4);
    return { spots, note: 'The dots, the mudballs on the wall and the machine are as read.' + (purple ? ' The remake’s pink mud is purple in the 1996 game.' : '') };
  },

  /* The Lion's Lair: the path, the symbols on the wall, the pegs and the
     gate. */
  CAVES(stage, P) {
    const S = P.state, spots = new Map(), up = stage.regs(201), row = [[S.wallTraits[0], S.wallTop, 1], [S.wallTraits[1], S.wallBelow, 6]];
    for (let seat = ZB_CAVES_HIDDEN; seat < 20; seat++) stage.script(9000 + seat, 9000);
    stage.script(9024 + ZB_CAVES_HIDDEN, 9025);
    stage.script(6002, ZB_SHOT_CAVES_SHEET);
    let unread = 0;
    for (const [trait, values, from] of row) values.forEach((v, i) => {
      if (v == null) unread++;
      if (!v || !trait) return;
      const shape = 5 * ZB_TRAIT_KINDS.indexOf(trait) + v, f = stage.sheet(10000)[shape - 1];
      stage.put(10000, shape, ZB_SHOT_CAVES_CLUE_X[from + i] - (f.width >> 1), ZB_SHOT_CAVES_CLUE_Y[from + i] - up[from + i]);
    });
    // SCRB 6004 starts with seven pegs and each script after it with one fewer. 6010 ends with the gate down.
    const pegs = S.gate === 'down' ? 0 : Math.min(7, S.pegs ?? S.allowed ?? 7);
    stage.script(pegs ? 6011 - pegs : 6010, ZB_SHOT_CAVES_SHEET, pegs ? 0 : -1);
    P.stones.forEach((z, i) => { if (z) spots.set(z, ZB_CAVES_SEAT_PLACES[i + ZB_CAVES_HIDDEN]); });
    return { spots, note: 'The Zoombinis on the path and the symbols on the wall are as read.' + zb1996Unread(unread, 'symbol', 'symbols', 'left out')
      + (S.pegs == null ? ' The pegs are unread. All of them are here.' : '') };
  },

  /* Mirror Machine: the reflections, the filters and the crystal in the
     middle, and the Zoombinis in the cart. */
  SMOKE(stage, P) {
    const K = ZB_SHOT_SMOKE, high = (P.level || P.levels[0]) >= 3, spots = new Map();
    const crystal = (c, { x, y }, base, frame) => {
      if (!c) return;
      const [hair, eyes, nose, feet] = c.traits || c;
      if (frame) stage.put(K.sheet, frame, x, y, K.regs);
      if (hair && eyes && nose && feet) stage.put(K.sheet, base, x, y, K.regs);
      for (const [v, k] of [[feet, 15], [eyes, 5], [nose, 10], [hair, 0]]) if (v) stage.put(K.sheet, base + k + v, x, y, K.regs);
    };
    stage.script((P.level || P.levels[0]) === 4 ? 11011 : 11013, 11000);
    (P.reflections || []).forEach((r, i) => crystal(r, ZB_SMOKE_REFLECTIONS[i], ZB_SHOT_SMOKE_OUT, K.wallFrame));
    (P.filters.home || []).forEach((f, i) => crystal(f, ZB_SMOKE_FILTER_HOMES[i], ZB_SHOT_SMOKE_OUT, K.homeFrame));
    const side = (list, layouts, base, frame) => list.forEach((f, i) => crystal(f, { x: layouts[list.length][i], y: 255 }, base, frame));
    side(P.filters.cart, ZB_SHOT_SMOKE_CART_LAYOUTS, ZB_SHOT_SMOKE_RIGHT, K.cartFrame);
    side(P.filters.mirror, ZB_SHOT_SMOKE_MIRROR_LAYOUTS, ZB_SHOT_SMOKE_LEFT, K.mirrorFrame);
    crystal(P.image, ZB_SHOT_SMOKE_IMAGE, ZB_SHOT_SMOKE_LEFT, K.imageFrame);
    // The glass of these two is in the platform's script.
    crystal(P.mirror, ZB_SHOT_SMOKE_MIRROR, ZB_SHOT_SMOKE_RIGHT, 0);
    crystal(P.second, ZB_SHOT_SMOKE_SECOND, ZB_SHOT_SMOKE_LEFT, 0);
    // The first tick of the ride is the crystal with the cart beside it.
    stage.script(high ? 11028 : 11024, 11000);
    if (high) stage.script(11034, 11000, -1);
    stage.script(11002, 11000, high ? 0 : -1);
    P.center.forEach((c, i) => crystal(c, ZB_SHOT_SMOKE_CENTER[i], i ? ZB_SHOT_SMOKE_LEFT : ZB_SHOT_SMOKE_RIGHT, 0));
    // The riders stood at these places in screenshots of the 1996 game, one alone at the first two levels.
    P.cart.forEach((z, i) => { const p = (high ? [[58, 260], [19, 257]] : [[43, 258]])[i]; if (p) spots.set(z, p); });
    return { spots, note: 'The crystals and the Zoombinis on them are as read' + (P.level ? `, at level ${P.level}.` : '.') };
  },

  /* Bubblewonder Abyss: every square of the grid, and the Zoombinis over it. */
  MAZE2(stage, P) {
    const at = stage.regs(16000), spots = new Map(), base = color => +Object.keys(ZB_MAZE2_COLORS).find(k => ZB_MAZE2_COLORS[k] === color) || 31;
    const put = (shape, x, y) => stage.put(5100, shape, x, y, 18000);
    // The lines of the grid, the bubble machine, and the button at each place for a launch.
    stage.script(12000, 12000);
    stage.script(9005, 9000);
    const seats = P.seats || [];
    for (const s of seats) stage.script(7000 + s, 7000);
    for (const c of P.cells) {
      const x = at[2 * (c.row * 13 + c.col)], y = at[2 * (c.row * 13 + c.col) + 1], b = base(c.color);
      if (c.type === 1) put(2, x, y);
      else if (c.type >= 2 && c.type <= 4) {
        put(b, x, y);
        c.ways.forEach((on, d) => { if (on) put(b + d + 1, x, y); });
        if (c.dir != null) put(b + c.dir + 5, x, y);
        if (c.type === 2 && c.value) put(5 * ZB_TRAIT_KINDS.indexOf(c.kind) + c.value + 10, x, y);
      } else if (c.type >= 5) put(b + (c.type === 5 ? 9 : c.type === 6 ? 19 : 20), x, y);
    }
    // The machines at the top left and the right are there where a place beside them is in use.
    if (seats.some(s => s >= 6 && s <= 8)) stage.script(9006, 9000);
    if (seats.some(s => s >= 9)) stage.script(9007, 9000);
    // The rocks in front of the places for a launch.
    for (const [s, id] of [[6, 8006], [7, 8007], [3, 8002], [4, 8003], [12, 8009]]) if (seats.includes(s)) stage.script(id, 8000);
    // One in a bubble is 6 right of its square's place and 38 above (zbShotMaze2).
    for (const z of P.zoombinis || P.waiting || []) if (z.square) { const k = 2 * (z.square[0] * 13 + z.square[1]); spots.set(z, [at[k] + 6, at[k + 1] - 38]); }
    return { spots, note: 'The squares of the grid are as read.' + (spots.size ? ' Each Zoombini in a bubble is over its square, without the bubble.' : '') };
  },
};
