/* page-compare-rows.js -- Both: Scenario and Components with the 1996 game
   and the 2015 remake in rows, a row for each thing the two games share.
   =========================================================================
   A row is one place, puzzle, level, tune or snoid, with the 1996 game's on
   the left and the remake's on the right, on a phone too. The two columns'
   names stay at the top as the visitor scrolls. In a long pane each row is a
   fold, and both sides are filled the first time it is open.

   A thing of the remake is in a place's row by its name. The scene files are
   level<n> and sharedassets<n>.assets for scene n, and the Resources folders,
   the tunes and the textures are named after the scenes (zbRowOfRemake). The
   1996 archives are one a place. What matches no place is in the rows for the
   map, for the Zoombinis and for the rest.

   A pane that is in only one game is as wide as the view.

   The page's script: DOM here. LOAD ORDER: after page-compare.js. */

/* The rows of a pane sorted by place: the places in the journey's order,
   then what is outside them. `arcs` are a row's 1996 archives. */
const ZB_ROW_OTHERS = [
  { key: 'map', title: 'The map and the ways between places', arcs: ['MAP', 'RODMAP', 'XFER'] },
  { key: 'snoids', title: 'The Zoombinis and what every place shares', arcs: ['ZOOMBINI'] },
  { key: 'rest', title: 'The rest', arcs: null },
];
function zbRowGroups() { return [...ZB_PLACES.map(p => ({ key: p.key, title: p.name, arcs: [p.key] })), ...ZB_ROW_OTHERS]; }
function zbRowArchives(group) {
  const named = new Set(zbRowGroups().flatMap(g => g.arcs || []));
  return openArchives().filter(({ entry }) => (group.arcs ? group.arcs.includes(entry.name) : !named.has(entry.name)));
}

/* The key of the row for a thing of the remake ({ entry, path, name }). */
function zbRowOfRemake(it) {
  const scene = /^(?:level|sharedassets)(\d+)(?:\.assets)?$/.exec(it.entry.name);
  if (scene && !it.path) {
    const p = zbPlaceOfScene(+scene[1]);
    return p ? p.key : /^Map/.test(remakeSceneTitle(+scene[1])) ? 'map' : 'rest';
  }
  const parts = (it.path || it.name || '').split('/').map(zbLetters);
  if (parts.some(w => /^(mapinterstitial|cutscenemaps|(map|wbu|ddf|mod|bbh)$)/.test(w))) return 'map';
  for (const p of ZB_PLACES) {
    const n = zbSceneOfPlace(p.key), names = [zbLetters(p.name), ...(n == null ? [] : [zbLetters(remakeSceneTitle(n))])];
    if (parts.some(s => names.some(w => (it.path ? s.startsWith(w) : s.includes(w))))) return p.key;
  }
  return parts.includes('zoombinis') || parts.includes('zmb') ? 'snoids' : 'rest';
}
/* A list of them by row. A texture outside Resources has its name in the
   object alone, so those of resources.assets are read first. */
async function zbRowsOfRemake(list) {
  const by = new Map();
  await Promise.all(list.map(async it => {
    it.name = it.path ? it.path.split('/').pop() : null;
    if (!it.path && it.entry.name === 'resources.assets') it.name = await remakeObject(it.entry, it.obj).then(v => v.m_Name, () => null);
  }));
  for (const it of list) { const k = zbRowOfRemake(it); (by.get(k) || by.set(k, []).get(k)).push(it); }
  return by;
}

/* ---- the rows ---------------------------------------------------------------- */

/* One game's side of a row. `fill` is a function of the side's element, or
   text for a note, or null for nothing there. */
function zbRowFill(cell, edition, fill) {
  const bad = err => { cell.insertAdjacentHTML('beforeend', `<p class="bad">This could not be shown (${esc(err.message)}).</p>`); console.error(err); };
  if (typeof fill !== 'function') { cell.innerHTML = `<p class="note">${fill || 'None'}</p>`; return null; }
  ZB_EDITION_HELD = edition;
  try {
    const done = fill(cell);
    return done && done.catch ? done.catch(bad) : null;
  } catch (err) { bad(err); return null; } finally { ZB_EDITION_HELD = null; }
}
function zbPair(into, left, right, title = '') {
  if (title) into.insertAdjacentHTML('beforeend', `<div class="pair-title">${title}</div>`);
  const row = document.createElement('div');
  row.className = 'pair';
  row.innerHTML = '<section></section><section></section>';
  into.appendChild(row);
  const [a, b] = row.children;
  return { row, a, b, done: Promise.all([zbRowFill(a, '1996', left), zbRowFill(b, '2015', right)]) };
}
/* A row that folds, with a short note for each side while it is shut. `body`
   is a function of the element for its rows, called the first time it opens. */
