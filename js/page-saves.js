/* page-saves.js -- saved games, read (zb-save.js, as ScummVM reads them),
   and one thing in them changed: a route's level (routeLevels, the four
   words the map's colors and a puzzle's level are taken from), written
   back with zbSaveWrite, which writes an unchanged save byte for byte, and
   saved under the file's name so it can go back in the game's folder.
   The page warns that nobody has run the game on an edited save.
   Read:
   under Data, open a game's ZOOM####.TXT, with its roster ZOOMBINI.WHO
   for its name, to see where the band is, every Zoombini
   and where it waits, each route's places and the levels they were crossed
   at, the town; then the map with its roads colored as the save has them,
   and the town as it stands in the save.
   =========================================================================
   The page's script: DOM here. LOAD ORDER: after page-edit.js. */

const SAVES = [];            // [{ file, bytes, state }]
let ROSTER = null;           // [{ name, file }] from a ZOOMBINI.WHO
let JSAVE = null;            // the save the map's roads are drawn from: { name, levels: Map road shape -> level }

function isSavesHash() { return location.hash === '#saves'; }
function saveName(s) {
  const r = ROSTER && ROSTER.find(e => e.file && s.file.toUpperCase().startsWith(e.file.toUpperCase()));
  return r ? `“${r.name}” (${s.file})` : s.file;
}
async function savesOpen(files) {
  for (const f of files) {
    const bytes = new Uint8Array(await f.arrayBuffer());
    if (/\.WHO$/i.test(f.name)) { ROSTER = zbSaveRoster(bytes); continue; }
    const state = zbSaveRead(bytes);
    const at = SAVES.findIndex(s => s.file === f.name);
    if (at >= 0) SAVES.splice(at, 1);
    SAVES.push({ file: f.name, bytes, state, was: [...state.routeLevels] });
  }
}

/* The roads as a save colors them: each road's level (1-4), or 0. */
function saveRoadLevels(state) {
  const out = new Map();
  ZB_ROUTES.forEach((route, r) => route.segments.forEach((shape, i) => out.set(shape, state.routes[r].places[i].map)));
  return out;
}

