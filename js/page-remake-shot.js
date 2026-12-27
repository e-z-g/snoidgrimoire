/* page-remake-shot.js -- Scenario's "Screenshot" pane for the 2015 remake:
   a screenshot of the remake, given by the visitor, read back by
   js/zb-shot-remake.js. The reading is the scene and each Zoombini's
   traits, and at Stone Rise the floor (js/zb-shot-remake-floor.js). Beside
   the screenshot is the scene drawn with the Zoombinis as read.
   =========================================================================

   The reader compares the screenshot with every scene as Places has it,
   and fits Zoombinis drawn from the character library. The scenes and
   the Zoombinis' parts are drawn in plain code (zb-raster.js) and not on
   a canvas, so a screenshot reads the same in every browser. The first
   reading draws every scene, which reads their textures (some hundreds of
   MB from an address). The drawings stay in memory, small, for the next
   screenshot. The screenshot stays in the page and goes nowhere else.

   The page's script: DOM here. LOAD ORDER: after page-shot.js, whose pane
   this one stands in for when the remake is the game shown, and
   page-remake.js. */

let REMAKE_SHOT_LAST = null;     // { name, width, height, read } or { name, error }
let REMAKE_SHOT_SCENES = null;   // [{ n, img }], every scene drawn small
let REMAKE_SHOT_PARTS = null;    // { parts, poses }
const REMAKE_SHOT_SMALL = 144;   // the height the scenes are compared at

REMAKE_SCENARIO_PANES.screenshot = function remakeShotPane(view) {
  view.innerHTML = '<h1>Screenshot</h1>'
    + '<p class="sub">Give the page a screenshot of the remake. It shows the scene and each Zoombini’s traits.</p>'
    + '<div class="shotdrop" id="shotDrop"><label class="btn">Choose a screenshot<input type="file" accept="image/*" id="shotFile" hidden></label>'
    + ' <span class="note">or drop one here or paste one.</span></div>'
    + '<p class="note">The screenshot can be from a phone, a tablet, or a computer at any size. A picture cut from one is fine too.'
    + 'The first reading draws every scene. From an address it reads some hundreds of MB of pictures and lasts a minute or more. '
    + 'A Zoombini mostly hidden behind others may go unread or read wrong. So may one in the middle of a move.</p>'
    + '<div id="shotOut"></div>';
  $('shotFile').addEventListener('change', e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) shotTake(f);
  });
  const drop = $('shotDrop');
  for (const ev of ['dragenter', 'dragover']) drop.addEventListener(ev, e => { e.preventDefault(); e.stopPropagation(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', e => {
    e.preventDefault();
    e.stopPropagation();
    drop.classList.remove('over');
    const f = [...e.dataTransfer.files].find(x => x.type.startsWith('image/'));
    if (f) shotTake(f);
  });
  remakeShotShow();
};

/* A canvas's pixels as { rgba, width, height }. */
function remakeShotPixels(c) {
  return { rgba: c.getContext('2d').getImageData(0, 0, c.width, c.height).data, width: c.width, height: c.height };
}

/* Hotel Dimensia's four backgrounds. They are prefabs, put in by its code. */
const REMAKE_HOTEL_LOOKS = [
  { near: false, narrow: false, level: null, prefab: 'zmb_hoteldimensia_bg_intro' }, { near: true, narrow: false, level: 1, prefab: 'zmb_hoteldimensia_easy_bg_level1' },
  { near: true, narrow: false, level: 2, prefab: 'zmb_hoteldimensia_easy_bg_level2' }, { near: true, narrow: true, level: 4, prefab: 'zmb_hoteldimensia_bg_hard' },
];

/* A scene for the reader: with one of REMAKE_HOTEL_LOOKS where `look` is its
   number, and otherwise as in the file. */
async function remakeShotScene(n, look) {
  const scene = await remakeScene('level' + n);
  if (look == null) return scene;
  const hotel = REMAKE_HOTEL_LOOKS[look], context = await zbStageContext(), at = context.asset('hoteldimensia/' + hotel.prefab, 1);
  const tree = await zbRemakeTree(at.file, context.api, context.layers, at.pathId), items = await zbRemakeTreeItems(tree, tree.tops[0]);
  return { ...scene, hotel, items: zbRemakeSorted([...items.map(it => ({ ...it, foreign: true })), ...scene.items]) };
}

