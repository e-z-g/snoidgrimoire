/* The puzzles' characters other than the snoids, drawn whole by feature
   scripts (SCRB) on a sheet each, and what each script shows. The labels
   follow ScummVM's names for the scripts (kResScrbNNNN_Name in its
   zoombini_pages headers), which name when a script plays. The lion's are
   read from the pictures, since ScummVM's names for those scripts are
   doors and glyph panels. Each range is inclusive. */
const ZB_CHARACTERS = [
  {
    key: 'cajun', name: 'Captain Cajun', archive: 'FERRY', sheet: 1800,
    about: 'The frog who poles the raft at the ferry.',
    scripts: [
      [1800, 1800, 'on the raft'], [1801, 1802, 'on the raft, another way'], [1803, 1803, 'on the raft, the first visit'],
      [1804, 1814, 'a bad reaction'], [1815, 1815, 'a harsh bad reaction'], [1816, 1816, 'the first good reaction'],
      [1817, 1818, 'a good reaction'], [1819, 1819, 'unnamed'], [1820, 1822, 'a reaction to a move'],
      [1823, 1827, 'a fidget'], [1828, 1832, 'a fidget in flight'],
    ],
  },
  ...[['arno', 'Arno', 8000, [
    [8032, 8032, 'the order’s first words'], [8000, 8005, 'an order'], [8006, 8007, 'one topping right'],
    [8008, 8013, 'several toppings right'], [8014, 8016, 'a meal turned down'], [8024, 8029, 'a meal turned down'],
    [8017, 8019, 'a reaction'], [8030, 8031, 'a reaction'], [8034, 8035, 'waiting'], [8020, 8020, 'the delivery’s result'],
    [8021, 8021, 'a delivery accepted, eating'], [8022, 8023, 'the delivery weighed'], [8033, 8033, 'an overlay on the order'],
  ]], ['willa', 'Willa', 9000, [
    [9034, 9034, 'the order’s first words'], [9000, 9004, 'an order'], [9021, 9025, 'one topping right'],
    [9005, 9009, 'several toppings right'], [9017, 9018, 'a meal turned down'], [9030, 9031, 'a meal turned down'],
    [9010, 9016, 'a reaction'], [9032, 9033, 'a reaction'], [9019, 9020, 'waiting'], [9026, 9026, 'the delivery’s result'],
    [9027, 9027, 'a delivery accepted, eating'], [9028, 9029, 'the delivery weighed'],
  ]], ['shyler', 'Shyler', 10000, [
    [10038, 10038, 'the order’s first words'], [10000, 10000, 'an order'], [10014, 10019, 'one topping right'],
    [10009, 10013, 'several toppings right'], [10001, 10005, 'a meal turned down'], [10023, 10029, 'a meal turned down'],
    [10035, 10035, 'a meal turned down'], [10020, 10022, 'a reaction'], [10036, 10037, 'a reaction'], [10006, 10008, 'waiting'],
    [10030, 10030, 'the delivery’s result'], [10031, 10031, 'a delivery accepted, eating'], [10032, 10034, 'the delivery weighed'],
  ]]].map(([key, name, sheet, scripts]) => ({
    key, name, archive: 'PIZZA', sheet, about: 'One of the three trolls at Pizza Pass.', scripts,
  })),
  {
    key: 'lion', name: 'The lion', archive: 'CAVES', sheet: 6000,
    about: 'The lion of the Lion’s Lair, with its gate, its chain and the stone path.',
    scripts: [
      [6000, 6000, 'a blink'], [6001, 6001, 'a blink, then the head turning'],
      [6002, 6002, 'the head turned to the band, a paw lifted and set down'], [6003, 6003, 'the head and a paw moving'],
      [6004, 6009, 'the gate’s chain, one peg fewer a script'], [6010, 6010, 'the gate coming down'],
      [6011, 6011, 'the stone path'], [6012, 6012, 'one more piece of the sheet'],
    ],
  },
  {
    key: 'inhabitants', name: 'Zoombiniville’s inhabitants', archive: 'TOWN', sheet: 4000,
    about: 'Eight little bands walking on the hillside of the town.',
    scripts: [[4000, 4007, 'a band walking']],
  },
];

/* The character a feature script draws and what it shows, or null. */
function zbCharacterScript(archive, id) {
  for (const C of ZB_CHARACTERS) {
    if (C.archive !== archive) continue;
    for (const [from, to, label] of C.scripts) if (id >= from && id <= to) return { character: C, label };
  }
  return null;
}

/* A character's script ids in order, each with its label. */
function zbCharacterIds(C) {
  const out = [];
  for (const [from, to, label] of C.scripts) for (let id = from; id <= to; id++) out.push({ id, label });
  return out.sort((a, b) => a.id - b.id);
}