function renderSaves() {
  $('crumbs').innerHTML = '<span>Data</span><span class="sep">›</span><span>Saves</span>';
  renderSide({ name: '#saves' }, { archive: null, tag: null, id: null });
  const view = $('view');
  let html = '<h1>Saves</h1><p class="sub">Saved games are the files ZOOM0000.TXT, ZOOM0001.TXT, and so on. They are in the game’s folder after installing. Their names are in ZOOMBINI.WHO in the same folder. The files are read here. Nothing leaves the page.</p>'
    + '<div class="tools"><label class="btn">Open…<input type="file" id="saveFiles" multiple hidden></label>'
    + (ROSTER ? ` <span class="note">roster: ${ROSTER.map(e => `${esc(e.name)} (${esc(e.file)})`).join(', ') || 'empty'}</span>` : '') + '</div>';
  if (!SAVES.length) html += '<p class="note">No saved games are open.</p>';
  const z = ARCHIVES.get('ZOOMBINI'), sprites = z && z.bytes;
  if (SAVES.length && !sprites && z && z.remote) html += '<p class="note">The Zoombinis’ pictures are in zoombini.mhk. <a data-sact="sprites">Fetch it</a> (24 MB). Until then they are listed by name.</p>';
  const zb = e => sprites ? solveZoombiniImg(e.traits) : '';
  for (const s of SAVES) {
    const f = s.state;
    html += `<h2 class="h">${esc(saveName(s))}</h2><p class="note">${esc(f.layout.name)} · at ${esc(f.page.name)}${f.lastPage.key ? ` (last at ${esc(f.lastPage.name)})` : ''} · ${plural(f.zmbGeneratedCount, 'Zoombini')} made</p>`;
    // Where every Zoombini is.
    const groups = [['band', 'The band'], ['PICKER', 'Waiting on Zoombini Isle'], ['BASECAMP', 'At Shelter Rock'], ['BCTWO', 'At Shade Tree'], ['TOWN', 'In Zoombiniville']];
    for (const [k, title] of groups) {
      const list = f.where.filter(w => w.where === k);
      html += `<p><b>${title}</b> <span class="note">${list.length || 'none'}</span></p>`;
      if (list.length) html += '<div class="sband">' + list.map(w => `<div class="szb" title="${esc(zbZoombiniWords(w.traits))}">${zb(w)}<span class="traits">${esc(w.name || '')}</span></div>`).join('') + '</div>';
    }
    // The routes.
    html += '<div class="wide"><table class="plain"><tr><th>route</th><th>at level</th>' + (f.routes.some(r => r.perfectCount !== null) ? '<th>crossed with nobody lost</th>' : '') + '<th>places and levels crossed</th></tr>'
      + f.routes.map((r, k) => `<tr><td>${esc(r.name)}</td><td><select data-save-level="${esc(s.file)}" data-route="${k}" title="The route’s level">${ZB_LEVELS.map((n, i) => `<option value="${i}"${i + 1 === r.level ? ' selected' : ''}>${i + 1}: ${esc(n)}</option>`).join('')}</select></td>${r.perfectCount === null ? '' : `<td title="The route’s level rises at the third">${r.level < 4 ? `${r.perfectCount} of 3` : '–'}</td>`}<td>${r.places.map(p => `${esc(p.name)} <span class="note">${p.left.length ? p.left.join(', ') : '–'}</span>`).join(' · ')}</td></tr>`).join('') + '</table></div>';
    html += `<p><b>The town</b> <span class="note">${plural(f.population, 'Zoombini')}, ${plural(f.rewards.length, 'reward building')}</span></p>`;
    const changed = s.state.routeLevels.some((v, k) => v !== s.was[k]);
    if (changed) html += `<p class="note">A route’s level has been changed (it was ${s.was.map(v => v + 1).join(', ')}). <button data-save-out="${esc(s.file)}">Save as ${esc(s.file)}</button> saves a copy with only those values changed. Each changed route’s count of crossings with nobody lost goes back to 0. That is also the rule in the game when a level rises. Keep a copy of the old file before putting it in the game’s folder. The game has not been tested with a save edited here.</p>`;
    html += `<div class="tools"><button data-save-map="${esc(s.file)}">The map’s roads</button>`
      + (ARCHIVES.has('TOWN') ? ` <a class="btn" href="#town&people=${f.population}&rewards=${f.rewards.length}">The town</a>` : '') + '</div>';
  }
  view.innerHTML = html;
  $('saveFiles').addEventListener('change', async e => {
    try { await savesOpen(e.target.files); } catch (x) { setStatus(x.message, true); }
    renderSaves();
  });
  for (const b of view.querySelectorAll('[data-save-map]')) b.addEventListener('click', () => {
    const s = SAVES.find(x => x.file === b.dataset.saveMap);
    JSAVE = { name: saveName(s), levels: saveRoadLevels(s.state) };
    location.hash = '#journey';
  });
  for (const sel of view.querySelectorAll('[data-save-level]')) sel.addEventListener('change', () => {
    const s = SAVES.find(x => x.file === sel.dataset.saveLevel);
    s.state.routeLevels[+sel.dataset.route] = +sel.value;
    // In the 1.1 program a route's count of clean crossings is 0 again when
    // the level rises (Zoombi32.exe 0x4554b9), and so it is here too.
    if (s.state.routePerfectCounters) s.state.routePerfectCounters[+sel.dataset.route] = 0;
    // the views again, from the fields as they now are
    s.state = zbSaveRead(zbSaveWrite(s.state));
    renderSaves();
  });
  for (const b of view.querySelectorAll('[data-save-out]')) b.addEventListener('click', () => {
    const s = SAVES.find(x => x.file === b.dataset.saveOut);
    downloadBlob(zbSaveWrite(s.state), s.file);
  });
  const fetchZ = view.querySelector('[data-sact="sprites"]');
  if (fetchZ) fetchZ.addEventListener('click', () => ensureBytes(z).then(() => { SSPRITES.clear(); if (isSavesHash()) renderSaves(); }));
}