/* Every scene drawn REMAKE_SHOT_SMALL high, those that draw anything. */
async function remakeShotScenes(note) {
  if (REMAKE_SHOT_SCENES) return REMAKE_SHOT_SCENES;
  const cat = await remakeCatalog(), out = [];
  await remakeLayouts();
  for (let n = 0; n < cat.scenes.length; n++) {
    const entry = REMAKE_FILES.get('level' + n);
    if (!entry || !entry.sf) continue;
    note(`Drawing scene ${n + 1} of ${cat.scenes.length} to compare…`);
    const hotel = (zbPlaceOfScene(n) || {}).key === 'HOTEL';
    if (hotel) for (const look of REMAKE_HOTEL_LOOKS.keys()) out.push({ n, look, img: await remakeRasterScene(await remakeShotScene(n, look), REMAKE_SHOT_SMALL) });
    if (hotel) continue;
    let img;
    try { img = await remakeRasterScene(await remakeScene(entry.name), REMAKE_SHOT_SMALL); } catch (e) { console.error(e); continue; }
    // A scene that draws nothing at its opening (a menu, a loader) is left out.
    let drawn = 0, all = 0;
    for (let i = 0; i < img.rgba.length; i += 4 * 7, all++) if (img.rgba[i] !== 0x33 || img.rgba[i + 1] !== 0x33 || img.rgba[i + 2] !== 0x44) drawn++;
    if (drawn > all / 3) out.push({ n, img });
  }
  return (REMAKE_SHOT_SCENES = out);
}

/* The Zoombini's parts at each pose the reader tries: the standing pose
   (34front) first, then the front, a blink, the bounce and a walk, from the
   character library's labeled stretches. */
async function remakeShotParts() {
  if (REMAKE_SHOT_PARTS) return REMAKE_SHOT_PARTS;
  const path = 'swf/zoombinis/zmb_characterlibrary.swf', swf = await remakeSwf(path);
  if (!swf || !swf.byClass.zmb_feet_0) throw new Error('the character library ZMB_CharacterLibrary.swf is not among the open files');
  const st = Object.fromEntries(remakeClipStretches(swf.byClass.zmb_feet_0).map(s => [s.name, s]));
  const frames = [];
  const add = f => { if (f != null && !frames.includes(f)) frames.push(f); };
  if (st['34front']) add(st['34front'].from);
  if (st.front) add(st.front.from);
  if (st.idle_blink) add(Math.round((st.idle_blink.from + st.idle_blink.to) / 2));
  if (st.idle_bop) for (let f = st.idle_bop.from; f <= st.idle_bop.to; f += 2) add(f);
  const walk = st.walk_34front_angle1;
  if (walk) for (let i = 0; i < 4; i++) add(walk.from + Math.round(i * (walk.to - walk.from + 1) / 4));
  if (!frames.length) add(0);
  const names = Object.keys(swf.byClass).filter(n => /^zmb_feet_\d(_(head|eyes_\d|nose_\d|hair_\d))?$/.test(n));
  const parts = new Map(), poses = [];
  for (const frame of frames) {
    const pose = 'f' + frame;
    poses.push(pose);
    for (const n of names) {
      const clip = swf.byClass[n];
      const steps = await remakeClipSteps(path, swf, [n], Math.min(frame, clip.frames.length - 1), true), box = remakeStepsBox(steps);
      if (!box) continue;
      const x0 = Math.floor(box.x0) - 1, y0 = Math.floor(box.y0) - 1;
      const pic = zbRasterNew(Math.ceil(box.x1) - x0 + 1, Math.ceil(box.y1) - y0 + 1);
      zbRasterSteps(pic, steps, [1, 0, 0, 1, -x0, -y0]);
      parts.set(pose + '/' + n, { ...zbRasterPixels(pic), ox: -x0, oy: -y0 });
    }
  }
  return (REMAKE_SHOT_PARTS = { parts, poses });
}

/* The parts of zbRemakeFloorRead's input that are the same for every
   screenshot of a scene with a floor (Stone Rise): the matrix from the scene
   to its drawing, the sprites as steps, and what is in front of the stones. */