function zbFold(into, title, notes, body, open = false) {
  const d = document.createElement('details');
  d.className = 'sec';
  d.innerHTML = `<summary><b>${title}</b><span class="pair note"><span>${esc(notes[0] || 'none')}</span><span>${esc(notes[1] || 'none')}</span></span></summary>`;
  into.appendChild(d);
  let filled = false;
  const fill = () => { if (d.open && !filled) { filled = true; body(d); } };
  d.addEventListener('toggle', fill);
  if (open) { d.open = true; fill(); }
  return d;
}

/* The pane for an address with Both on. */
async function zbCompareTab(view, t) {
  await remakeCatalog();
  const has = T => T.subs.some(s => s[0] === t.sub), in96 = has(ZB_TABS[t.tab]), in15 = has(ZB_REMAKE_TABS[t.tab]);
  if (!in96 || !in15) {
    const e = in96 ? '1996' : '2015', panes = in96 ? (t.tab === 'scenario' ? SCENARIO_PANES : ZB_GALLERIES) : (t.tab === 'scenario' ? REMAKE_SCENARIO_PANES : REMAKE_GALLERIES);
    view.innerHTML = `<p class="note">Only the ${in96 ? '1996 game' : 'remake'} has this pane.</p><div></div>`;
    await zbRowFill(view.lastChild, e, el => panes[t.sub](el));
    return;
  }
  view.innerHTML = '<div class="compare"><div class="pair heads"><span>The 1996 game</span><span>The 2015 remake</span></div></div>';
  await ZB_COMPARE_ROWS[t.sub](view.firstChild, t.item);
}

/* The parts of a pane already drawn in `cell`: what is before its first h2,
   and then each h2's part, as { title, nodes }. */
function zbPaneParts(cell) {
  const parts = [{ title: '', nodes: [] }];
  for (const n of [...cell.childNodes].flatMap(n => (n.id === 'snoidBox' ? [...n.children].flatMap(s => [...s.childNodes]) : [n]))) {
    if (n.nodeName === 'H2') parts.push({ title: n.textContent, nodes: [] });
    else parts[parts.length - 1].nodes.push(n);
  }
  return parts;
}

/* The remake's hints, by the letters of the place's name: an object with
   level1en to level4en and the same in Spanish. */
let ZB_REMAKE_HINTS = null;
async function zbRemakeHints() {
  if (ZB_REMAKE_HINTS) return ZB_REMAKE_HINTS;
  const at = remakeAtPath('main/hints', 49), out = new Map();
  if (at) for (const h of JSON.parse(new TextDecoder().decode((await remakeObject(at.entry, at.obj)).m_Script))) out.set(zbLetters(h.module), h);
  return (ZB_REMAKE_HINTS = out);
}
/* Text of the remake with its italic and bold tags kept. */
const zbUnityText = text => esc(text).replace(/&lt;(\/?[ib])&gt;/g, '<$1>');
/* The 1996 help and the remake's hint for a place, a row a level. */
async function zbHelpRows(into, key) {
  const a = ZB_ARCHIVES[key], z = openArchives().find(o => o.entry.name === 'ZOOMBINI'), place = zbLetters(ZB_PLACE_BY_KEY.get(key).name);
  const hint = [...await zbRemakeHints()].find(([w]) => place.includes(w)), lines = el => text => { el.insertAdjacentHTML('beforeend', `<div class="strings"><p>${zbUnityText(text)}</p></div>`); };
  const rows = [0, 1, 2, 3].map(k => {
    const id = a.help + 20 * k, found = z && z.arc.has('STRL', id);
    return [found ? parseStringList(z.arc.get('STRL', id)).join('\n') : '', hint ? hint[1][`level${k + 1}en`] || '' : '', found ? ` <a class="note" href="${link('ZOOMBINI', 'STRL', id)}">STRL ${id}</a>` : ''];
  });
  // A place with one text for every level has one row.
  const same = rows.slice(1).every(r => (!r[0] || r[0] === rows[0][0]) && r[1] === rows[0][1]);
  for (const [k, [help, tip, from]] of (same ? rows.slice(0, 1) : rows).entries())
    zbPair(into, help ? el => lines(el)(help) : z ? null : 'The help is in ZOOMBINI. That archive is not open.', tip ? el => lines(el)(tip) : null, (same ? 'Every level' : `Level ${k + 1}, ${esc(ZB_LEVELS[k])}`) + from);
}

