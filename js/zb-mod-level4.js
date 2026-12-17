/* zb-mod-level4.js -- three harder rules for level 4, as patches to
   ZOOMBINI.EXE, the 16-bit program of the 1996 game (the one the in-browser
   player and DOSBox run). They are the workbench's patch scripts, played in
   the game on 29 November 2026 (VARIANTS.md):
     cliffs  tools/mod_cliffs_one.py. The Allergic Cliffs sneeze at a
             Zoombini with exactly one of the rule's three values, not any.
     caves   tools/mod_caves_one.py. Each pair of the Stone Cold Caves'
             guardians passes a Zoombini with exactly one of three values
             of three traits.
     pizza   tools/mod_pizza_share.py. At Pizza Pass two trolls or all
             three may wish for the same topping.
   Levels 1 to 3 stay the same. Below them is one more patch to the same
   program, for practice mode from a seed (tools/mod_practice_seed.py), so
   that a deal found on the page can be played in the game.
   =========================================================================
   Needs mac-bytes.js (crc32).

   Each patch is runs of bytes, each its file offset, the length and CRC-32
   of the stock bytes there, and the new bytes, as the workbench's
   tools/variants/level4-play/site_table.py prints them from the scripts'
   output. The stock bytes are checked by CRC-32, so the site does not copy
   the program's code, apart from the few unchanged bytes (up to seven)
   inside a run between two changes. A run already patched is left as it
   is. A run with
   other bytes, as in another release of the program, is an error, and the patch is not put in. */

const ZB_LEVEL4_PATCHES = {
  cliffs: [
    [0xebdd, 14, 0x125c658b, '8b56c26633c266250f0f0f0feb1a'],
    [0xec05, 41, 0x138b3469, '33c9ba040084c075014166c1e8084a75f4833ea06c037508490f859500e975000bc90f848c00e96c00'],
    [0xec3e, 24, 0x82c2b903, '833ea06c037508490f85d904e9cd040bc90f84d004e9c404'],
    [0xf105, 3, 0x2cd52dcc, '419090'],
    [0xf116, 4, 0x5ab4f184, 'e925fb90'],
  ],
  caves: [
    [0x70a80, 3, 0x2cd52dcc, '419090'],
    [0x70abe, 5, 0x86ad7fc2, 'ff46fc9090'],
    [0x70ada, 40, 0x7f42dad0, '49f7d91bc94126837f0200750383f1018b46fc48f7d81bc04026837f0f00750383f0018946fc9090'],
    [0x71c9d, 482, 0x246df154, '33c9ba0300e8b8008bf866c746ea00000000c746f00000397ef0741ab90100ba0500e89b008b4ef0c1e103660fb7c066d3e0660946eaff46f0837ef0047cd88bdec1e3028d8692fd03d8668b46ea663689074681fe96007ca7ff76fcff76fa168d8692fd50168d46f25068e457689600900ee87601c7062e9a0200e94c00909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090515290909affff0000c333f633c9ba0100e8ecff8bde6bdb0d8987309ac687329a038dbf339a8bdec1e3028d46f203d866368b07b1048ad080e20f7406880d8855054766c1e808fec975eb4683fe027cbbe9ce009090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090909090'],
    [0x720a2, 55, 0x2d918b27, '8b56dee808000f848700e92a0190c1e202c45e0e03da66268b07663346c266250f0f0f0f33c9ba040084c075014166c1e8084a75f449c3'],
    [0x72133, 13, 0xc610ef4a, '8b56dae877ff0f848500e98d00'],
    [0x721d9, 13, 0xc610ef4a, '8b56dae8d1fe0f848500e98d00'],
  ],
  pizza: [
    [0x480e0, 322, 0x2f2b000a, 'e97b0133c9d1e883d1000bc075f78bc1c39affff000033ffe8e2000bc07503e87c004783ff037cf0837efc0074e8837efa0074e2837ef80074dc833e6689027506e82800e963028b46fc3b46fa0f842d013b46f80f8426018b46fa3b46f80f841c01e96b01509affff0000c333db33c0d16efc83d0008987ce8933c0d16efa83d0008987de8933c0d16ef883d0008987ee89434383fb107cd5c3ffff000033f60bff750146bb020083ff0275014b578bfee84900e84cff508bfbe84000e843ff5a3bd07e028bfee83300e813008bf0e895005fe98601ffff00008bd6f7d223c20bc07502f9c38bd052a16c8948e875ff5a8bc8bb0100d3e385d374ecc357d1e7f7df8b43fc5fc3509affff00008b8bdf33ff0bdb75014753e8e2ffe8bcff5b0f825b008946f4e84401bf020083fb0275014fe8c8ffe8a2ff0f8242008946f0e9e000'],
    [0x4822b, 300, 0x8cb2d037, 'ba0100d3e28bc8b80100d3e00bc23b46fc74083b46fa74033b46f8c357d1e7f7df8bceb80100d3e0f7d02143fc5fc3ffff000033c08946fc8946fa8946f833f68bde03db83bfbe89007430b80200e8c9fe8bf8e8bb00833e668903751e897ef633ff3b7ef6740eb8e803e8adfe3d4d017303e89c004783ff037ce7463b366c897cbee946fe8b46fce82dfe8bf08b46fae825fe8bd88b46f8e81dfe33ff3bde7e08473bc37e0a47eb073bc67e03bf0200e8fffee8dffe0f8279ff8946f68bc8be0100d3e6e8ebfee8c5fe0f8265ff8946f2e84e00e9ecfe8b46f68b4ef4e820ff0f844fff8b46f28b4ef4e813ff0f8442ff8b46f28b4ef0e806ff0f8435ff8b46f68b4ef0e8f9fe0f8428ffe813fee93d0057d1e7f7df8bceb80100d3e00943fc5fc38bc8b80100d3e00bf0c3'],
  ],
};