async function remakeFloorPieces(scene) {
  if (scene.floorPieces) return scene.floorPieces;
  const at = s => ({ kind: 'sprite', ...s, matrix: [1, 0, 0, 1, 0, 0] });
  const steps = async items => (await remakeSceneSteps({ ...scene, items }, 768, true)).steps.flat();
  const { view } = await remakeSceneSteps({ ...scene, items: [] }, 768, true), pics = new Map(), cover = [];
  for (const [k, s] of Object.entries(scene.floor.sprites)) { const [step] = await steps([at(s)]); if (step) pics.set(k, step); }
  for (const c of zbRemakeFloorCover(scene)) cover.push({ z: c.z, steps: await steps([c.item]) });
  return (scene.floorPieces = { view, pics, cover });
}

/* A puzzle's pieces in a screenshot (js/zb-shot-remake-pieces.js), read
   over a scene placed by `fit`. Returns { key, P, sight, back, fit }, `key`
   the puzzle's 1996 archive, `P` its state and `back` the scene as read, at
   the screenshot's size (zbRemakeShotBackdrop), or null where there is no
   reader for the scene. */
async function remakeShotPieces(n, scene, shot, fit) {
  const place = zbPlaceOfScene(n), key = place && place.key;
  if (!key || !ZB_REMAKE_READ[key]) return null;
  const stage = await new ZbRemakeStage(scene, 'level' + n, await zbStageContext()).open();
  const bare = await remakeRasterScene({ ...scene, items: stage.items }), { gain } = zbRemakeShotBackdrop(shot, bare, fit);
  fit = zbRemakeShotMend(shot, bare, fit, gain);
  const { view } = await remakeSceneSteps({ ...scene, items: [] }, 768, true);
  const sight = new ZbRemakeSight(stage, { shot, fit, view, stepsOf: async items => (await remakeSceneSteps({ ...scene, items }, 768, true)).steps });
  const P = await ZB_REMAKE_READ[key](sight);
  // Everything again in its order, since a piece was drawn over the scene as it was read.
  await sight.open();
  return { key, P, sight, back: sight.back, fit };
}

/* The Zoombinis read, in the 1996 numbers, each put in its place in the
   puzzle's state. */
async function remakeShotSeat({ key, P, sight }, zoombinis) {
  const { back } = sight.stage;
  P.zoombinis = zoombinis.map(z => {
    const world = sight.toWorld(z.x, z.y);
    return { traits: Object.fromEntries(ZB_TRAIT_KINDS.map(t => [t, back[t].indexOf(z.traits[t]) + 1])), x: z.x, y: z.y, world, flip: z.flip };
  });
  const all = P.zoombinis;
  await ZB_REMAKE_SEAT[key](sight, P, all);
  // What a puzzle finds to be no Zoombini is out of the reading too.
  if (P.zoombinis.length < all.length) zoombinis.splice(0, all.length, ...zoombinis.filter((z, i) => P.zoombinis.includes(all[i])));
  return P;
}

