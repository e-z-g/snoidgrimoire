/* page-edit.js -- edits, made as grimoire makes them: kept in memory only,
   so reloading the page restores the files; each one rebuilds its archive
   (zb-write.js, as tools/mohawk_write.py writes it) and everything is read
   back out of the rebuilt archive, so what the page shows after an edit is
   what is in the rebuilt file; and Changes, under Data, is the one place an edit
   leaves the page, an archive saved as a new .MHK.
   =========================================================================
   The page's script: DOM here. LOAD ORDER: after page-tabs.js. */

/* Archive name -> { original bytes, changes: Map 'TAG/id' -> { tag, id,
   bytes, what } }. */
const EDITS = new Map();

function editKey(tag, id) { return `${mohawkTagLabel(tag)}/${id}`; }
function isEdited(name, tag, id) { const e = EDITS.get(name); return !!e && e.changes.has(editKey(tag, id)); }

/* Put a resource's new bytes into its archive, rebuild it and read it back. */
function editApply(entry, tag, id, bytes, what) {
  if (!EDITS.has(entry.name)) EDITS.set(entry.name, { original: entry.bytes, changes: new Map() });
  EDITS.get(entry.name).changes.set(editKey(tag, id), { tag, id, bytes, what });
  editRebuild(entry);
}
function editUndo(entry, tag, id) {
  const e = EDITS.get(entry.name);
  if (!e) return;
  if (tag) e.changes.delete(editKey(tag, id)); else e.changes.clear();
  editRebuild(entry);
}
function editRebuild(entry) {
  const e = EDITS.get(entry.name);
  entry.bytes = e.changes.size ? zbWriteArchive(e.original, [...e.changes.values()]) : e.original;
  if (!e.changes.size) EDITS.delete(entry.name);
  entry.size = entry.bytes.length;
  entry.arc = null; entry.error = null;
  openedArchive(entry);
  if (entry.error) throw new Error(`the rebuilt archive could not be read back (${entry.error})`);
  // What was worked out from the old bytes is worked out again.
  SEARCH_SIG = ''; XREF_SIG = ''; SHARED_COLORS = null;
  for (const k of [...GALLERY_SHEET.keys()]) if (k.startsWith(entry.name + ' ')) GALLERY_SHEET.delete(k);
}

/* The mark on an edited resource's view, with links to undo and save it. */
function editedNote(entry, tag, id) {
  if (!isEdited(entry.name, tag, id)) return '';
  return ` · <span class="warn">edited</span> (<a data-undo="${esc(entry.name)}|${esc(tag)}|${id}">undo</a>, <a href="#changes">save</a>)`;
}
document.addEventListener('click', ev => {
  const a = ev.target.closest('[data-undo]');
  if (!a) return;
  ev.preventDefault();
  const [name, tag, id] = a.dataset.undo.split('|');
  editUndo(ARCHIVES.get(name), tag || null, id ? +id : null);
  route();
});

/* ---- Changes ----------------------------------------------------------------- */

function isChangesHash() { return location.hash === '#changes'; }
function renderChanges() {
  $('crumbs').innerHTML = '<span>Data</span><span class="sep">›</span><span>Changes</span>';
  renderSide({ name: '#changes' }, { archive: null, tag: null, id: null });
  const view = $('view');
  let html = '<h1>Changes</h1><p class="sub">Everything you have edited. The edits live only in this page. Reloading it throws them away. You can save a changed archive as a new .MHK file. In it the edited resources are at the end, with their places in the index, and every other byte is the same.</p>';
  if (!EDITS.size && !EXE_EDIT) html += '<p class="note">Nothing has been edited. You can edit a string list, a picture, a frame, or a sound from its view in “Data”. “Mods” adds a mod.</p>';
  for (const [name, e] of EDITS) {
    html += `<h2 class="h">${esc(name)}</h2><ul>` + [...e.changes.values()].map(c => `<li><a href="#${name}/${mohawkTagLabel(c.tag)}/${c.id}">${mohawkTagLabel(c.tag)} ${c.id}</a> <span class="note">${esc(c.what)}</span> <a data-undo="${esc(name)}|${esc(c.tag)}|${c.id}">undo</a></li>`).join('') + '</ul>'
      + `<div class="tools"><button data-save="${esc(name)}">Save ${esc(name)}.MHK</button> <a data-undo="${esc(name)}||">undo all</a></div>`;
  }
  if (EXE_EDIT) html += `<h2 class="h">${esc(EXE_EDIT.name)}</h2><p><span class="note">${esc(EXE_EDIT.what)}</span> <a data-exe-undo>undo</a></p><div class="tools"><button id="saveExe">Save ${esc(EXE_EDIT.name)}</button></div>`;
  view.innerHTML = html;
  if (EXE_EDIT) {
    $('saveExe').addEventListener('click', () => downloadBlob(EXE_EDIT.bytes, EXE_EDIT.name));
    view.querySelector('[data-exe-undo]').addEventListener('click', () => { EXE_EDIT = EXE_FLEEN = null; MOD_LEVEL4.clear(); route(); });
  }
  for (const b of view.querySelectorAll('[data-save]')) b.addEventListener('click', () => downloadBlob(ARCHIVES.get(b.dataset.save).bytes, b.dataset.save + '.MHK'));
}