/* Practice mode from a seed, the workbench's tools/mod_practice_seed.py
   (PROGRAM.md, "The builds"). In segment 48's seeding (file 0x8a600) a
   jump is over the call to the clock, and the state is set to a seed kept
   in that code. In the map's closing (segment 15 0x49e, file 0x2fc9e) the
   "seed pending" word is set. So each practice puzzle opened deals its band
   and then the puzzle from the seed (zbPracticeDeal). The run at 0x8a617 is
   mov eax, SEED; nop, so its four middle bytes are the seed, little-endian,
   at 0x8a619. */
const ZB_PRACTICE_SEED_PATCH = [
  [0x8a60d, 2, 0xce4858b5, 'eb08'],
  [0x8a617, 7, 0x76ebf93d, '66b8SEED90'],
  [0x2fc9e, 30, 0xf7a80230, 'a11c840bc07502b010c41e34212689872ea9c706ae520100909090909090'],
];
const ZB_PRACTICE_SEED_AT = 0x8a619;

function zbPracticeSeedHex(seed) {
  return zbLevel4Hex([seed & 0xff, seed >>> 8 & 0xff, seed >>> 16 & 0xff, seed >>> 24]);
}

/* The practice seed patch's state in a program: { state: 'stock',
   'patched' or 'other', seed }, with the seed where it is patched. */
function zbPracticeSeedState(exe) {
  let stock = 0, patched = 0;
  for (const [at, n, crc, hex] of ZB_PRACTICE_SEED_PATCH) {
    const here = exe.subarray(at, at + n), h = zbLevel4Hex(here);
    if (here.length !== n) continue;
    if (crc32(here) === crc) stock++;
    else if (hex.includes('SEED') ? h.slice(0, 4) === '66b8' && h.slice(12) === '90' : h === hex) patched++;
  }
  const n = ZB_PRACTICE_SEED_PATCH.length;
  if (stock === n) return { state: 'stock', seed: null };
  if (patched !== n) return { state: 'other', seed: null };
  const s = ZB_PRACTICE_SEED_AT;
  return { state: 'patched', seed: (exe[s] | exe[s + 1] << 8 | exe[s + 2] << 16 | exe[s + 3] << 24) >>> 0 };
}

/* A copy of the program whose practice mode deals from seed (1 to
   4294967295). In a program patched already, only the seed is new. */
function zbPracticeSeedPatch(exe, seed) {
  if (!(seed >= 1 && seed < 2 ** 32 && Number.isInteger(seed))) throw new Error('The seed is a whole number from 1 to 4294967295.');
  if (zbPracticeSeedState(exe).state === 'other') throw new Error('This ZOOMBINI.EXE differs where the practice seed goes. The patch is for the 1996 US release’s 16-bit ZOOMBINI.EXE, 951,824 bytes.');
  const out = new Uint8Array(exe);
  for (const [at, , , pattern] of ZB_PRACTICE_SEED_PATCH) {
    const hex = pattern.replace('SEED', zbPracticeSeedHex(seed));
    for (let i = 0; i < hex.length; i += 2) out[at + i / 2] = parseInt(hex.slice(i, i + 2), 16);
  }
  return out;
}

/* Each patch's name on the page. */
const ZB_LEVEL4_NAMES = {
  cliffs: 'Allergic Cliffs: exactly one of the three values',
  caves: 'Stone Cold Caves: exactly one of three values',
  pizza: 'Pizza Pass: toppings shared between trolls',
};

function zbLevel4Hex(bytes) { return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join(''); }

/* Each patch's state in a program: 'stock', 'patched', or 'other' where a
   run has neither the stock bytes nor the patch's. */
function zbLevel4State(exe) {
  const out = {};
  for (const [name, runs] of Object.entries(ZB_LEVEL4_PATCHES)) {
    let stock = 0, patched = 0;
    for (const [at, n, crc, hex] of runs) {
      const here = exe.subarray(at, at + n);
      if (here.length !== n) continue;
      if (crc32(here) === crc) stock++;
      else if (zbLevel4Hex(here) === hex) patched++;
    }
    out[name] = stock === runs.length ? 'stock' : patched === runs.length ? 'patched' : 'other';
  }
  return out;
}

/* A copy of the program with the named patches in it. Where a patch's
   bytes are neither the stock program's nor the patch's, the error gives
   that patch's name. */
function zbLevel4Patch(exe, names) {
  const state = zbLevel4State(exe), out = new Uint8Array(exe);
  for (const name of names) {
    if (!ZB_LEVEL4_PATCHES[name]) throw new Error(`There is no level-4 patch named ${name}`);
    if (state[name] === 'other') throw new Error(`The patch for ${ZB_LEVEL4_NAMES[name]} needs the 1996 US release’s 16-bit ZOOMBINI.EXE, 951,824 bytes, and this one differs.`);
    for (const [at, , , hex] of ZB_LEVEL4_PATCHES[name]) for (let i = 0; i < hex.length; i += 2) out[at + i / 2] = parseInt(hex.slice(i, i + 2), 16);
  }
  return out;
}