async function remakeShotTake(file) {
  if (SHOT_BUSY) return;
  SHOT_BUSY = true;
  const note = text => { const out = $('shotOut'); if (out) out.innerHTML = `<p class="note">${esc(text)}</p>`; };
  const name = file.name || 'the pasted screenshot';
  note('Reading the screenshot…');
  try {
    const bitmap = await createImageBitmap(file);
    const c = document.createElement('canvas');
    c.width = bitmap.width; c.height = bitmap.height;
    c.getContext('2d').drawImage(bitmap, 0, 0);
    const img = remakeShotPixels(c);
    const scenes = await remakeShotScenes(note);
    if (!scenes.length) throw new Error('no scene in the open files is drawable');
    note('Finding the scene…');
    await new Promise(r => setTimeout(r, 30));
    const t = performance.now();
    const place = zbRemakeShotPlace(img.rgba, img.width, img.height, scenes);
    const best = place.ranked[0];
    // The scene again at its full height, for the Zoombinis.
    const scene = await remakeShotScene(best.n, best.look);
    // Stone Rise starts with every stone bare, not with the file's placeholders.
    let full = await remakeRasterScene(scene.floor ? { ...scene, items: zbRemakeFloorItems(scene, { tiles: [] }) } : scene);
    const { img: given, f: shrunk } = zbRemakeShotSmaller({ rgba: place.trim.rgba, width: place.trim.width, height: place.trim.height });
    const f = full.height / REMAKE_SHOT_SMALL;
    const straight = zbRemakeShotUnstretch(given, full, { x0: best.x0 * f, y0: best.y0 * f, scale: best.scale * f * shrunk }), { shot } = straight;
    let { fit } = straight;
    let back = zbRemakeShotBackdrop(shot, full, fit), floor = null;
    // Stone Rise's floor is read before the Zoombinis, since they stand on it.
    // That is twice, since the capture's colors are fitted on the floor as
    // read. After the Zoombinis it is read again with their pixels left out.
    const readFloor = async opts => {
      const { view, pics, cover } = await remakeFloorPieces(scene);
      floor = zbRemakeFloorRead(shot, fit, back.gain, view, scene.floor, pics, cover, opts);
      fit = floor.fit;
      full = await remakeRasterScene({ ...scene, items: zbRemakeFloorItems(scene, floor) });
      back = zbRemakeShotBackdrop(shot, full, fit);
    };
    note('Reading the puzzle…');
    await new Promise(r => setTimeout(r, 30));
    const pieces = await remakeShotPieces(best.n, scene, shot, fit);
    if (pieces) ({ fit, back } = pieces);
    if (scene.floor) {
      note('Reading the floor…');
      await new Promise(r => setTimeout(r, 30));
      await readFloor({});
      await readFloor({});
    }
    note('Reading the Zoombinis…');
    const { parts, poses } = await remakeShotParts();
    await new Promise(r => setTimeout(r, 30));
    const zoombinis = zbRemakeShotZoombinis(shot, back, parts, poses, { stands: pieces && await zbRemakeShotStands(pieces) });
    if (floor) await readFloor({ placed: true, zoombinis: zbRemakeShotCovered(shot.width, shot.height, zoombinis, parts) });
    const paths = floor && zbRemakeFloorPaths(floor, zoombinis), puzzle = pieces && await remakeShotSeat(pieces, zoombinis);
    REMAKE_SHOT_LAST = { name, width: img.width, height: img.height, read: { place, best, shot, back, zoombinis, puzzle, floor, paths, parts, fit, sceneW: full.width, sceneH: full.height }, seconds: (performance.now() - t) / 1000 };
  } catch (e) {
    REMAKE_SHOT_LAST = { name, error: e.message };
    console.error(e);
  } finally {
    SHOT_BUSY = false;
  }
  remakeShotShow();
}

/* The scene with the Zoombinis as read, drawn at the screenshot's size. */
function remakeShotDrawing(r) {
  const { shot, back } = r, W = shot.width, H = shot.height;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d'), d = g.createImageData(W, H);
  for (let i = 0; i < W * H; i++) { d.data[4 * i] = back.bg[3 * i]; d.data[4 * i + 1] = back.bg[3 * i + 1]; d.data[4 * i + 2] = back.bg[3 * i + 2]; d.data[4 * i + 3] = 255; }
  g.putImageData(d, 0, 0);
  for (const z of r.zoombinis) {
    const t = z.traits;
    for (const n of [`zmb_feet_${t.feet}`, `zmb_feet_${t.feet}_head`, `zmb_feet_${t.feet}_eyes_${t.eyes}`, `zmb_feet_${t.feet}_nose_${t.nose}`, `zmb_feet_${t.feet}_hair_${t.hair}`]) {
      const p = r.parts.get(z.pose + '/' + n);
      if (!p) continue;
      const pc = document.createElement('canvas');
      pc.width = p.width; pc.height = p.height;
      pc.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(p.rgba), p.width, p.height), 0, 0);
      g.setTransform(z.flip ? -z.k : z.k, 0, 0, z.k, z.x, z.y);
      g.drawImage(pc, -p.ox, -p.oy);
    }
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  return c;
}

/* Stone Rise's floor in words: how many paths and places, and each path. */
function remakeFloorHtml(paths) {
  const places = paths.flatMap(p => p.places), taken = places.filter(q => q.zoombini != null).length, lit = places.filter(q => q.look === 'lit').length;
  const name = q => q.look === 'solid' ? 'start' : q.look === 'symbol' ? `<b>${q.symbol}</b>${q.lit ? ' (lit)' : ''}`
    : q.zoombini != null ? `Zoombini ${q.zoombini + 1}` : q.look === 'lit' ? 'lit place' : 'empty place';
  const where = q => q.zoombini != null ? `Zoombini ${q.zoombini + 1}` : q.look === 'solid' ? 'the start' : `stone ${q.col + 1} of row ${q.row + 1}`;
  let html = `<p>The floor has ${plural(paths.length, 'path')} and ${plural(places.length, 'place')}. ${taken} of the places ${taken === 1 ? 'is' : 'are'} taken and ${lit} ${lit === 1 ? 'is' : 'are'} lit.</p>`;
  if (!paths.length) return html;
  html += '<div class="wide"><table class="plain"><tr><th>row</th><th>path from left to right</th></tr>';
  for (const p of paths) {
    const rows = [...p.places, ...p.symbols.map(s => s.stone)].map(q => q.row + 1), a = Math.min(...rows), b = Math.max(...rows);
    const text = p.line ? p.line.map(name).join(', ')
      : p.symbols.map(s => `${name(s.stone)} between ${s.joins.map(where).join(' and ')}`).join('<br>') || p.places.map(where).join(', ');
    html += `<tr><td>${a === b ? a : `${a} to ${b}`}</td><td>${text}</td></tr>`;
  }
  return html + '</table></div>';
}