/* A place's rows of a gallery: a fold each, with the two sides' counts. */
async function zbPlaceFolds(into, { list, count96, unit96, fill96, count15, fill15, open }) {
  const by = await zbRowsOfRemake(list);
  for (const g of zbRowGroups()) {
    const arcs = zbRowArchives(g), items = by.get(g.key) || [], n = arcs.reduce((s, o) => s + count96(o), 0);
    if (!n && !items.length) continue;
    zbFold(into, esc(g.title), [n ? plural(n, unit96) : '', items.length ? count15(items) : ''],
      d => zbPair(d, n ? el => fill96(el, arcs) : null, items.length ? el => fill15(el, items) : null), open);
  }
}
const zbSheetsIn = sheets => ({ entry, arc }) => arc.list('tBMP').filter(({ id }) => gallerySheet(entry.name, arc, id) === sheets).length;
/* The two galleries' headings, with the 1996 game's button to save all. */
function zbGalleryHeads(into, title, key, sub15) {
  into.insertAdjacentHTML('afterbegin', `<h1>${title}</h1>`);
  return zbPair(into, el => { galleryHead(el, title, '', title); el.querySelector('h1').remove(); el.querySelector('p.sub').remove(); }, el => { el.innerHTML = `<p class="note">${sub15}</p>`; });
}

/* Sounds of the remake as rows, and sheets as atlases and sprites. */
function zbSwfSheets(el, items) {
  const swfs = items.filter(isRemakeSwf), atlases = remakeAll(28).filter(isRemakeAtlas), sprites = items.filter(it => it.obj.classId === 213);
  for (const it of swfs) {
    const dir = it.path.slice(0, it.path.lastIndexOf('/'));
    el.insertAdjacentHTML('beforeend', `<p><a href="${remakeLink(it.entry.name, it.obj.pathId)}">${esc(it.name)}</a></p>`);
    remakeAtlasCards(el, atlases.filter(a => a.path.startsWith(dir + '/')));
  }
  if (sprites.length) { el.insertAdjacentHTML('beforeend', '<p>Sprites</p>'); remakeSpriteCards(el, sprites); }
}

/* The 1996 game's tunes by place, the first of each place's four, one a
   level (doc/PROGRAM.md, "The Mac program's music"). */
const ZB_TUNES_1996 = { HOTEL: 30020, CAVES: 30025, SMOKE: 30030, MAZE2: 30035 };

