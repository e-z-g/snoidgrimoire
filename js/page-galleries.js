/* page-galleries.js -- Components: what is in the archives, by kind, across
   every archive open. Each item links to its resource in Data, where it is
   shown whole, played or saved.
   =========================================================================
   The page's script: DOM here. LOAD ORDER: after page-tabs.js. */

const ZB_GALLERY_TAGS = {
  pictures: ['tBMP'], sheets: ['tBMP'], sounds: ['\0SND'], music: ['tMID'], text: ['STRL'],
  palettes: ['SHPL', 'tPAL'], cursors: ['CURS'], scripts: ['SCRS', 'SCRB'], walks: ['NODE'],
};
const GALLERY_SHEET = new Map();   // 'FLEENS 4000' -> true for a sheet of sprites

/* Whether a tBMP is a sheet, worked out the first time and then looked up. */
function gallerySheet(name, arc, id) {
  const k = `${name} ${id}`;
  if (!GALLERY_SHEET.has(k)) GALLERY_SHEET.set(k, !!tbmpFrameOffsets(arc.get('tBMP', id)));
  return GALLERY_SHEET.get(k);
}

/* Cards that draw their picture when they come into sight. */
function galleryCards(view, cards, draw) {
  const grid = document.createElement('div');
  grid.className = 'cards';
  const seen = new IntersectionObserver(es => {
    for (const e of es) {
      if (!e.isIntersecting) continue;
      seen.unobserve(e.target);
      try { draw(e.target._card, e.target.querySelector('.pic')); } catch (err) { e.target.querySelector('.pic').textContent = err.message; }
    }
  }, { rootMargin: '300px' });
  for (const card of cards) {
    const a = document.createElement('a');
    a.className = 'card';
    a.href = card.href;
    a.innerHTML = `<div class="pic"></div><div class="cap">${card.cap}</div>`;
    a._card = card;
    grid.appendChild(a);
    seen.observe(a);
  }
  view.appendChild(grid);
}
/* A canvas no bigger than w × h, the pixels square. */
function galleryThumb(frame, pal, transparent, w = 160, h = 120) {
  const c = indexedCanvas(frame, pal, transparent);
  const s = Math.min(1, w / Math.max(1, frame.width), h / Math.max(1, frame.height));
  c.style.width = Math.max(1, Math.round(frame.width * s)) + 'px';
  c.style.height = Math.max(1, Math.round(frame.height * s)) + 'px';
  return c;
}

function galleryHead(view, title, sub, what) {
  const key = Object.keys(ZB_GALLERIES).find(k => tabsNow().components.subs.some(s => s[0] === k && s[1] === title));
  view.innerHTML = `<h1>${title}</h1><p class="sub">${sub}</p>` + unfetchedNote(what)
    + (GALLERY_FILES[key] ? '<div class="tools"><button id="saveall">Save all as .zip</button></div>' : '');
  wireFetchAll(view);
  const b = view.querySelector('#saveall');
  if (b) b.addEventListener('click', () => gallerySaveAll(key, b));
}

/* A whole gallery for the visitor to save, as in grimoire: every item of the archives
   open as the file of its view's Save button (PNG, WAV, .mid, text), in one zip, a
   folder an archive. Each gallery's files, made one at a time. */
