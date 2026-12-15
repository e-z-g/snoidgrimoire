/* The puzzles' characters other than the snoids, drawn whole by feature
   scripts (SCRB) on a sheet each, and the moment of each script. The labels
   follow ScummVM's names for the scripts (kResScrbNNNN_Name in its
   zoombini_pages headers), which are names for those moments. The lion's are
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
    key: 'cliffs', name: 'The Allergic Cliffs', archive: 'BRIDGE', sheet: 1200,
    about: 'The two cliffs, whose faces sneeze a Zoombini back off a bridge it may not cross. The face is drawn only for the sneeze.',
    scripts: [[1208, 1213, 'a face sneezing'], [1223, 1228, 'the other face sneezing']],
  },
  ...[['guard4000', 4000, 'A green Rock Guard', [
    [4000, 4009, 'turning a Zoombini back'], [4021, 4030, 'turning a Zoombini back'], [4010, 4020, 'a hint'], [4031, 4038, 'letting a Zoombini through'],
  ]], ['guard4200', 4200, 'A stone Rock Guard', [
    [4200, 4216, 'turning a Zoombini back'], [4222, 4224, 'turning a Zoombini back'], [4217, 4220, 'waiting'], [4221, 4221, 'the first moment'],
    [4225, 4226, 'letting a Zoombini through'],
  ]], ['guard4400', 4400, 'The other green Rock Guard', [
    [4400, 4404, 'turning a Zoombini back'], [4408, 4416, 'turning a Zoombini back'], [4419, 4423, 'turning a Zoombini back'],
    [4405, 4407, 'a hint'], [4417, 4418, 'a hint'],
  ]], ['guard4600', 4600, 'The other stone Rock Guard', [
    [4600, 4617, 'turning a Zoombini back'],
  ]]].map(([key, sheet, name, scripts]) => ({
    key, name, archive: 'TUNNELS', sheet, about: 'One of the four Rock Guards of the Stone Cold Caves, ScummVM’s name for them. Each has a separate sheet.', scripts,
  })),
  {
    key: 'toads', name: 'The toads', archive: 'LILLY', sheet: 10000,
    about: 'The Titanic Tattooed Toads, on whose backs the band crosses the pond.',
    scripts: [
      [10043, 10055, 'waiting on the bank'], [10001, 10018, 'a hop'], [10057, 10059, 'moved by the player'],
      [10060, 10066, 'swapped with the wand'], [10031, 10042, 'swimming off'],
    ],
  },
  {
    key: 'crab', name: 'The crab', archive: 'LILLY', sheet: 10000,
    about: 'The purple crab on the toads’ pond.',
    scripts: [[10067, 10068, 'the crab'], [10071, 10077, 'the crab turning a way']],
  },
  {
    key: 'fairy', name: 'The wand’s fairy', archive: 'LILLY', sheet: 11000,
    about: 'A pink winged fairy who flies in with the wand of swaps (ScummVM’s ToadIntro).',
    scripts: [[11000, 11000, 'bringing the wand']],
  },
  {
    key: 'ulla', name: 'Ulla', archive: 'HOTEL', sheet: 7500,
    about: 'The guide of Hotel Dimensia, named by ScummVM from the guide’s speech. The pictures in the rooms are on tBMP 7000.',
    scripts: [[7500, 7502, 'guiding the band'], [7503, 7505, 'a reaction'], [7506, 7509, 'a last reaction']],
  },
  {
    key: 'ullaRooms', name: 'Ulla in the rooms', archive: 'HOTEL', sheet: 7000,
    about: 'Ulla, drawn small in the hotel’s rooms.',
    scripts: [[7000, 7006, 'in a room']],
  },
  {
    key: 'shelter', name: 'Shelter Rock’s surprises', archive: 'BASECAMP', sheet: 1100,
    about: 'The creatures and things that move at the first camp when clicked (ScummVM’s easter eggs).',
    scripts: [
      [1105, 1105, 'the pod'], [1106, 1106, 'the stone man'], [1107, 1107, 'the bugs in the hollow'], [1108, 1108, 'the fish'],
      [1109, 1109, 'the bear'], [1110, 1110, 'the stone face'], [1111, 1115, 'a mushroom'],
    ],
  },
  {
    key: 'shade', name: 'Shade Tree’s surprises', archive: 'BCTWO', sheet: 6000,
    about: 'The creatures and things that move at the second camp when clicked (ScummVM’s easter eggs).',
    scripts: [
      [6000, 6001, 'the bonfire'], [6002, 6002, 'the crawling log going'], [6003, 6003, 'the crawling log coming back'],
      [6004, 6004, 'the geyser rock'], [6005, 6005, 'the branch’s hand'], [6006, 6008, 'a step'], [6009, 6009, 'the thunderstorm'],
      [6010, 6010, 'the pipe organ'], [6011, 6011, 'the odd tree’s leaves and acorns'], [6012, 6012, 'the odd tree’s bat'],
      [6013, 6013, 'the odd tree’s woodpecker'],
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