const ZB_COMPARE_ROWS = {
  async places(into, item) {
    if (item != null) return zbComparePlace(into, item);
    into.insertAdjacentHTML('afterbegin', '<h1>Places</h1><p class="sub">Every place on the journey beside its scene in the remake. The scenes with no place in the 1996 game are last.</p>');
    const scene = n => el => {
      const e = REMAKE_FILES.get('level' + n), open = e && e.sf, name = esc(remakeSceneTitle(n));
      el.innerHTML = `<p>${open ? `<a href="#scenario/places/${n}" data-edition-link="2015">${name}</a>` : name}<br><span class="note">${open ? `<a href="${remakeLink(e.name)}">level${n}</a>, ${plural(e.sf.objects.length, 'object')}` : `level${n} is not open`}</span></p>`;
    };
    for (const p of ZB_PLACES) {
      const n = zbSceneOfPlace(p.key), routes = [...new Set(zbPlaceRoutes(p.key).map(r => ZB_ROUTES[r.route].name))];
      zbPair(into, el => {
        el.innerHTML = `<p><a href="#scenario/places/${p.key}" data-edition-link="1996">${esc(p.name)}</a><br><span class="note">${esc(p.kind[0].toUpperCase() + p.kind.slice(1))} on ${esc(zbWordsOr(routes, 'and'))}. ${ARCHIVES.has(p.key) ? `<a href="#${p.key}">${p.key}</a>` : p.key}`
          + `${journeyAvailable() ? ` · <a href="#place=${p.key}">Map</a>` : ''}${ZB_PUZZLES.has(p.key) ? ` · <a href="#solve=${p.key}">Taken apart</a>` : ''}${p.key === 'TOWN' ? ' · <a href="#town">Full view</a>' : ''}</span></p>`;
      }, n == null ? '<span class="differs-mark">Only in the 1996 game</span>' : scene(n));
    }
    REMAKE_CATALOG.scenes.forEach((s, n) => { if (!zbPlaceOfScene(n)) zbPair(into, '<span class="differs-mark">Only in the remake</span>', scene(n)); });
  },

  puzzles(into) {
    into.insertAdjacentHTML('afterbegin', '<h1>Puzzles</h1>');
    zbPair(into, 'The rules the program deals for each level and the chances each one gives.', 'The rules in the remake’s code and its stored data. Nobody has checked these readings against play. The trait values have the 1996 names.');
    for (const [key, P] of ZB_PUZZLES) {
      const R = ZB_REMAKE_PUZZLES[key], n = zbSceneOfPlace(key);
      const unlike = R && R.same ? [0, 1, 2, 3].filter(i => R.same[i][0] === false || R.same[i][1] === false).map(i => String(i + 1)) : [];
      const d = zbFold(into, esc(ZB_PLACE_BY_KEY.get(key).name), [key, R ? (unlike.length === 4 ? 'Every level differs' : unlike.length ? `Level ${zbWordsOr(unlike, 'and')} differ${unlike.length > 1 ? '' : 's'}` : 'Every level is the same') : ''], box => {
        const links = `<p class="note">${journeyAvailable() ? `<a href="#place=${key}">Map</a> · ` : ''}<a href="#solve=${key}">Taken apart</a> · <a href="#${key}">Archive</a></p>`;
        zbPair(box, el => { el.innerHTML = `<p>${esc(P.about)}</p>${links}`; }, R ? el => {
          el.innerHTML = (R.differs && R.differs.length ? `<p>${R.differs.map(esc).join(' ')}</p>` : '') + (n != null ? `<p class="note"><a href="#scenario/places/${n}" data-edition-link="2015">The scene</a></p>` : '');
        } : null);
        P.levels.forEach((l, i) => zbPair(box, el => { el.innerHTML = `<p>${esc(l.rule)}</p><p class="note">${esc(l.chances)}</p>`; },
          R ? el => { el.innerHTML = `<p>${R.levels[i].map(esc).join(' ')}</p><p class="note">${esc(R.chances[i])}</p>`; } : null,
          `Level ${i + 1}, ${esc(ZB_LEVELS[i])}${zbCompareLevelMark(key, i)}`));
        if (R && R.unread && R.unread.length) zbPair(box, '&nbsp;', R.unread.map(esc).join(' '));
      });
      d.dataset.puzzle = key;
    }
  },

  /* Each kind of snoid. The Zoombini on the left has the traits picked for
     the remake's on the right. */
  async snoids(into) {
    into.insertAdjacentHTML('afterbegin', '<h1>Snoids</h1>');
    const head = zbPair(into, el => SCENARIO_PANES.snoids(el), el => REMAKE_SCENARIO_PANES.snoids(el));
    head.row.classList.add('untitled');
    // The 1996 side is ready first, so its rows wait out of sight for the remake's.
    const left = zbPaneParts(head.a);
    for (const n of left.slice(1).flatMap(p => p.nodes)) n.remove();
    await head.done;
    const right = zbPaneParts(head.b), rows = [...new Set([...right, ...left].map(p => p.title).filter(Boolean))];
    for (const title of rows) {
      const p = left.find(q => q.title === title), q = right.find(r => r.title === title);
      const { a } = zbPair(into, p ? el => {
        const lists = p.nodes.filter(n => n.classList && n.classList.contains('ids'));
        el.append(...p.nodes.filter(n => !lists.includes(n)));
        if (!lists.length) return;
        const d = document.createElement('details');
        d.innerHTML = '<summary class="note">The scripts</summary>';
        d.append(...lists);
        el.appendChild(d);
      } : null, q ? el => { el.append(...q.nodes); } : null, esc(title));
      if (title === 'A Zoombini' && p && q) await zbSnoidBeside(a, a.nextSibling);
    }
  },

  async town(into) {
    into.insertAdjacentHTML('afterbegin', '<h1>The town</h1>');
    const { row, done } = zbPair(into, el => {
      SCENARIO_PANES.town(el);
      const home = ARCHIVES.get('TOWN'), arc = home && home.bytes ? openedArchive(home) : null;
      if (!arc) return;
      const pic = zbPlacePicture(arc, 'TOWN', 1), pal = paletteFor(home, arc, pic.palette).pal, c = document.createElement('canvas'), g = c.getContext('2d');
      c.width = 640; c.height = 480; c.className = 'px';
      for (const l of pic.layers) g.drawImage(indexedCanvas(decodeBitmapResource(arc.get('tBMP', l.id)).frames[l.frame], pal, false), l.x, l.y);
      el.appendChild(c);
    }, el => REMAKE_SCENARIO_PANES.town(el));
    row.classList.add('untitled');
    await done;
  },

  async pictures(into) {
    const list = remakeAll(28).filter(it => !isRemakeAtlas(it));
    zbGalleryHeads(into, 'Pictures', 'pictures', `${plural(list.length, 'texture')}. The atlases of the clips are under Sprite sheets.`);
    await zbPlaceFolds(into, { list, open: true, count96: zbSheetsIn(false), unit96: 'picture', fill96: galleryPictureCards, count15: l => plural(l.length, 'texture'), fill15: remakeTextureCards });
  },

  async sheets(into) {
    const swfs = remakeAll(49).filter(isRemakeSwf), sprites = remakeAll(213);
    zbGalleryHeads(into, 'Sprite sheets', 'sheets', `${plural(swfs.length, 'uniSWF file')} with their atlases. ${plural(sprites.length, 'sprite')} cut from textures.`);
    await zbPlaceFolds(into, { list: [...swfs, ...sprites], count96: zbSheetsIn(true), unit96: 'sheet', fill96: gallerySheetCards,
      count15: l => { const n = l.filter(isRemakeSwf).length, m = l.length - n; return [n && plural(n, 'uniSWF file'), m && plural(m, 'sprite')].filter(Boolean).join(' and '); }, fill15: zbSwfSheets });
  },

  async sounds(into) {
    const list = remakeAll(83).filter(it => !isRemakeMusic(it));
    zbGalleryHeads(into, 'Sounds', 'sounds', `${plural(list.length, 'sound')} besides the music.`);
    await zbPlaceFolds(into, { list, count96: ({ arc }) => arc.list('\0SND').length, unit96: 'sound', count15: l => plural(l.length, 'sound'), fill15: remakeSoundRows,
      fill96: zbSounds1996 });
  },

  async music(into) {
    const list = remakeAll(83).filter(isRemakeMusic), left = new Map();
    zbGalleryHeads(into, 'Music', 'music', `${plural(list.length, 'tune')}, all recordings. The 1996 game’s are MIDI.`);
    // A tune's name in the remake is the start of its place's name, "l" and the level.
    for (const it of list) {
      it.name = it.path.split('/').pop();
      const m = /^(.+?)l(\d)a?$/.exec(it.name);
      const p = m ? ZB_PLACES.find(q => { const n = zbSceneOfPlace(q.key); return n != null && zbLetters(remakeSceneTitle(n)).startsWith(m[1]); }) : /^zbville/.test(it.name) ? ZB_PLACE_BY_KEY.get('TOWN') : ZB_PLACES.find(q => zbLetters(q.name) === it.name);
      const k = p ? p.key + (m ? m[2] : '') : 'rest';
      (left.get(k) || left.set(k, []).get(k)).push(it);
    }
    const midi = openArchives().filter(({ arc }) => arc.list('tMID').length), used = new Set();
    const tunes = ids => {
      const found = midi.flatMap(({ entry, arc }) => ids.filter(id => arc.has('tMID', id)).map(id => ({ entry, arc, id })));
      for (const f of found) used.add(f.id);
      return found.length ? el => {
        for (const { entry, arc, id } of found) {
          const p = document.createElement('div');
          p.innerHTML = `<a href="${link(entry.name, 'tMID', id)}">${entry.name} ${id}</a> <span></span>`;
          el.appendChild(p);
          tunePlayer(entry, arc, id, p.lastChild);
        }
      } : null;
    };
    const take = k => { const l = left.get(k); left.delete(k); return l ? el => remakeSoundRows(el, l.sort((a, b) => a.name.localeCompare(b.name))) : null; };
    zbPair(into, tunes([30001]), take('PICKER'), 'Zoombini Isle');
    for (const [key, first] of Object.entries(ZB_TUNES_1996)) for (let k = 0; k < 4; k++) zbPair(into, tunes([first + k]), take(`${key}${k + 1}`), `${esc(ZB_PLACE_BY_KEY.get(key).name)}, level ${k + 1}`);
    const town = openArchives().filter(o => o.entry.name === 'TOWN');
    zbPair(into, town.length ? el => zbSounds1996(el, town, [3000, 3001, 3002, 3003]) : null, take('TOWN'), 'Zoombiniville');
    const others = [...new Set(midi.flatMap(({ arc }) => arc.list('tMID').map(r => r.id)))].filter(id => !used.has(id)), rest = [...left.values()].flat();
    zbPair(into, tunes(others), rest.length ? el => remakeSoundRows(el, rest) : null, 'The rest');
    await remakeNameTunes(into, list);
  },

  async text(into) {
    zbGalleryHeads(into, 'Text', 'text', 'The hints are for each place at each level. The credits and the other text assets are at the end.');
    for (const p of ZB_PLACES) zbFold(into, esc(p.name), ['The help', 'The hints'], d => zbHelpRows(d, p.key));
    const helps = new Set(ZB_PLACES.flatMap(p => [0, 20, 40, 60].map(k => ZB_ARCHIVES[p.key].help + k)));
    const lists = openArchives().flatMap(({ entry, arc }) => arc.list('STRL').map(({ id }) => ({ entry, arc, id }))).filter(s => s.entry.name !== 'ZOOMBINI' || !helps.has(s.id));
    const texts = remakeAll(49).filter(it => !isRemakeSwf(it) && it.path !== 'main/hints'), isCredits = s => s.entry.name === 'ZOOMBINI' && s.id === 2900;
    const strings = l => el => {
      el.innerHTML = l.map(({ entry, arc, id }) => `<p><a href="${link(entry.name, 'STRL', id)}">${entry.name} ${id}</a></p><div class="strings"><p>${esc(parseStringList(arc.get('STRL', id)).join('\n'))}</p></div>`).join('');
    };
    const credits = texts.find(it => it.path === 'main/credits');
    zbFold(into, 'The credits', ['ZOOMBINI 2900', credits ? 'main/credits' : ''], d => zbPair(d, strings(lists.filter(isCredits)), credits ? async el => {
      const all = JSON.parse(new TextDecoder().decode((await remakeObject(credits.entry, credits.obj)).m_Script));
      el.innerHTML = `<p><a href="${remakeLink(credits.entry.name, credits.obj.pathId)}">main/credits</a></p><div class="strings"><p>${all.map(c => [c.heading && `<b>${esc(c.heading)}</b>`, c.text && esc(c.text)].filter(Boolean).join('\n')).join('\n\n')}</p></div>`;
    } : null));
    const other = lists.filter(s => !isCredits(s)), more = texts.filter(it => it !== credits);
    zbFold(into, 'The rest', [other.length ? plural(other.length, 'string list') : '', more.length ? plural(more.length, 'text asset') : ''], d => zbPair(d, other.length ? strings(other) : null, more.length ? el => {
      el.innerHTML = '<div class="ids">' + more.map(it => `<a href="${remakeLink(it.entry.name, it.obj.pathId)}">${esc((it.path || String(it.obj.pathId)).split('/').pop())}</a>`).join('') + '</div>';
    } : null));
  },
};

