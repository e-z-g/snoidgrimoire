/* page-tabs.js -- the tab tree, as Cythera's grimoire has it: World, the
   map, where a visit starts; Scenario, what the game assembles out of its
   files (the places, the puzzles, the snoids, the town); Components, what
   is in the archives, by kind and across every archive (page-galleries.js);
   Data, the files themselves, archive by archive (page-browse.js).
   =========================================================================
   The tab is the address's:#journey and #place= are World's; #scenario
   and #scenario/<pane>, with #solve= and #town, Scenario's; #components and
   #components/<gallery> Components'; an archive's address (#FLEENS,
   #FLEENS/tBMP/4000) Data's. Every view links to the others: a gallery's
   item to its resource in Data, a puzzle to its place on the map.

   The page's script: DOM here. LOAD ORDER: after page-browse.js, whose
   route() calls tabOfHash() and renderTab(). */

const ZB_TABS = {
  scenario: { name: 'Scenario', subs: [['places', 'Places'], ['puzzles', 'Puzzles'], ['snoids', 'Snoids'], ['characters', 'Characters'], ['town', 'The town'], ['screenshot', 'Screenshot']] },
  components: { name: 'Components', subs: [['pictures', 'Pictures'], ['sheets', 'Sprite sheets'], ['sounds', 'Sounds'], ['music', 'Music'],
    ['movies', 'Movies'], ['text', 'Text'], ['palettes', 'Palettes'], ['cursors', 'Cursors'], ['scripts', 'Scripts'], ['walks', 'Walks']] },
};
let DATA_LAST = null;   // the archive Data was last on, for its tab's link

/* { tab, sub, item } for a Scenario or Components address, else null; item
   is one thing of the pane's (a place: #scenario/places/PIZZA), or null. */
function tabOfHash() {
  const m = /^#(scenario|components)(?:\/(\w+))?(?:\/(\w+))?$/.exec(location.hash);
  if (!m) return null;
  const T = tabsNow()[m[1]];
  // With Both on, a pane of either game stands, and the other column notes it is missing.
  const any = typeof zbCompareOn === 'function' && zbCompareOn() ? ZB_TABS[m[1]].subs.concat(ZB_REMAKE_TABS[m[1]].subs) : T.subs;
  const sub = any.some(s => s[0] === m[2]) ? m[2] : T.subs[0][0];
  const e = zbEdition();
  const item = sub !== 'places' ? null : e === '2015' ? (/^\d+$/.test(m[3] || '') ? m[3] : null) : e === '2001' ? (MR_PLACE_BY_KEY.has(m[3]) ? m[3] : null) : e === '2002' ? (IO_PLACE_BY_KEY.has(m[3]) ? m[3] : null) : ZB_PLACE_BY_KEY.has(m[3]) ? m[3] : null;
  return { tab: m[1], sub, item };
}
/* Which game Scenario and Components show: the 1996 game's archives,
   Mountain Rescue's disc (2001), Island Odyssey's (2002) or the 2015
   remake's files, whichever is open. With more than one open, the visitor picks in the bar
   (page-compare.js), and the browser stores the choice as
   snoidgrimoire-edition. */