/* ---- editing a string list --------------------------------------------------- */

function editStrings(entry, id, lines, body) {
  body.innerHTML = '<p class="sub">Each string is as it is in the game. You cannot add or remove strings. The characters are Windows-1252.</p>'
    + lines.map((t, i) => `<div class="field"><span class="label">${i}</span><textarea data-line="${i}" rows="${Math.min(12, 1 + Math.ceil(t.length / 70) + (t.match(/\n/g) || []).length)}">${esc(t)}</textarea></div>`).join('')
    + '<div class="tools"><button id="strApply">Apply</button> <button id="strCancel">Cancel</button> <span id="strErr" class="bad"></span></div>';
  $('strCancel').addEventListener('click', () => route());
  $('strApply').addEventListener('click', () => {
    const now = [...body.querySelectorAll('textarea')].map(t => t.value);
    let bytes;
    try { bytes = zbStringListBytes(now); } catch (e) { $('strErr').textContent = e.message; return; }
    const changed = now.filter((t, i) => t !== lines[i]).length;
    if (!changed) return route();
    editApply(entry, 'STRL', id, bytes, plural(changed, 'string') + ' rewritten');
    route();
  });
}

/* ---- replacing a picture, a frame, a sound ------------------------------------ */

/* The colors a replacement may use: ZOOMBINI's art only the shared range,
   10-45, which is the same in every scene's palette; anything else, those
   and whatever its palette gives, bar the Windows colors at 0-9 and 246-255. */
function editAllowed(entry, pf) {
  const set = new Set(Array.from({ length: 36 }, (_, i) => 10 + i));
  if (entry.name !== 'ZOOMBINI' && pf.chosen) {
    const p = pf.chosen.parsed;
    for (let i = p.start; i < p.start + p.colors.length; i++) if (i >= 10 && i <= 245) set.add(i);
  }
  return [...set];
}
async function editReadImage(file) {
  const bmp = await createImageBitmap(file);
  const c = document.createElement('canvas');
  c.width = bmp.width; c.height = bmp.height;
  const g = c.getContext('2d');
  g.drawImage(bmp, 0, 0);
  return g.getImageData(0, 0, c.width, c.height);
}
/* Any sound the browser can play, as the game's: mono, 11,025 Hz, unsigned 8-bit. */
async function editReadSound(file) {
  const AC = window.AudioContext || window.webkitAudioContext, ac = new AC();
  const buf = await ac.decodeAudioData(await file.arrayBuffer());
  ac.close();
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(buf.duration * 11025)), 11025);
  const src = off.createBufferSource();
  src.buffer = buf; src.connect(off.destination); src.start();
  const f = (await off.startRendering()).getChannelData(0), out = new Uint8Array(f.length);
  for (let i = 0; i < f.length; i++) out[i] = Math.max(0, Math.min(255, Math.round(f[i] * 127) + 128));
  return out;
}
/* A button for a file picker. The visitor picks a file, and any failure is shown beside the button. */
function editFileButton(box, label, accept, use) {
  const l = document.createElement('label');
  l.className = 'btn';
  l.innerHTML = `${esc(label)}<input type="file" accept="${accept}" hidden>`;
  const err = document.createElement('span');
  err.className = 'bad';
  l.querySelector('input').addEventListener('change', async e => {
    const f = e.target.files[0];
    if (!f) return;
    err.textContent = '';
    try { await use(f); route(); } catch (x) { err.textContent = x.message; console.error(x); }
  });
  box.append(' ', l, ' ', err);
}