/* The 1996 sounds of some archives, or those of `ids`. */
function zbSounds1996(el, archives, ids = null) {
  el.innerHTML = archives.map(({ entry, arc }) => (archives.length > 1 ? `<p class="note">${entry.name}</p>` : '') + gallerySoundTable(entry, arc, ids)).join('');
  gallerySoundWire(el);
}

/* The 1996 Zoombini with the traits picked for the remake's, drawn above
   the rest of its side and again after each pick. */
async function zbSnoidBeside(a, b) {
  const z = ARCHIVES.get('ZOOMBINI'), zarc = z && z.bytes ? openedArchive(z) : null, map = zarc && await zbTraitMap().catch(() => null);
  if (!map) return;
  const sheet = zbSnoidSheet(zarc), pal = paletteFor(z, zarc, 1 << 30).pal, box = document.createElement('div');
  box.className = 'snoid-beside';
  a.prepend(box);
  const draw = () => {
    const traits = Object.fromEntries(ZB_TRAIT_KINDS.map(t => { const s = b.querySelector(`[data-trait="${t}"]`); return [t, map[t][s ? +s.value : 0] + 1]; }));
    const c = indexedCanvas(zbZoombiniImage(sheet, traits), pal, true);
    c.className = 'px';
    c.style.width = `min(${4 * c.width}px, 90%)`;
    box.replaceChildren(c);
  };
  b.addEventListener('change', draw);
  draw();
}