let ZB_EDITION_HELD = null;   // the game whose side of a row in Both is being drawn (page-compare-rows.js)
function zbEditionsOpen() {
  const open = [];
  if (ARCHIVES.size) open.push('1996');
  if (typeof mountainIsOpen === 'function' && mountainIsOpen()) open.push('2001');
  if (typeof odysseyIsOpen === 'function' && odysseyIsOpen()) open.push('2002');
  if (typeof remakeIsOpen === 'function' && remakeIsOpen()) open.push('2015');
  return open;
}
function zbEdition() {
  if (ZB_EDITION_HELD) return ZB_EDITION_HELD;
  const open = zbEditionsOpen();
  if (open.length < 2) return open[0] || '1996';
  const picked = localStorage.getItem('snoidgrimoire-edition');
  return open.includes(picked) ? picked : open[0];
}
function zbTabsOf(e) { return e === '2015' ? ZB_REMAKE_TABS : e === '2001' ? MOUNTAIN_TABS : e === '2002' ? ODYSSEY_TABS : ZB_TABS; }
function tabsNow() { return zbTabsOf(zbEdition()); }
/* Which of the four the address is under. */
function topTabOfHash() {
  if (/^#search=/.test(location.hash)) return 'search';
  if (/^#(journey|place=)/.test(location.hash)) return 'world';
  if (/^#(scenario|solve=|town\b)/.test(location.hash)) return 'scenario';
  if (/^#components/.test(location.hash)) return 'components';
  if (['#changes', '#mods', '#saves'].includes(location.hash)) return 'data';
  return 'data';
}
/* The bar's four tabs, the one the address is under lit. */
function renderTopTabs() {
  const nav = $('views'), on = topTabOfHash();
  if (on === 'data') { const h = parseHash(); if (ARCHIVES.has(h.archive)) DATA_LAST = h.archive; }
  const data = DATA_LAST || (ARCHIVES.has('RODMAP') ? 'RODMAP' : (sortedArchives()[0] || {}).name || ({ 2015: 'remake', 2001: 'mountain', 2002: 'odyssey' }[zbEdition()] || ''));
  const tabs = [['world', 'World', '#journey'], ['scenario', 'Scenario', '#scenario'], ['components', 'Components', '#components'], ['data', 'Data', '#' + data]]
    .filter(t => t[0] !== 'world' || journeyAvailable());
  nav.innerHTML = tabs.map(([k, n, h]) => `<a data-view="${k}" href="${h}"${k === on ? ' class="on"' : ''}>${n}</a>`).join('') + zbEditionBar();
  zbEditionWire(nav);
}

/* A Scenario or Components pane, in the browser's frame: its list on the
   side, the pane in the view. */
function renderTab(t) {
  const e = zbEdition(), remake = e === '2015', mountain = e === '2001', odyssey = e === '2002', T = tabsNow()[t.tab];
  const sub = T.subs.concat(ZB_TABS[t.tab].subs, ZB_REMAKE_TABS[t.tab].subs, MOUNTAIN_TABS[t.tab].subs, ODYSSEY_TABS[t.tab].subs).find(s => s[0] === t.sub);
  const itemName = t.item && (remake ? remakeSceneTitle(+t.item) : mountain ? MR_PLACE_BY_KEY.get(t.item).name : odyssey ? IO_PLACE_BY_KEY.get(t.item).name : ZB_PLACE_BY_KEY.get(t.item).name);
  $('crumbs').innerHTML = `<a href="#${t.tab}">${T.name}</a><span class="sep">›</span>`
    + (t.item ? `<a href="#${t.tab}/${t.sub}">${esc(sub[1])}</a><span class="sep">›</span><span>${esc(itemName)}</span>` : `<span>${esc(sub[1])}</span>`);
  const view = $('view');
  view.scrollTop = 0;
  try {
    const panes = remake ? (t.tab === 'scenario' ? REMAKE_SCENARIO_PANES : REMAKE_GALLERIES)
      : mountain ? (t.tab === 'scenario' ? MOUNTAIN_SCENARIO_PANES : MOUNTAIN_GALLERIES)
      : odyssey ? (t.tab === 'scenario' ? ODYSSEY_SCENARIO_PANES : ODYSSEY_GALLERIES)
      : (t.tab === 'scenario' ? SCENARIO_PANES : ZB_GALLERIES);
    // With Both on, every pane but the screenshot's is in rows, the 1996 game beside the remake (page-compare-rows.js).
    const shown = zbCompareOn() && !mountain && !odyssey && t.sub !== 'screenshot' ? zbCompareTab(view, t) : panes[t.sub](view, t.item);
    // A pane of Both is drawn in steps, and the pictures are sorted from the sheets by its end.
    const from = location.hash;
    if (shown && shown.then) shown.then(() => { if (location.hash === from) renderTabSide(t); }, () => {});
    if (shown && shown.catch) shown.catch(e => { view.insertAdjacentHTML('beforeend', `<p class="bad">This could not be shown (${esc(e.message)}).</p>`); console.error(e); });
  } catch (e) {
    view.innerHTML += `<p class="bad">This could not be shown (${esc(e.message)}).</p>`;
    console.error(e);
  }
  renderTabSide(t);
}
/* The side list of a Scenario or Components pane. */
function renderTabSide(t) {
  const e = zbEdition(), remake = e === '2015', mountain = e === '2001', odyssey = e === '2002', T = tabsNow()[t.tab];
  // The side after the pane, since drawing a gallery may have just sorted its pictures from its sheets.
  // With Both on, each figure is the two games' counts, marked where they differ.
  const both = zbCompareOn() && !mountain && !odyssey;
  $('side').innerHTML = `<h2>${T.name}</h2>`
    + T.subs.map(([k, n]) => `<div class="arc${k === t.sub ? ' on' : ''}" data-href="#${t.tab}/${k}"><span class="name">${esc(n)}</span><span class="place">${both ? zbCompareCount(ZB_TABS[t.tab].subs.some(s => s[0] === k) ? tabCount(t.tab, k) : '', ZB_REMAKE_TABS[t.tab].subs.some(s => s[0] === k) ? remakeTabCount(t.tab, k) : '') : esc(remake ? remakeTabCount(t.tab, k) : mountain ? mountainTabCount(t.tab, k) : odyssey ? odysseyTabCount(t.tab, k) : tabCount(t.tab, k))}</span></div>`).join('');
  for (const el of $('side').querySelectorAll('[data-href]')) el.addEventListener('click', () => { location.hash = el.dataset.href; });
}
/* The side list's figure beside a pane: the number of things in it. */
function tabCount(tab, sub) {
  if (tab === 'scenario') return { places: ZB_PLACES.length, puzzles: ZB_PUZZLES.size, snoids: Object.keys(ZB_SNOID_KINDS).length, characters: ZB_CHARACTERS.length, town: '', screenshot: '' }[sub] ?? '';
  const g = ZB_GALLERY_TAGS[sub];
  if (!g) return '';
  let n = 0;
  for (const { entry, arc } of openArchives()) for (const tag of g) {
    if (sub !== 'pictures' && sub !== 'sheets') { n += arc.list(tag).length; continue; }
    // A count of pictures or of sheets only once drawing the gallery has sorted one from the other.
    for (const { id } of arc.list(tag)) {
      const k = GALLERY_SHEET.get(`${entry.name} ${id}`);
      if (k === undefined) return '';
      if (k === (sub === 'sheets')) n++;
    }
  }
  return n ? String(n) : '';
}

/* The archives open now, in the help's order, and the ones still to come
   from archive.org. */
function openArchives() {
  return sortedArchives().filter(e => e.bytes).map(entry => ({ entry, arc: openedArchive(entry) })).filter(o => o.arc);
}
function unfetchedNote(what) {
  const left = sortedArchives().filter(e => !e.bytes && e.remote);
  if (!left.length) return '';
  return `<p class="note">${what} from the ${plural(openArchives().length, 'open archive')}. ${left.length} more ${left.length === 1 ? 'is' : 'are'} still to come from archive.org. <a data-fetchall>Fetch them</a> (about 100 MB in all).</p>`;
}
function wireFetchAll(view) {
  const a = view.querySelector('[data-fetchall]');
  if (a) a.addEventListener('click', () => {
    a.outerHTML = '<span>fetching…</span>';
    const left = sortedArchives().filter(e => !e.bytes && e.remote);
    left.reduce((p, e) => p.then(() => ensureBytes(e)), Promise.resolve()).then(() => { if (tabOfHash()) route(); });
  });
}

/* ---- Scenario --------------------------------------------------------------- */

const SCENARIO_PANES = {
  places(view, item) {
    if (item) return roomPage(view, item);
    let html = '<h1>Places</h1><p class="sub">Every place on the journey, with what kind of place it is, the routes it is on, and its archive.</p>'
      + '<div class="wide"><table class="plain"><tr><th>place</th><th>what</th><th>route</th><th>archive</th><th></th></tr>';
    for (const p of ZB_PLACES) {
      const routes = zbPlaceRoutes(p.key).map(r => ZB_ROUTES[r.route].name);
      html += `<tr><td><a href="#scenario/places/${p.key}">${esc(p.name)}</a></td><td class="note">${esc(p.kind)}</td><td class="note">${esc(zbWordsOr([...new Set(routes)], 'and'))}</td>`
        + `<td>${ARCHIVES.has(p.key) ? `<a href="#${p.key}">${p.key}</a>` : p.key}</td>`
        + `<td>${journeyAvailable() ? `<a href="#place=${p.key}">Map</a>` : ''}${ZB_PUZZLES.has(p.key) ? ` · <a href="#solve=${p.key}">Taken apart</a>` : ''}${p.key === 'TOWN' ? ' · <a href="#town">Full view</a>' : ''}</td></tr>`;
    }
    view.innerHTML = html + '</table></div>';
  },

  puzzles(view) {
    let html = '<h1>Puzzles</h1><p class="sub">The twelve puzzles with the rules the program deals for each level and the chances each one gives.</p>';
    for (const [key, P] of ZB_PUZZLES) {
      const place = ZB_PLACE_BY_KEY.get(key);
      html += `<details class="sec"><summary><b>${esc(place.name)}</b> <span class="note">${esc(key)}</span></summary>`
        + `<p>${esc(P.about)}</p>`
        + P.levels.map((l, i) => `<p><b>Level ${i + 1}, ${esc(ZB_LEVELS[i])}.</b> ${esc(l.rule)} <span class="note">${esc(l.chances)}</span></p>`).join('')
        + `<p class="note">${journeyAvailable() ? `<a href="#place=${key}">Map</a> · ` : ''}<a href="#solve=${key}">Taken apart</a> · <a href="#${key}">Archive</a></p></details>`;
    }
    view.innerHTML = html;
  },

  snoids(view) {
    const z = ARCHIVES.get('ZOOMBINI'), zarc = z && z.bytes ? openedArchive(z) : null;
    let html = '<h1>Snoids</h1><p class="sub">Snoid is Brøderbund’s word for a character built from five parts. The parts are from a sprite sheet. Their moves are in scripts.</p>';
    // The scripts of each snoid, from every open archive.
    const scripts = {};
    for (const { entry, arc } of openArchives()) for (const { id } of arc.list('SCRS')) {
      let s;
      try { s = parseScript(arc.get('SCRS', id), 'SCRS'); } catch (e) { continue; }
      const kind = ZB_SNOID_KIND_OF_LAYOUT[s.layout];
      if (kind) ((scripts[kind] ||= {})[entry.name] ||= []).push(id);
    }
    for (const [kind, K] of Object.entries(ZB_SNOID_KINDS)) {
      const by = scripts[kind] || {}, n = Object.values(by).reduce((a, l) => a + l.length, 0);
      html += `<h2 class="h">${esc(K.name[0].toUpperCase() + K.name.slice(1))}</h2>`
        + `<p class="note"><a href="#${K.archive}/tBMP/${K.sheet}">tBMP ${K.sheet}</a> in ${K.archive}. Its registration points are in <a href="#${K.archive}/REGS/${K.regs}">REGS ${K.regs}</a>–${K.regs + 1}. `
        + (n ? `It is in ${plural(n, 'script')}.` : kind === 'small' ? 'It is in no script. The band waiting at Hotel Dimensia is drawn as this kind of snoid.' : 'Its scripts are in archives that are not open.') + '</p>';
      if (kind === 'zoombini' || kind === 'fleen') html += `<div class="traits" data-kind="${kind}"></div>`;
      for (const [arch, ids] of Object.entries(by)) html += `<div class="ids"><span class="note">${arch}</span>${ids.map(id => `<a href="#${arch}/SCRS/${id}">${id}</a>`).join('')}</div>`;
    }
    view.innerHTML = html + unfetchedNote('Scripts');
    wireFetchAll(view);
    // A Zoombini's twenty traits, each as it wears it, from its sheet.
    if (zarc) {
      const sheet = zbSnoidSheet(zarc), pal = paletteFor(z, zarc, 1 << 30).pal, box = view.querySelector('.traits[data-kind="zoombini"]');
      if (box) for (const kind of ZB_TRAIT_KINDS) {
        const row = document.createElement('div');
        row.className = 'trow';
        row.innerHTML = `<span class="note">${kind}</span>`;
        for (let v = 1; v <= 5; v++) {
          const c = indexedCanvas(zbTraitImage(sheet, kind, v), pal, true);
          c.title = ZB_TRAIT_SHORT[kind][v - 1];
          row.appendChild(c);
        }
        box.appendChild(row);
      }
    }
  },

  characters(view) {
    let html = '<h1>Characters</h1><p class="sub">The puzzles’ characters other than the Zoombinis and the Fleens. Each one is whole in feature scripts on a separate sprite sheet. The names of the moments are ScummVM’s names for the scripts.</p>';
    for (const C of ZB_CHARACTERS) {
      const place = ZB_PLACE_BY_KEY.get(C.archive), open = ARCHIVES.has(C.archive);
      html += `<h2 class="h">${esc(C.name)}</h2><p>${esc(C.about)} <span class="note">${place ? esc(place.name) + ' · ' : ''}`
        + `<a href="#${C.archive}/tBMP/${C.sheet}">tBMP ${C.sheet}</a> in ${C.archive}${open ? '' : ' (not open)'}</span></p>`;
      // the moments in the order of their first script, each with its scripts
      const by = new Map();
      for (const { id, label } of zbCharacterIds(C)) (by.get(label) || by.set(label, []).get(label)).push(id);
      for (const [label, ids] of by) {
        html += `<div class="ids"><span class="note">${esc(label)}</span>${ids.map(id => `<a href="#${C.archive}/SCRB/${id}" data-play="${C.archive} ${id}">${id}</a>`).join('')}</div>`;
      }
      html += `<div class="charPlay" data-arch="${C.archive}"></div>`;
    }
    view.innerHTML = html;
    // a script chosen plays under its character, one at a time (the
    // player's controls have fixed ids), and Data has the script itself
    view.addEventListener('click', async e => {
      const a = e.target.closest('a[data-play]');
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      const [name, sid] = a.dataset.play.split(' '), id = +sid;
      for (const b of view.querySelectorAll('.charPlay')) b.innerHTML = '';
      for (const b of view.querySelectorAll('a.on')) b.classList.remove('on');
      a.classList.add('on');
      let into = a.parentNode;
      while (!into.classList.contains('charPlay')) into = into.nextElementSibling;
      const entry = ARCHIVES.get(name);
      if (!entry) { into.innerHTML = `<p class="note">${name} is not open.</p>`; return; }
      into.innerHTML = '<p class="note">Loading…</p>';
      const arc = openedArchive(await ensureBytes(entry));
      if (!a.classList.contains('on')) return;
      if (!arc || !arc.has('SCRB', id)) { into.innerHTML = `<p class="note">${esc(entry.error || 'The script is not in the archive.')}</p>`; return; }
      const who = zbCharacterScript(name, id);
      into.innerHTML = `<p class="note">SCRB ${id}${who ? ', ' + esc(who.label) : ''}. <a href="#${name}/SCRB/${id}">Data</a></p><div></div>`;
      // a character's scripts cue its voice, so here the sound is on from the start
      FEATURE_PICK.sound = true;
      featurePlayer(entry, arc, id, parseScript(arc.get('SCRB', id), 'SCRB'), into.lastChild);
    });
  },

  town(view) {
    view.innerHTML = '<h1>The town</h1><p class="sub">Zoombiniville is where the band ends up. It has houses for the Zoombinis who have arrived and a reward building for each route crossed at each level.</p>'
      + `<p>${ARCHIVES.has('TOWN') ? '<a class="btn" href="#town">Full view</a> ' : ''}${journeyAvailable() ? '<a href="#place=TOWN">Map</a> · ' : ''}<a href="#TOWN">Archive</a></p>`;
  },
};

/* ---- cross-references -------------------------------------------------------- */

/* The references among the open archives (zb-xref.js), worked out again
   with each new archive; a sheet's registration points an archive at a
   time, as its resources are viewed. */
let XREF = null, XREF_SIG = '', SITE_READS = null;
const XREF_PAIRS = new WeakMap();
function siteXref() {
  const open = openArchives(), sig = open.map(o => o.entry.name).join();
  if (sig !== XREF_SIG) { XREF = zbXref(new Map(open.map(o => [o.entry.name, o.arc])), { pairs: false }); XREF_SIG = sig; }
  if (!SITE_READS) SITE_READS = zbSiteReads();
  return XREF;
}
function xrefLink(key) {
  const [name, tag, id] = key.split('/');
  return `<a href="#${key}">${name === parseHash().archive ? '' : name + ' '}${tag} ${id}</a>`;
}
/* A resource's references, for the foot of its view. */
function xrefHtml(entry, arc, tag, id) {
  let x;
  try { x = siteXref(); } catch (e) { return `<p class="bad">Its references could not be worked out (${esc(e.message)}).</p>`; }
  const key = zbXrefKey(entry.name, tag, id), out = (x.out.get(key) || []).slice(), back = (x.back.get(key) || []).slice();
  if (tag === 'tBMP' || tag === 'REGS') {
    if (!XREF_PAIRS.has(arc)) XREF_PAIRS.set(arc, zbXrefSheetRegs(arc));
    for (const { sheet, regs } of XREF_PAIRS.get(arc)) {
      if (tag === 'tBMP' && sheet === id) out.push({ key: zbXrefKey(entry.name, 'REGS', regs), why: 'its registration points' });
      if (tag === 'REGS' && (regs === id || regs + 1 === id)) back.push({ key: zbXrefKey(entry.name, 'tBMP', sheet), why: 'the registration points of' });
    }
  }
  const reads = SITE_READS.filter(r => r.key === key);
  if (!out.length && !back.length && !reads.length) return '';
  const group = (list, max = 40) => {
    const by = new Map();
    for (const r of list) { if (!by.has(r.why)) by.set(r.why, []); by.get(r.why).push(r.key); }
    return [...by].map(([why, keys]) => `<p><span class="note">${esc(why)}</span> ${keys.slice(0, max).map(xrefLink).join(', ')}${keys.length > max ? ` and ${keys.length - max} more` : ''}</p>`).join('');
  };
  return '<div class="xref"><h2>References</h2>'
    + (out.length ? group(out) : '')
    + (back.length ? '<p class="note">From:</p>' + group(back) : '')
    + (reads.length ? `<p><span class="note">read by</span> ${[...new Map(reads.map(r => [r.by, r])).values()].map(r => `<a href="${r.href}">${esc(r.by)}</a>`).join(', ')}</p>` : '')
    + '</div>';
}

/* ---- search ------------------------------------------------------------------- */

let SEARCH_DOCS = null, SEARCH_SIG = '';
function searchOfHash() {
  const m = /^#search=(.*)$/.exec(location.hash);
  return m ? decodeURIComponent(m[1]) : null;
}
function renderSearch(q) {
  $('q').value = q;
  $('crumbs').innerHTML = `<span>Search</span>`;
  const open = openArchives(), sig = open.map(o => o.entry.name).join();
  if (sig !== SEARCH_SIG) { SEARCH_DOCS = zbSearchDocs(new Map(open.map(o => [o.entry.name, o.arc]))); SEARCH_SIG = sig; }
  const { hits, total } = zbSearch(SEARCH_DOCS, q);
  const kinds = [['place', 'Places'], ['puzzle', 'Puzzles'], ['text', 'Text'], ['resource', 'Resources']];
  $('side').innerHTML = '<h2>Search</h2>' + kinds.map(([k, n]) => `<div class="arc" data-kind="${k}"><span class="name">${n}</span><span class="place">${hits.filter(h => h.doc.kind === k).length || ''}</span></div>`).join('');
  const view = $('view');
  view.scrollTop = 0;
  let html = `<h1>“${esc(q)}”</h1><p class="sub">${total ? plural(total, 'match', 'matches') + (total > hits.length ? ` (the first ${hits.length} shown)` : '') : 'Matches: 0'}</p>` + unfetchedNote('Searched');
  for (const [k, n] of kinds) {
    const list = hits.filter(h => h.doc.kind === k);
    if (!list.length) continue;
    html += `<h2 class="h" id="hits-${k}">${n}</h2><ul class="hits">` + list.map(h => `<li><a href="${h.doc.href}">${esc(h.doc.title)}</a>${h.line ? `<span class="line">${esc(h.line)}</span>` : ''}</li>`).join('') + '</ul>';
  }
  view.innerHTML = html;
  wireFetchAll(view);
  for (const el of $('side').querySelectorAll('[data-kind]')) el.addEventListener('click', () => { const t = $('hits-' + el.dataset.kind); if (t) t.scrollIntoView(); });
}
$('find').addEventListener('submit', e => {
  e.preventDefault();
  const q = $('q').value.trim();
  if (q) location.hash = '#search=' + encodeURIComponent(q);
});

/* ---- the side list on a phone ------------------------------------------------ */

/* On a narrow screen the side list folds into one row (#sideToggle) with
   the name of the entry picked, and a tap on the row opens the list over
   the page. A tap on an entry or a link in it folds the list again. */
(() => {
  const app = $('app'), side = $('side'), toggle = $('sideToggle');
  const label = () => {
    const on = side.querySelector('.arc.on .name') || side.querySelector('.arc.on');
    toggle.textContent = on ? on.textContent.trim() : 'Contents';
  };
  new MutationObserver(label).observe(side, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  label();
  const fold = open => { app.classList.toggle('sideOpen', open); toggle.setAttribute('aria-expanded', open); };
  toggle.addEventListener('click', () => fold(!app.classList.contains('sideOpen')));
  side.addEventListener('click', e => { if (e.target.closest('a,.arc,button')) fold(false); });
  window.addEventListener('hashchange', () => fold(false));
})();
