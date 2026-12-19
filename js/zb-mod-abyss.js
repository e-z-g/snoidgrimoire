/* zb-mod-abyss.js -- Bubblewonder Abyss with three layouts changed so that
   the band can cross, as three REGS of MAZE2, with no change to the program.
   It is a port of the workbench's tools/mod_abyss_layouts.py. The check
   `abyss` compares its archive with that script's, byte for byte.
   =========================================================================
   The program deals the feature arrows' features from the band by fixed
   rules and never checks that the band can cross. On three of its nine
   layouts some bands cannot (zb-puzzle-maze2.js, and the guide's "Bands no
   deal lets through"): REGS 16603 (level 2's second), 16605 (level 3's
   second) and 16609 (level 4's, for a band under five). The changes were
   found by search with the site's solver (the workbench's
   tools/variants/abyss-gen):

     16603  feature arrow G, at 4 across and 9 down, points up, not right.
     16605  feature arrows E and F change places in the records, so each
            shows the feature the deal gave the other. Feature arrow D, at
            5 across and 2 down, points left, not down. Three white arrows
            are added, at 5 across and 4 down pointing down, at 1 across
            and 4 down pointing down, and at 2 across and 1 down pointing
            right.
     16609  feature arrows E and F change places in the records. Two white
            arrows are added, at 1 across and 4 down pointing down, and at
            2 across and 1 down pointing right.

   No piece of the shipped layouts is removed. A record is ten words: the
   type, the square's two places, the color group, the four ways it may
   point, the way it points, and whether it turns once passed (as in
   zbMaze2ParseLayout). Type 2 is a feature arrow and 3 a white arrow, and
   the ways are up, right, down and left. Each record to change is checked
   against the stock layout first, and a layout with other words there is
   left unchanged.

   Needs zb-mohawk.js (parseRegs) and zb-write.js (zbRegsBytes). */

/* By layout: `stock`, the records to find, by index; `mod`, what is at
   those indexes after the change; `add`, the white arrows put last. */
const ZB_ABYSS_MOD = {
  16603: {
    stock: { 6: [2, 4, 9, 1, 0, 1, 0, 0, 1, 0] },
    mod: { 6: [2, 4, 9, 1, 1, 0, 0, 0, 0, 0] },
    add: [],
  },
  16605: {
    stock: { 3: [2, 5, 2, 1, 0, 0, 1, 0, 2, 0], 4: [2, 8, 10, 1, 1, 0, 0, 0, 0, 0], 5: [2, 7, 10, 1, 1, 0, 0, 0, 0, 0] },
    mod: { 3: [2, 5, 2, 1, 0, 0, 0, 1, 3, 0], 4: [2, 7, 10, 1, 1, 0, 0, 0, 0, 0], 5: [2, 8, 10, 1, 1, 0, 0, 0, 0, 0] },
    add: [[3, 5, 4, 1, 0, 0, 1, 0, 2, 0], [3, 1, 4, 1, 0, 0, 1, 0, 2, 0], [3, 2, 1, 1, 0, 1, 0, 0, 1, 0]],
  },
  16609: {
    stock: { 4: [2, 8, 10, 1, 1, 0, 0, 0, 0, 0], 5: [2, 7, 10, 1, 1, 0, 0, 0, 0, 0] },
    mod: { 4: [2, 7, 10, 1, 1, 0, 0, 0, 0, 0], 5: [2, 8, 10, 1, 1, 0, 0, 0, 0, 0] },
    add: [[3, 1, 4, 1, 0, 0, 1, 0, 2, 0], [3, 2, 1, 1, 0, 1, 0, 0, 1, 0]],
  },
};
const ZB_ABYSS_MOD_IDS = Object.keys(ZB_ABYSS_MOD).map(Number);

function zbAbyssRecords(words) {
  const w = Array.from(words), n = w[0];
  if (w.length !== 10 + 10 * n) throw new Error('Bubblewonder Abyss: a layout whose record count is not its length');
  const recs = [];
  for (let i = 0; i < n; i++) recs.push(w.slice(10 + 10 * i, 20 + 10 * i));
  return { header: w.slice(0, 10), recs };
}
const zbAbyssSame = (a, b) => !!a && a.length === b.length && a.every((v, i) => v === b[i]);

/* A layout's words read as 'stock', 'changed' (as the mod leaves it) or
   'other'. */
function zbAbyssModState(id, words) {
  const m = ZB_ABYSS_MOD[id], { recs } = zbAbyssRecords(words);
  if (Object.entries(m.stock).every(([i, r]) => zbAbyssSame(recs[i], r))
    && !m.add.some(a => recs.some(r => r[1] === a[1] && r[2] === a[2]))) return 'stock';
  const tail = recs.slice(recs.length - m.add.length);
  if (Object.entries(m.mod).every(([i, r]) => zbAbyssSame(recs[i], r)) && m.add.every((a, k) => zbAbyssSame(tail[k], a))) return 'changed';
  return 'other';
}

/* A stock layout's words changed, as tools/mod_abyss_layouts.py changes
   them. Throws an Error where a record differs from the stock one, or a
   square for a white arrow already has a piece. */
function zbAbyssModLayout(id, words) {
  const m = ZB_ABYSS_MOD[id], { header, recs } = zbAbyssRecords(words);
  for (const [i, r] of Object.entries(m.stock)) {
    if (!zbAbyssSame(recs[i], r)) throw new Error(`Bubblewonder Abyss: REGS ${id}'s record ${+i + 1} is ${recs[i] ? recs[i].join(' ') : 'missing'}, not the stock ${r.join(' ')}, so the layout is left as it is`);
  }
  for (const [i, r] of Object.entries(m.mod)) recs[i] = r.slice();
  for (const a of m.add) {
    if (recs.some(r => r[1] === a[1] && r[2] === a[2])) throw new Error(`Bubblewonder Abyss: REGS ${id} has a piece at ${a[1]} across and ${a[2]} down, so the layout is left as it is`);
    recs.push(a.slice());
  }
  return [recs.length, ...header.slice(1), ...recs.flat()];
}

/* The mod for an opened MAZE2 (openMohawk): each layout's state, and the
   changes, { tag, id, bytes }, for the layouts that are stock. */
function zbAbyssMod(arc) {
  const states = {}, changes = [];
  for (const id of ZB_ABYSS_MOD_IDS) {
    if (!arc.has('REGS', id)) { states[id] = 'missing'; continue; }
    const words = parseRegs(arc.get('REGS', id));
    states[id] = zbAbyssModState(id, words);
    if (states[id] === 'stock') changes.push({ tag: 'REGS', id, bytes: zbRegsBytes(zbAbyssModLayout(id, words)) });
  }
  return { states, changes };
}