const GALLERY_FILES = {
  async *pictures() {
    for (const { entry, arc } of openArchives()) for (const { id } of arc.list('tBMP')) {
      if (gallerySheet(entry.name, arc, id)) continue;
      const f = decodeTbmp(arc.get('tBMP', id));
      yield { name: `${entry.name}/${entry.name.toLowerCase()}-tbmp-${id}.png`, bytes: await encodeIndexedPNG(f.width, f.height, f.pixels, paletteFor(entry, arc, id).pal, null) };
    }
  },
  async *sheets() {
    for (const { entry, arc } of openArchives()) for (const { id } of arc.list('tBMP')) {
      if (!gallerySheet(entry.name, arc, id)) continue;
      const d = decodeBitmapResource(arc.get('tBMP', id)), pal = paletteFor(entry, arc, id).pal;
      for (let i = 0; i < d.frames.length; i++) {
        const f = d.frames[i];
        if (f.width && f.height) yield { name: `${entry.name}/${entry.name.toLowerCase()}-tbmp-${id}/frame-${String(i).padStart(4, '0')}.png`, bytes: await encodeIndexedPNG(f.width, f.height, f.pixels, pal, 0) };
      }
    }
  },
  async *sounds() {
    for (const { entry, arc } of openArchives()) for (const { id } of arc.list('\0SND')) {
      const w = parseMohawkWave(arc.get('\0SND', id));
      yield { name: `${entry.name}/${entry.name.toLowerCase()}-snd-${id}.wav`, bytes: wavFromPcmBytes(w.samples, w.rate, w.bits, w.channels) };
    }
  },
  async *music() {
    for (const { entry, arc } of openArchives()) for (const { id } of arc.list('tMID'))
      yield { name: `${entry.name}/${entry.name.toLowerCase()}-tmid-${id}.mid`, bytes: parseMohawkMidi(arc.get('tMID', id)).file };
  },
  async *text() {
    for (const { entry, arc } of openArchives()) for (const { id } of arc.list('STRL'))
      yield { name: `${entry.name}/${entry.name.toLowerCase()}-strl-${id}.txt`, bytes: new TextEncoder().encode(parseStringList(arc.get('STRL', id)).join('\n') + '\n') };
  },
};
/* What could not be made is listed in the zip, not left out in silence. */
async function gallerySaveAll(key, button) {
  const files = [], failed = [], label = button.textContent;
  button.disabled = true;
  let last = 0;
  const it = GALLERY_FILES[key]()[Symbol.asyncIterator]();
  for (;;) {
    let r;
    try { r = await it.next(); } catch (e) { failed.push(e.message); break; }
    if (r.done) break;
    files.push({ name: `${key}/${r.value.name}`, bytes: r.value.bytes });
    if (Date.now() - last > 100) { button.textContent = `${files.length} made…`; await new Promise(res => setTimeout(res, 0)); last = Date.now(); }
  }
  if (failed.length) files.push({ name: `${key}/NOT-SAVED.txt`, bytes: new TextEncoder().encode('Not saved:\n' + failed.join('\n') + '\n') });
  if (files.length) dlBlob(buildZip(files), `zoombinis-${key}.zip`);
  button.textContent = failed.length ? `Stopped at ${failed[0]} after ${files.length - 1} files` : label;
  button.disabled = false;
}

/* A ZOOMBINI sound in a Zoombini's voice: which kind of thing, for which hair and
   nose (zbSnoidSound, run backwards), or null. */
function galleryVoice(id) {
  if (id < 100 || id > 499) return null;
  const kind = id < 425 ? Math.floor((id - 100) / 25) : [15, 14, 13][Math.floor((id - 425) / 25)];
  const r = (id - 100) % 25, hair = ZB_SNOID_VOICE_HAIR.indexOf(r - r % 5) + 1, nose = r % 5 + 1;
  return `a Zoombini’s voice of kind ${kind} for ${ZB_TRAIT_SHORT.hair[hair - 1].toLowerCase()} hair and a ${ZB_TRAIT_SHORT.nose[nose - 1].toLowerCase()} nose`;
}