/* One place in both games: the picture beside the scene, then what is in
   the picture, the sounds, the other pictures and the help. */
async function zbComparePlace(into, item) {
  const key = zbEdition() === '2015' ? (zbPlaceOfScene(+item) || {}).key : item, n = zbEdition() === '2015' ? +item : zbSceneOfPlace(item);
  const head = zbPair(into, key ? el => roomPage(el, key) : 'Only in the remake', n != null ? el => remakePlacePage(el, n) : 'Only in the 1996 game');
  const left = zbPaneParts(head.a);
  for (const n of left.slice(1).flatMap(p => p.nodes)) n.remove();
  for (const h of head.a.querySelectorAll('h2')) h.remove();
  await head.done;
  const right = zbPaneParts(head.b), part = (parts, title) => { const p = parts.find(q => q.title === title); return p && p.nodes.length ? el => { el.append(...p.nodes); } : null; };
  // The pictures start level with each other, and the 1996 picture's tools are under it.
  const rest = parts => { const i = parts[0].nodes.findIndex(q => q.nodeName === 'CANVAS' || (q.classList && q.classList.contains('tools'))); return i < 0 ? [] : parts[0].nodes.slice(i); };
  const l = rest(left), r = rest(right);
  if (l.length || r.length) zbPair(into, l.length ? el => { el.append(...l.filter(q => q.id === 'roomPic'), ...l.filter(q => q.id !== 'roomPic')); } : null, r.length ? el => { el.append(...r); } : null);
  const kept = { drawn: [part(left, 'Feature scripts'), part(right, 'What it draws')], snoid: part(left, 'Snoid scripts'), sounds: part(left, 'Sounds') };
  // The rows below have the rest of both pages, by these titles.
  for (const n of right.slice(1).flatMap(p => p.nodes)) n.remove();
  for (const h of head.b.querySelectorAll('h2')) h.remove();
  const row = (title, notes, a, b, open = false) => { if (a || b) zbFold(into, title, notes, d => zbPair(d, a, b), open); };
  row('What is drawn', [key ? 'Feature scripts' : '', n != null ? 'The scene’s objects' : ''], ...kept.drawn);
  const of = async list => (key ? (await zbRowsOfRemake(list)).get(key) || [] : []);
  const pictures = await of(remakeAll(28).filter(it => !isRemakeAtlas(it))), sounds = await of(remakeAll(83).filter(it => !isRemakeMusic(it))), home = key && openArchives().filter(o => o.entry.name === key);
  const many = (n, what) => (n ? plural(n, what) : ''), in96 = f => (home || []).reduce((s, o) => s + f(o), 0);
  row('Pictures', [many(in96(zbSheetsIn(false)), 'picture'), many(pictures.length, 'texture')], home && home.length ? el => galleryPictureCards(el, home) : null, pictures.length ? el => remakeTextureCards(el, pictures) : null, true);
  row('Snoid scripts', ['The Zoombinis’ moves', ''], kept.snoid, null);
  row('Sounds', [many(in96(o => o.arc.list('\0SND').length), 'sound'), many(sounds.length, 'sound')], kept.sounds, sounds.length ? el => remakeSoundRows(el, sounds) : null);
  if (key) { into.insertAdjacentHTML('beforeend', '<h2 class="h">The help and the hints</h2>'); await zbHelpRows(into, key); }
}

/* A place's link in Both picks its game first, since a place's address is
   its archive in one game and its scene's number in the other. */
document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a[data-edition-link]');
  if (a) localStorage.setItem('snoidgrimoire-edition', a.dataset.editionLink);
}, true);