function pictureTools(entry, arc, id, pf, box) {
  editFileButton(box, 'Replace…', 'image/*', async file => {
    const im = await editReadImage(file), old = decodeTbmp(arc.get('tBMP', id));
    const px = zbQuantize(im.data, zbImportPalette(im.data, pf.pal, [...editAllowed(entry, pf)], false), editAllowed(entry, pf), false);
    editApply(entry, 'tBMP', id, zbPictureBytes(im.width, im.height, px),
      `the picture replaced from ${file.name}${im.width !== old.width || im.height !== old.height ? ` (now ${im.width} × ${im.height} instead of ${old.width} × ${old.height})` : ''}`);
  });
}

function frameTools(entry, arc, id, k, pf, frame, box) {
  const save = document.createElement('button');
  save.textContent = 'Save as PNG';
  save.addEventListener('click', async () => downloadBlob(await encodeIndexedPNG(frame.width, frame.height, frame.pixels, pf.pal, 0), `${entry.name.toLowerCase()}-tbmp-${id}-frame-${k}.png`));
  box.append(save);
  editFileButton(box, 'Replace…', 'image/*', async file => {
    const im = await editReadImage(file);
    const frames = zbSheetFrames(arc.get('tBMP', id)).slice();
    frames[k] = zbRawFrame(im.width, im.height, zbQuantize(im.data, zbImportPalette(im.data, pf.pal, [...editAllowed(entry, pf)], true), editAllowed(entry, pf), true));
    const was = (EDITS.get(entry.name) || { changes: new Map() }).changes.get(editKey('tBMP', id));
    const done = new Set([...(was && was.frames || []), k]);
    editApply(entry, 'tBMP', id, zbSheetBytes(arc.get('tBMP', id), frames),
      `${done.size === 1 ? 'frame' : 'frames'} ${[...done].sort((a, b) => a - b).join(', ')} replaced`);
    EDITS.get(entry.name).changes.get(editKey('tBMP', id)).frames = done;
  });
}

function soundTools(entry, arc, id, box) {
  editFileButton(box, 'Replace…', 'audio/*', async file => {
    const samples = await editReadSound(file);
    editApply(entry, '\0SND', id, zbWaveBytes(arc.get('\0SND', id), samples), `replaced from ${file.name}, ${(samples.length / 11025).toFixed(2)} s`);
  });
}

/* ---- Mods ---------------------------------------------------------------------- */

/* The Fleen-parts mod (zb-mod-fleen.js, the extraction project's
   mod_fleen_parts.py) or, with `whole`, the whole-Fleens mod (mod_fleens.py),
   run on each open archive, with its resources as edits; ZOOMBINI.EXE,
   given, has its big figure's anchors rewritten and is saved from Changes
   beside the archives. */
let MOD_EXE = null;           // { name, bytes }: the EXE given
let EXE_EDIT = null;          // { name, bytes, what }: the EXE as the mods rewrote it
const MOD_FLEEN = { green: false, whole: false };
let EXE_FLEEN = null;         // { bytes, what }: the EXE as the Fleen mod rewrote it
const MOD_LEVEL4 = new Set(); // the level-4 patches in use (zb-mod-level4.js)
let MOD_PRACTICE_SEED = null; // the practice seed in use, or null

/* The EXE edit from the mods that change it: the Fleen mod's anchors, then
   the level-4 patches and the practice seed, which change other bytes. */
function exeRebuild() {
  if (!MOD_EXE || (!EXE_FLEEN && !MOD_LEVEL4.size && !MOD_PRACTICE_SEED)) { EXE_EDIT = null; return; }
  const names = [...MOD_LEVEL4], what = [];
  let bytes = EXE_FLEEN ? EXE_FLEEN.bytes : MOD_EXE.bytes;
  if (EXE_FLEEN) what.push(EXE_FLEEN.what);
  if (names.length) {
    bytes = zbLevel4Patch(bytes, names);
    what.push(`at level 4, ${names.map(n => ZB_LEVEL4_NAMES[n]).join('; ')}`);
  }
  if (MOD_PRACTICE_SEED) {
    bytes = zbPracticeSeedPatch(bytes, MOD_PRACTICE_SEED);
    what.push(`practice mode from seed ${MOD_PRACTICE_SEED}`);
  }
  EXE_EDIT = { name: MOD_EXE.name, bytes, what: what.join('. ') };
}
/* A new ZOOMBINI.EXE given: the patches start again from it. */
async function modExeGiven(f) {
  MOD_EXE = { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) };
  EXE_FLEEN = null; MOD_LEVEL4.clear(); MOD_PRACTICE_SEED = null;
  exeRebuild(); renderMods();
}