async function remakeShotShow() {
  const out = $('shotOut');
  if (!out || !REMAKE_SHOT_LAST) return;
  const L = REMAKE_SHOT_LAST;
  if (L.error) { out.innerHTML = `<p class="bad">${esc(L.name)} is unreadable (${esc(L.error)}).</p>`; return; }
  const r = L.read, b = r.best, next = r.place.ranked[1];
  const names = await remakeTraitNames();
  const T = r.place.trim, trimmed = T.width !== L.width || T.height !== L.height;
  let html = `<h2>${esc(L.name)}</h2><p>The screenshot is ${L.width} × ${L.height}${trimmed ? `, ${T.width} × ${T.height} without its plain bars` : ''}.`
    + ` The scene is <a href="#scenario/places/${b.n}">${esc(remakeSceneTitle(b.n))}</a> with a match of ${b.score.toFixed(2)}.${next && next.score != null ? ` The next best is ${esc(remakeSceneTitle(next.n))} at ${next.score.toFixed(2)}.` : ''}`
    + ` The screenshot shows ${Math.round(100 * Math.min(1, T.width * b.scale / (REMAKE_SHOT_SMALL * 16 / 9)))}% of the scene’s width.`
    + ` ${r.zoombinis.length ? `The reading has ${plural(r.zoombinis.length, 'Zoombini')}.` : 'The reading is without Zoombinis.'}`
    + ` <span class="note">${L.seconds.toFixed(1)} s</span></p>`;
  html += '<div class="wide" id="shotFrame"></div>';
  const word = (t, v) => (names[t] && names[t][v]) ? names[t][v].replace(/_/g, ' ') : `${t} ${v}`;
  html += '<div class="wide"><table class="plain"><tr><th></th><th>x</th><th>y</th><th>hair</th><th>eyes</th><th>nose</th><th>feet</th><th>facing</th></tr>';
  r.zoombinis.forEach((z, i) => {
    html += `<tr><td class="num">${i + 1}</td><td class="num">${Math.round(z.x)}</td><td class="num">${Math.round(z.y)}</td>`
      + ['hair', 'eyes', 'nose', 'feet'].map(t => `<td>${esc(word(t, z.traits[t]))}</td>`).join('')
      + `<td>${z.flip ? 'left' : 'right'}</td></tr>`;
  });
  html += '</table></div><p class="note">Beside the screenshot is the scene with each Zoombini as read. The numbers mark the Zoombinis in the table.</p>';
  out.innerHTML = html;
  if (r.paths) $('shotFrame').insertAdjacentHTML('afterend', remakeFloorHtml(r.paths));
  const frame = $('shotFrame'), drawing = remakeShotDrawing(r), g = drawing.getContext('2d');
  g.font = `bold ${Math.max(12, Math.round(r.shot.height / 40))}px sans-serif`;
  g.textAlign = 'center';
  r.zoombinis.forEach((z, i) => {
    g.lineWidth = 3; g.strokeStyle = '#000'; g.fillStyle = '#ff0';
    g.strokeText(String(i + 1), z.x, z.y - 125 * z.k); g.fillText(String(i + 1), z.x, z.y - 125 * z.k);
  });
  const shotCanvas = document.createElement('canvas');
  shotCanvas.width = r.shot.width; shotCanvas.height = r.shot.height;
  shotCanvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(r.shot.rgba), r.shot.width, r.shot.height), 0, 0);
  for (const c of [shotCanvas, drawing]) { c.style.maxWidth = '49%'; c.style.marginRight = '1%'; frame.appendChild(c); }
  zbShotOtherButton(out, r, '2015');
}