/* The pictures of some archives, as cards. */
function galleryPictureCards(into, archives) {
  const cards = [];
  for (const { entry, arc } of archives) for (const { id } of arc.list('tBMP'))
    if (!gallerySheet(entry.name, arc, id)) cards.push({ entry, arc, id, href: link(entry.name, 'tBMP', id), cap: `${entry.name} <b>${id}</b>` });
  galleryCards(into, cards, (c, pic) => {
    const f = decodeTbmp(c.arc.get('tBMP', c.id));
    pic.appendChild(galleryThumb(f, paletteFor(c.entry, c.arc, c.id).pal, false));
    pic.nextSibling.innerHTML += ` <span class="note">${f.width} × ${f.height}</span>`;
  });
}
/* Their sprite sheets, each by its first sprite. */
function gallerySheetCards(into, archives) {
  const cards = [];
  for (const { entry, arc } of archives) for (const { id } of arc.list('tBMP'))
    if (gallerySheet(entry.name, arc, id)) cards.push({ entry, arc, id, href: link(entry.name, 'tBMP', id), cap: `${entry.name} <b>${id}</b>` });
  galleryCards(into, cards, (c, pic) => {
    const d = decodeBitmapResource(c.arc.get('tBMP', c.id));
    const f = d.frames.find(x => x.width && x.height) || d.frames[0];
    pic.appendChild(galleryThumb(f, paletteFor(c.entry, c.arc, c.id).pal, true));
    pic.nextSibling.innerHTML += ` <span class="note">${plural(d.frames.length, 'sprite')}</span>`;
  });
}
/* An archive's sounds as a table (only `ids` where given), and the listener for its play buttons. */
function gallerySoundTable(entry, arc, ids = null) {
  const cues = galleryCues(arc);
  let html = '<table class="plain">';
  for (const { id } of arc.list('\0SND')) {
    if (ids && !ids.includes(id)) continue;
    let secs = '';
    try { const w = parseMohawkWave(arc.get('\0SND', id)); secs = (w.sampleCount / w.rate).toFixed(2) + ' s'; } catch (e) { secs = '?'; }
    const by = cues.get(id) || [], voice = entry.name === 'ZOOMBINI' ? galleryVoice(id) : null;
    html += `<tr><td><button class="play" data-arc="${entry.name}" data-id="${id}" title="Play">▶</button></td><td><a href="${link(entry.name, '\0SND', id)}">${id}</a></td><td class="num secs">${secs}</td>`
      + `<td class="note">${voice ? esc(voice) : by.length ? 'cued by ' + by.slice(0, 4).map(c => `<a href="${link(entry.name, c.tag, c.id)}">${c.tag} ${c.id}</a>`).join(', ') + (by.length > 4 ? ` and ${by.length - 4} more` : '') : ''}</td></tr>`;
  }
  return html + '</table>';
}
function gallerySoundWire(into) {
  into.addEventListener('click', e => {
    const b = e.target.closest('button.play');
    if (b) snoidPlaySound(b.dataset.arc, +b.dataset.id);
  });
}