/* #mods, or #mods&seed=N from a VVH Max deal for practice mode's band. */
function isModsHash() { return /^#mods(&|$)/.test(location.hash); }
function modsSeedOfHash() { const n = +new URLSearchParams(location.hash.slice(1)).get('seed'); return n >= 1 && n < 2 ** 32 ? n : null; }
function renderMods() {
  $('crumbs').innerHTML = '<span>Data</span><span class="sep">›</span><span>Mods</span>';
  renderSide({ name: '#mods' }, { archive: null, tag: null, id: null });
  const modArchives = sortedArchives().filter(e => !/^MIDI/.test(e.name));
  const missing = modArchives.filter(e => !e.bytes);
  const view = $('view');
  let html = '<h1>Mods</h1><div id="recolor"></div><h2 class="h">Fleens for Zoombinis</h2>'
    + '<p>The “Fleen parts” choice gives every Zoombini a Fleen’s hair, eyes, nose, and feet. Each Zoombini variant receives the parts of the matching Fleen variant. The “Lime green” box also turns their skin a Fleen’s lemon-lime color. The “Whole Fleens” choice draws every Zoombini as a whole lemon-lime Fleen instead. Each one stands as a Fleen does at rest. It is half again as tall as a Zoombini. It stretches and squashes with the Zoombini’s step. Either choice is a change to every frame with a Zoombini in it. That includes walking, tumbling, Zoombinis far away, and the builder’s tiles. The changed files are ZOOMBINI.MHK and PICKER.MHK. Choose ZOOMBINI.EXE too for the big Zoombini in the builder. The places of the big Zoombini’s parts are in a table in that file.</p>';
  if (missing.length) html += `<p class="note">The mod reads every snoid script on the disc to find which parts the game draws together. So the mod reads every archive. ${missing.length} more must come from archive.org. <a data-fetchall>Fetch them</a> (about 100 MB in all).</p>`;
  html += `<div class="tools"><label><input type="radio" name="modKind" value="parts"${MOD_FLEEN.whole ? '' : ' checked'}> Fleen parts</label>`
    + `<label><input type="radio" name="modKind" value="whole"${MOD_FLEEN.whole ? ' checked' : ''}> Whole Fleens</label>`
    + `<label><input type="checkbox" id="modGreen"${MOD_FLEEN.green || MOD_FLEEN.whole ? ' checked' : ''}${MOD_FLEEN.whole ? ' disabled' : ''}> Lime green</label>`
    + `<label class="btn">${MOD_EXE ? esc(MOD_EXE.name) : 'ZOOMBINI.EXE…'}<input type="file" id="modExe" accept=".exe,.EXE" hidden></label>`
    + `<button id="modApply"${missing.length ? ' disabled' : ''}>Apply</button> <span id="modErr" class="bad"></span></div>`
    + `<p class="note">${MOD_EXE ? 'The big Zoombini on Zoombini Isle is modded too.' : 'Every Zoombini except the big one on Zoombini Isle is modded. That one needs ZOOMBINI.EXE. It is in the game’s folder after installing or on the CD.'}</p>`
    + '<div id="modShow"></div>';
  const l4 = MOD_EXE ? zbLevel4State(MOD_EXE.bytes) : null;
  html += '<h2 class="h">Harder rules at level 4</h2>'
    + '<p>These patches change three puzzles at the fourth level. Levels 1 to 3 stay the same. Each patch is a change to the 16-bit program ZOOMBINI.EXE. The 1996 US release installs that program and DOSBox runs it. Each patch was played to the end in the game. “Changes” saves the patched program.</p>'
    + '<div class="tools">'
    + Object.entries(ZB_LEVEL4_NAMES).map(([k, n]) => `<label><input type="checkbox" data-level4="${k}"${MOD_LEVEL4.has(k) ? ' checked' : ''}${l4 && l4[k] === 'other' ? ' disabled' : ''}> ${esc(n)}</label>`).join('')
    + `<label class="btn">${MOD_EXE ? esc(MOD_EXE.name) : 'ZOOMBINI.EXE…'}<input type="file" id="modExe4" accept=".exe,.EXE" hidden></label>`
    + `<button id="level4Apply"${MOD_EXE ? '' : ' disabled'}>Apply</button> <span id="level4Err" class="bad"></span></div>`
    + `<p class="note">${!MOD_EXE ? 'Choose ZOOMBINI.EXE for the patches. It is in the game’s folder after installing or on the CD.'
      : Object.values(l4).includes('other') ? 'The patches that are off need the 1996 US release’s ZOOMBINI.EXE, and this one differs where they go.'
      : MOD_LEVEL4.size ? `Applied: ${[...MOD_LEVEL4].map(k => ZB_LEVEL4_NAMES[k]).join('; ')}.` : 'No patch is applied.'}</p>`;
  const ps = MOD_EXE ? zbPracticeSeedState(MOD_EXE.bytes) : null, seedAsked = modsSeedOfHash();
  html += '<h2 class="h">Practice mode from a seed</h2>'
    + '<p>In practice mode each band and each puzzle are dealt from the clock. With this patch they are dealt from a seed each time the player closes the map. So a puzzle at VVH Max that was searched for practice mode’s band can be played in the game. The seed is on that puzzle’s page. The patch is a change to ZOOMBINI.EXE. It can be applied with the level 4 patches.</p>'
    + '<div class="tools">'
    + `<label>Seed <input id="practiceSeed" inputmode="numeric" size="11" value="${MOD_PRACTICE_SEED || seedAsked || (ps && ps.seed) || ''}"></label>`
    + `<label class="btn">${MOD_EXE ? esc(MOD_EXE.name) : 'ZOOMBINI.EXE…'}<input type="file" id="modExe5" accept=".exe,.EXE" hidden></label>`
    + `<button id="practiceApply"${MOD_EXE && ps.state !== 'other' ? '' : ' disabled'}>Apply</button>`
    + `${MOD_PRACTICE_SEED ? ' <button id="practiceOff">Remove</button>' : ''} <span id="practiceErr" class="bad"></span></div>`
    + `<p class="note">${!MOD_EXE ? 'Choose ZOOMBINI.EXE for the patch.'
      : ps.state === 'other' ? 'This ZOOMBINI.EXE differs at the patch’s places. The patch is for the 1996 US release’s program.'
      : MOD_PRACTICE_SEED ? `Applied: practice mode from seed ${MOD_PRACTICE_SEED}.`
      : ps.state === 'patched' ? `This program already starts practice mode from seed ${ps.seed}.` : 'The patch is not applied.'}</p>`;
  html += abyssModHtml();
  view.innerHTML = html;
  abyssModWire();
  $('modExe4').addEventListener('change', e => { if (e.target.files[0]) modExeGiven(e.target.files[0]); });
  $('modExe5').addEventListener('change', e => { if (e.target.files[0]) modExeGiven(e.target.files[0]); });
  $('practiceApply').addEventListener('click', () => {
    $('practiceErr').textContent = '';
    const seed = Number($('practiceSeed').value.trim());
    try {
      zbPracticeSeedPatch(MOD_EXE.bytes, seed);
      MOD_PRACTICE_SEED = seed;
      exeRebuild();
      renderMods();
    } catch (x) { $('practiceErr').textContent = x.message; }
  });
  if (MOD_PRACTICE_SEED) $('practiceOff').addEventListener('click', () => { MOD_PRACTICE_SEED = null; exeRebuild(); renderMods(); });
  $('level4Apply').addEventListener('click', () => {
    $('level4Err').textContent = '';
    const chosen = [...view.querySelectorAll('[data-level4]')].filter(b => b.checked).map(b => b.dataset.level4);
    try {
      MOD_LEVEL4.clear();
      for (const k of chosen) MOD_LEVEL4.add(k);
      exeRebuild();
      renderMods();
    } catch (x) { MOD_LEVEL4.clear(); exeRebuild(); $('level4Err').textContent = x.message; console.error(x); }
  });
  wireFetchAll(view);
  recolorMaker($('recolor'));
  $('modGreen').addEventListener('change', e => { MOD_FLEEN.green = e.target.checked; });
  for (const r of view.querySelectorAll('[name=modKind]')) r.addEventListener('change', e => { MOD_FLEEN.whole = e.target.value === 'whole'; renderMods(); });
  $('modExe').addEventListener('change', e => { if (e.target.files[0]) modExeGiven(e.target.files[0]); });
  $('modApply').addEventListener('click', () => {
    $('modErr').textContent = '';
    setStatus(MOD_FLEEN.whole ? 'Applying the whole Fleens…' : 'Applying the Fleen parts…');
    setTimeout(() => {
      try { modFleenApply(); } catch (x) { $('modErr').textContent = x.message; console.error(x); }
      setStatus('');
      renderMods();
    }, 20);
  });
  modShow();
}
/* Bubblewonder Abyss's three layouts changed so that the band crosses
   (zb-mod-abyss.js), as three edits to MAZE2's REGS. */
const ABYSS_MOD_WHAT = 'the Abyss layouts changed so that every band tested crosses';
function abyssModHtml() {
  const entry = ARCHIVES.get('MAZE2');
  let html = '<h2 class="h">Bubblewonder Abyss’s layouts</h2>'
    + '<p>Some bands can never all cross three of the Abyss’s nine layouts. They are level 2’s second layout, level 3’s second layout, and level 4’s layout for a band of fewer than five. This mod changes those three layouts so that every band tested crosses. Two feature arrows point another way. Two others swap places. Up to three white arrows are added. Nothing is removed. The change is to MAZE2.MHK alone, and the program is unchanged. “Changes” saves the archive.</p>';
  if (!entry) return html + '<p class="note">This needs maze2.mhk, and it is not open.</p>';
  if (!entry.bytes) return html + '<p class="note">maze2.mhk is not open. <a id="abyssFetch">Fetch it</a> (3 MB).</p>';
  const { states } = zbAbyssMod(openedArchive(entry)), ids = ZB_ABYSS_MOD_IDS;
  const ours = ids.filter(id => (EDITS.get('MAZE2')?.changes.get(editKey('REGS', id)) || {}).what === ABYSS_MOD_WHAT);
  const other = ids.filter(id => states[id] === 'other' || states[id] === 'missing'), many = other.length > 1;
  html += `<div class="tools"><button id="abyssApply"${ids.some(id => states[id] === 'stock') ? '' : ' disabled'}>Apply</button>`
    + `${ours.length ? ' <button id="abyssOff">Remove</button>' : ''} <span id="abyssErr" class="bad"></span></div>`;
  const note = ids.every(id => states[id] === 'changed') ? 'The three layouts are changed.'
    : ids.every(id => states[id] === 'stock') ? 'The three layouts are as the game shipped them.'
    : other.length ? `REGS ${zbWordsOr(other.map(String), 'and')} ${many ? 'differ' : 'differs'} from the shipped layout and ${many ? 'are' : 'is'} left as ${many ? 'they are' : 'it is'}. Undo the edits to ${many ? 'them' : 'it'} in “Changes” first.`
    : 'Some of the three layouts are changed.';
  return html + `<p class="note">${note}</p>`;
}
function abyssModWire() {
  const entry = ARCHIVES.get('MAZE2');
  if ($('abyssFetch')) $('abyssFetch').addEventListener('click', () => ensureBytes(entry).then(() => { if (isModsHash()) renderMods(); }));
  if ($('abyssApply')) $('abyssApply').addEventListener('click', () => {
    try {
      const { changes } = zbAbyssMod(openedArchive(entry));
      if (!EDITS.has('MAZE2')) EDITS.set('MAZE2', { original: entry.bytes, changes: new Map() });
      for (const c of changes) EDITS.get('MAZE2').changes.set(editKey(c.tag, c.id), { ...c, what: ABYSS_MOD_WHAT });
      editRebuild(entry);
      renderMods();
    } catch (x) { $('abyssErr').textContent = x.message; console.error(x); }
  });
  if ($('abyssOff')) $('abyssOff').addEventListener('click', () => {
    const e = EDITS.get('MAZE2');
    for (const id of ZB_ABYSS_MOD_IDS) if ((e.changes.get(editKey('REGS', id)) || {}).what === ABYSS_MOD_WHAT) e.changes.delete(editKey('REGS', id));
    editRebuild(entry);
    renderMods();
  });
}
function modFleenApply() {
  const archives = new Map(sortedArchives().filter(e => !/^MIDI/.test(e.name) && e.bytes).map(e => [e.name, openedArchive(e)]));
  const out = zbFleenMod(archives, MOD_EXE ? MOD_EXE.bytes : null, MOD_FLEEN.green, MOD_FLEEN.whole);
  const what = MOD_FLEEN.whole ? 'Whole Fleens' : MOD_FLEEN.green ? 'Fleen parts in lime green' : 'Fleen parts';
  for (const name of ['ZOOMBINI', 'PICKER']) {
    const entry = ARCHIVES.get(name);
    if (!EDITS.has(name)) EDITS.set(name, { original: entry.bytes, changes: new Map() });
    for (const c of out[name]) EDITS.get(name).changes.set(editKey(c.tag, c.id), { tag: c.tag, id: c.id, bytes: c.bytes, what });
    editRebuild(entry);
  }
  EXE_FLEEN = out.exe ? { bytes: out.exe, what: `the big Zoombini’s anchor points moved for the ${MOD_FLEEN.whole ? 'whole Fleens' : 'Fleen parts'}` } : null;
  exeRebuild();
  SSPRITES.clear();
}
/* Five Zoombinis as they are in the archive now, one of each variant. */
function modShow() {
  const z = ARCHIVES.get('ZOOMBINI'), arc = z && z.bytes ? openedArchive(z) : null, box = $('modShow');
  if (!arc || !box) return;
  const sheet = zbSnoidSheet(arc), pal = paletteFor(z, arc, 1 << 30).pal;
  box.innerHTML = `<p class="note">${isEdited('ZOOMBINI', 'tBMP', 3000) ? 'This is how they look in the archive now.' : 'This is how they look in the archive now with no mod.'}</p>`;
  const row = document.createElement('div');
  row.className = 'trow';
  for (let v = 1; v <= 5; v++) {
    const c = indexedCanvas(zbZoombiniImage(sheet, { hair: v, eyes: v, nose: v, feet: v }), pal, true);
    c.style.height = '96px';
    row.appendChild(c);
  }
  box.appendChild(row);
}

/* ---- the recolor maker ---------------------------------------------------------- */

/* A part recolored (zb-recolor.js), picked on a Zoombini and seen before
   and after as it is picked; put in, it is an edit like any other. */
const RECOLOR = { z: { hair: 1, eyes: 1, nose: 1, feet: 1 }, part: 'hair', from: null, to: 'reds' };
const RECOLOR_PARTS = [['hair', 'Hair'], ['eyes', 'Eyes'], ['nose', 'Nose'], ['feet', 'Feet'], ['skin', 'Skin']];

function recolorMaker(box) {
  const z = ARCHIVES.get('ZOOMBINI'), p = ARCHIVES.get('PICKER');
  const missing = [z, p].filter(e => e && !e.bytes);
  box.innerHTML = '<h2 class="h">Recolor a part</h2><p>Change one part’s colors everywhere it is in the game. That includes walking, tumbling, far away, and in the builder. One example is red Shaggy hair. Only colors that every scene shares can be used. One family of shades replaces another. Each shade is matched by brightness.</p>';
  if (!z || !p) { box.innerHTML += '<p class="note">This needs zoombini.mhk and picker.mhk, and they are not both open.</p>'; return; }
  if (missing.length) {
    box.innerHTML += `<p class="note">${missing.map(e => e.name.toLowerCase() + '.mhk').join(' and ')} ${missing.length > 1 ? 'are' : 'is'} not open. <a id="rcFetch">Fetch ${missing.length > 1 ? 'them' : 'it'}</a>${missing.includes(z) ? ' (24 MB)' : ''}.</p>`;
    $('rcFetch').addEventListener('click', () => Promise.all(missing.map(ensureBytes)).then(() => { if (isModsHash()) renderMods(); }));
    return;
  }
  const zarc = openedArchive(z), R = RECOLOR, v = R.part === 'skin' ? 1 : R.z[R.part];
  const counts = zbRecolorColors(zarc, R.part === 'skin' ? 'body' : R.part, v);
  // The families the part draws in, most drawn first; skin and black are not in a part's list.
  const fams = new Map();
  for (const [c, n] of counts) { const f = zbRecolorFamilyOf(c); if (f && (R.part === 'skin' ? f.key === 'skin' : f.key !== 'skin')) fams.set(f.key, (fams.get(f.key) || 0) + n); }
  const own = [...fams].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  if (!own.includes(R.from)) R.from = own[0] || null;
  if (R.to === R.from) R.to = ZB_RECOLOR_FAMILIES.find(f => f.key !== R.from).key;
  const pal = paletteFor(z, zarc, 1 << 30).pal;
  const swatch = f => `<span class="strip">${f.shades.map(c => `<i style="background:rgb(${pal[c].join(',')})"></i>`).join('')}</span>`;
  const chip = (f, on, attr) => `<button class="fam${on ? ' on' : ''}" ${attr}="${f.key}">${swatch(f)} ${esc(f.name)}</button>`;
  let html = '<div class="tools">' + ZB_TRAIT_KINDS.map(k => `<label>${k[0].toUpperCase() + k.slice(1)} <select data-rz="${k}">${ZB_TRAIT_SHORT[k].map((n, i) => `<option value="${i + 1}"${i + 1 === R.z[k] ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`).join('') + '</div>'
    + `<div class="tools"><span class="note">Recolor its</span> ${RECOLOR_PARTS.map(([k, n]) => `<button class="fam${k === R.part ? ' on' : ''}" data-rpart="${k}">${n}</button>`).join(' ')}</div>`;
  html += own.length
    ? `<div class="tools"><span class="note">Its colors</span> ${own.map(k => chip(ZB_RECOLOR_FAMILIES.find(f => f.key === k), k === R.from, 'data-rfrom')).join(' ')}</div>`
      + `<div class="tools"><span class="note">Into</span> ${ZB_RECOLOR_FAMILIES.filter(f => f.key !== R.from).map(f => chip(f, f.key === R.to, 'data-rto')).join(' ')}</div>`
    : '<p class="note">This part has no shared color families other than its skin and outline.</p>';
  html += '<div class="trow" id="rcShow"></div>'
    + `<div class="tools"><button id="rcApply"${R.from ? '' : ' disabled'}>Apply</button> <span id="rcErr" class="bad"></span></div>`;
  box.innerHTML += html;
  const map = R.from ? zbRecolorMap(R.from, R.to) : new Map();
  // Before and after: the Zoombini standing, the part's sprites mapped.
  const sheet = zbSnoidSheet(zarc), placed = zbZoombiniPlacements(sheet, R.z);
  const draw = mapped => {
    const im = zbSnoidPaint(sheet, placed.map(q => ({ ...q })), zbSnoidBox(sheet, placed));
    if (mapped) {
      const box2 = zbSnoidBox(sheet, placed);
      for (const q of placed) {
        if (R.part !== 'skin' && q.part !== R.part) continue;
        const f = sheet.frames[q.frame];
        for (let y = 0; y < f.height; y++) for (let x = 0; x < f.width; x++) {
          const c = f.pixels[y * f.width + x];
          if (c && map.has(c)) im.pixels[(q.y + box2.oy + y) * im.width + q.x + box2.ox + x] = map.get(c);
        }
      }
    }
    const cv = indexedCanvas(im, pal, true);
    cv.style.height = '120px';
    return cv;
  };
  const show = $('rcShow');
  show.append(draw(false), Object.assign(document.createElement('span'), { className: 'note', textContent: '→' }), draw(true));
  box.querySelectorAll('[data-rz]').forEach(s => s.addEventListener('change', () => { R.z[s.dataset.rz] = +s.value; recolorMaker(box); }));
  box.querySelectorAll('[data-rpart]').forEach(b => b.addEventListener('click', () => { R.part = b.dataset.rpart; R.from = null; recolorMaker(box); }));
  box.querySelectorAll('[data-rfrom]').forEach(b => b.addEventListener('click', () => { R.from = b.dataset.rfrom; recolorMaker(box); }));
  box.querySelectorAll('[data-rto]').forEach(b => b.addEventListener('click', () => { R.to = b.dataset.rto; recolorMaker(box); }));
  $('rcApply').addEventListener('click', () => {
    try {
      const archives = new Map([['ZOOMBINI', openedArchive(z)], ['PICKER', openedArchive(p)]]);
      const out = zbRecolor(archives, R.part, v, map);
      const name = R.part === 'skin' ? 'skin' : `${R.part} ${v} (${ZB_TRAIT_SHORT[R.part][v - 1]})`;
      const what = `${name}: ${ZB_RECOLOR_FAMILIES.find(f => f.key === R.from).name.toLowerCase()} into ${ZB_RECOLOR_FAMILIES.find(f => f.key === R.to).name.toLowerCase()}`;
      for (const [n, entry] of [['ZOOMBINI', z], ['PICKER', p]]) {
        if (!EDITS.has(n)) EDITS.set(n, { original: entry.bytes, changes: new Map() });
        for (const c of out[n]) {
          const was = EDITS.get(n).changes.get(editKey(c.tag, c.id));
          EDITS.get(n).changes.set(editKey(c.tag, c.id), { tag: c.tag, id: c.id, bytes: c.bytes, what: was ? `${was.what}; ${what}` : what });
        }
        editRebuild(entry);
      }
      SSPRITES.clear();
      renderMods();
    } catch (x) { $('rcErr').textContent = x.message; console.error(x); }
  });
}