const ZB_GALLERIES = {
  pictures(view) {
    galleryHead(view, 'Pictures', 'Every picture that is not a sprite sheet. These include rooms, backgrounds, and the map.', 'Pictures');
    galleryPictureCards(view, openArchives());
  },

  sheets(view) {
    galleryHead(view, 'Sprite sheets', 'Every sprite sheet. Each is shown by its first sprite. These include the snoids’ parts, the puzzles’ pieces, and the buttons.', 'Sheets');
    gallerySheetCards(view, openArchives());
  },

  sounds(view) {
    galleryHead(view, 'Sounds', 'Every sound by archive. Each one shows its length and the scripts that cue it. For ZOOMBINI’s voices it also shows which Zoombini is speaking.', 'Sounds');
    let html = '';
    for (const { entry, arc } of openArchives()) {
      const list = arc.list('\0SND');
      if (!list.length) continue;
      html += `<details class="sec"><summary><b>${entry.name}</b> <span class="note">${esc(placeOf(entry.name))} · ${plural(list.length, 'sound')}</span></summary>${gallerySoundTable(entry, arc)}</details>`;
    }
    view.insertAdjacentHTML('beforeend', html);
    gallerySoundWire(view);
  },

  music(view) {
    galleryHead(view, 'Music', 'Every tune in the Windows version (MIDIMPC) and the Mac version (MIDIMAC). You can save each one as a MIDI file or play it through QuickTime’s instruments as a Mac did.', 'Tunes');
    let html = '<table class="plain"><tr><th>archive</th><th>tune</th><th>bytes</th><th></th></tr>';
    for (const { entry, arc } of openArchives()) for (const r of arc.list('tMID'))
      html += `<tr><td>${entry.name}</td><td><a href="${link(entry.name, 'tMID', r.id)}">${r.id}</a></td><td class="num">${fmtBytes(r.size)}</td><td class="tune" data-arc="${entry.name}" data-id="${r.id}"></td></tr>`;
    // The 2001 release has no MIDI. Its MUSIC has one recording, of Zoombini
    // Isle's tune, which the Sounds gallery lists with the other sounds. Its
    // program's requests are for every tune, but that one is the only one played (its queue function
    // at 0x4588d0 drops every music id but 30001).
    const notes = [];
    if (ARCHIVES.has('MUSIC')) notes.push(`The 2001 release has no tunes as MIDI. It plays one tune, a recording of Zoombini Isle’s, <a href="${link('MUSIC', '\0SND', 30001)}">MUSIC 30001</a>, and no music in the four puzzles that have tunes here.`);
    if (!ARCHIVES.has('MIDIMAC')) notes.push('There are no Mac tunes because no MIDIMAC.MHK is open. The game’s CD has it.');
    view.insertAdjacentHTML('beforeend', notes.map(n => `<p class="note">${n}</p>`).join('') + html + '</table>');
    for (const td of view.querySelectorAll('td.tune')) { const entry = ARCHIVES.get(td.dataset.arc); tunePlayer(entry, openedArchive(entry), +td.dataset.id, td); }
  },

  text(view) {
    galleryHead(view, 'Text', 'Every string list. These include the help for each place at each level and the credits.', 'Text');
    let html = '';
    for (const { entry, arc } of openArchives()) for (const { id } of arc.list('STRL')) {
      const lines = parseStringList(arc.get('STRL', id));
      const help = entry.name === 'ZOOMBINI' ? Object.entries(ZB_ARCHIVES).find(([, a]) => a.help && id >= a.help && id < a.help + 80 && (id - a.help) % 20 === 0) : null;
      const what = help ? `help for ${ZB_ARCHIVES[help[0]].place}${id >= 1700 ? ' at level ' + ((id - help[1].help) / 20 + 1) : ''}` : id === 2900 && entry.name === 'ZOOMBINI' ? 'the credits' : plural(lines.length, 'string');
      html += `<details class="sec"><summary><a href="${link(entry.name, 'STRL', id)}">${entry.name} ${id}</a> <span class="note">${esc(what)}</span></summary><div class="strings"><p>${esc(lines.join('\n'))}</p></div></details>`;
    }
    view.insertAdjacentHTML('beforeend', html);
  },

  palettes(view) {
    galleryHead(view, 'Palettes', 'Every palette and its colors in order.', 'Palettes');
    let html = `<div class="tools">${colorsControl()}</div>${colorsNote()}`;
    for (const { entry, arc } of openArchives()) for (const tag of ['SHPL', 'tPAL']) for (const { id } of arc.list(tag)) {
      const p = parsePaletteResource(arc.get(tag, id), tag);
      const shown = shownPalette(Array.from({ length: 256 }, (_, i) => i >= p.start && i < p.start + p.colors.length ? p.colors[i - p.start] : null));
      html += `<div class="palrow"><a href="${link(entry.name, tag, id)}">${entry.name} ${tagLabel(tag)} ${id}</a><span class="strip">`
        + p.colors.map((c, i) => { const s = shown[p.start + i] || c; return `<i style="background:rgb(${s[0]},${s[1]},${s[2]})"></i>`; }).join('') + '</span></div>';
    }
    view.insertAdjacentHTML('beforeend', html);
    wireColorsControl();
  },

  cursors(view) {
    galleryHead(view, 'Cursors', 'Every cursor.', 'Cursors');
    const cards = [];
    for (const { entry, arc } of openArchives()) for (const { id } of arc.list('CURS')) cards.push({ entry, arc, id, href: link(entry.name, 'CURS', id), cap: `${entry.name} <b>${id}</b>` });
    galleryCards(view, cards, (c, pic) => {
      const cur = parseCursor(c.arc.get('CURS', c.id)), px = new Uint8Array(256);
      for (let i = 0; i < 256; i++) px[i] = cur.image[i] ? 1 : cur.mask[i] ? 2 : 0;   // black the image, white the mask around it
      const pal = zbPalette(null); pal[1] = [0, 0, 0]; pal[2] = [255, 255, 255];
      const cv = galleryThumb({ width: 16, height: 16, pixels: px }, pal, true, 64, 64);
      cv.style.width = cv.style.height = '64px';
      pic.appendChild(cv);
    });
  },

  scripts(view) {
    galleryHead(view, 'Scripts', 'Every animation script. An SCRS script is a snoid’s. Its layer order shows which kind of snoid. An SCRB script is for anything else that moves.', 'Scripts');
    let html = '';
    for (const { entry, arc } of openArchives()) {
      const s = arc.list('SCRS'), b = arc.list('SCRB');
      if (!s.length && !b.length) continue;
      const kinds = {};
      for (const { id } of s) { try { const k = ZB_SNOID_KIND_OF_LAYOUT[parseScript(arc.get('SCRS', id), 'SCRS').layout] || 'table'; kinds[k] = (kinds[k] || 0) + 1; } catch (e) { /* counted nowhere */ } }
      html += `<details class="sec"><summary><b>${entry.name}</b> <span class="note">${s.length ? plural(s.length, 'snoid script') + ' (' + Object.entries(kinds).map(([k, n]) => `${n} ${k}`).join(', ') + ')' : ''}${s.length && b.length ? ', ' : ''}${b.length ? plural(b.length, 'feature script') : ''}</span></summary>`
        + (s.length ? `<div class="ids"><span class="note">SCRS</span>${s.map(r => `<a href="${link(entry.name, 'SCRS', r.id)}">${r.id}</a>`).join('')}</div>` : '')
        + (b.length ? `<div class="ids"><span class="note">SCRB</span>${b.map(r => `<a href="${link(entry.name, 'SCRB', r.id)}">${r.id}</a>`).join('')}</div>` : '') + '</details>';
    }
    view.insertAdjacentHTML('beforeend', html);
  },

  walks(view) {
    galleryHead(view, 'Walks', 'The waypoints and paths that the Zoombinis walk along. They are in nine archives.', 'Walks');
    let html = '<table class="plain"><tr><th>archive</th><th>place</th><th>waypoints</th><th>paths</th></tr>';
    for (const { entry, arc } of openArchives()) for (const { id } of arc.list('NODE')) {
      const nodes = parseWalkNodes(arc.get('NODE', id)), paths = arc.has('PATH', id) ? parseWalkPaths(arc.get('PATH', id), nodes.length) : [];
      html += `<tr><td><a href="${link(entry.name, 'NODE', id)}">${entry.name} ${id}</a></td><td class="note">${esc(placeOf(entry.name))}</td><td class="num">${nodes.length}</td><td class="num">${paths.length}</td></tr>`;
    }
    view.insertAdjacentHTML('beforeend', html + '</table>');
  },
};

/* The scripts in an archive that cue each of its sounds, worked out the first time and then looked up. */
const GALLERY_CUES = new WeakMap();
function galleryCues(arc) {
  if (!GALLERY_CUES.has(arc)) {
    const m = new Map();
    for (const tag of ['SCRS', 'SCRB']) for (const r of arc.list(tag)) {
      let s;
      try { s = parseScript(arc.get(tag, r.id), tag); } catch (e) { continue; }
      for (const id of new Set(s.frames.map(f => f.sound).filter(x => x > 0))) {
        if (!m.has(id)) m.set(id, []);
        m.get(id).push({ tag, id: r.id });
      }
    }
    GALLERY_CUES.set(arc, m);
  }
  return GALLERY_CUES.get(arc);
}
