/* page-remake-builds.js -- #remake/@builds, the differences between the
   remake's builds at an address with an index of several builds.
   =========================================================================

   The open build is as open. Each other build is read from its index
   (zb-range.js): its Unity files' headers are in the index, and its
   catalog is two objects of its globalgamemanagers, read at the address
   (an APK's entry for the Android build). Each other build read stays in
   memory for the visit (REMAKE_OTHER_BUILDS). zb-remake-diff.js has the
   comparison. At first the rows are by size, from the headers alone.
   With "Compare the fields" the visitor reads every object under
   ZB_REMAKE_FIELDS_MAX bytes in each build, and those rows are then by
   their fields. A row's "Read" reads its object in every build and gives
   each one's fields in a few words and whether the bytes are the same.
   The page's script: DOM here. LOAD ORDER: after page-unity.js. */

const REMAKE_OTHER_BUILDS = new Map();   // address + path -> { name, entries, catalog }
let REMAKE_BUILDS_DIFF = null;           // { key, builds, keys, diff }

/* A build at the address that is not open: its Unity files from its
   index, and its catalog. */
async function remakeBuildRead(name, path) {
  const folder = REMAKE_ADDRESS + path;
  if (REMAKE_OTHER_BUILDS.has(folder)) return REMAKE_OTHER_BUILDS.get(folder);
  const res = await fetch(folder + ZB_ADDRESS_INDEX, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`no index at ${folder} (${res.status})`);
  const index = zbAddressIndexRead(new Uint8Array(await res.arrayBuffer()));
  let files = index.files.map(([p, size]) => zbRangeFileAt(folder + p.split('/').map(encodeURIComponent).join('/'), size, p.split('/').pop(), p));
  const apks = files.filter(f => /\.apk$/i.test(f.name));
  if (apks.length) files = await zbApkFiles(apks);
  const entries = new Map();
  for (const f of files) {
    const head = index.heads.get(f.name);
    if (!head || head.size !== f.size) continue;
    try { entries.set(f.name, { name: f.name, file: f, sf: zbUnityParse(head.bytes), names: null }); } catch (e) { /* no SerializedFile */ }
  }
  const build = { name, entries, catalog: await zbRemakeCatalogOf(entries, remakeObject) };
  REMAKE_OTHER_BUILDS.set(folder, build);
  return build;
}

/* One object's bytes and fields in a build. */
async function remakeBuildObject(build, file, pathId) {
  const entry = build.entries.get(file), obj = entry && entry.sf.objects.find(o => o.pathId === pathId);
  if (!obj) throw new Error(`${file} is not open`);
  const at = entry.sf.dataOffset + obj.start, bytes = await remakeSlice(entry.file, at, at + obj.size);
  return { obj, bytes, v: zbUnityRead(entry.sf, obj, bytes) };
}

/* The fields of every object under ZB_REMAKE_FIELDS_MAX bytes in each
   build, six reads at a time, as zbRemakeBuildsDiff's `keys`. */
async function remakeBuildsFields(builds, diff, progress) {
  const keys = builds.map(() => new Map()), jobs = [];
  for (const a of diff.assets) {
    if (a.status === 'absent' || a.cells.some(c => c.size == null || c.size > ZB_REMAKE_FIELDS_MAX)) continue;
    a.cells.forEach((c, b) => jobs.push([b, c]));
  }
  let next = 0, done = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const [b, c] = jobs[next++];
      try { keys[b].set(c.file + '/' + c.pathId, zbRemakeFieldsKey((await remakeBuildObject(builds[b], c.file, c.pathId)).v)); } catch (e) { /* stays by size */ }
      if (++done % 100 === 0) progress(done, jobs.length);
    }
  };
  await Promise.all([1, 2, 3, 4, 5, 6].map(worker));
  return keys;
}

async function renderRemakeBuilds(view, seq) {
  const list = REMAKE_BUILDS.list;
  if (list.length < 2) {
    view.innerHTML = '<h1>Differences between builds</h1><p class="note">One build is open. The differences are shown for a web address whose index lists several builds (the start page’s address field).</p>';
    return;
  }
  const key = REMAKE_ADDRESS + '\n' + list.map(b => b[1]).join('\n');
  if (!REMAKE_BUILDS_DIFF || REMAKE_BUILDS_DIFF.key !== key) {
    view.innerHTML = '<h1>Differences between builds</h1><p class="working">Reading each build’s index and catalog…</p>';
    const builds = [];
    for (const [name, path] of list) {
      if (path === REMAKE_BUILDS.open) builds.push({ name, entries: REMAKE_FILES, catalog: await remakeCatalog() });
      else builds.push(await remakeBuildRead(name, path));
      if (seq !== REMAKE_SEQ) return;
    }
    REMAKE_BUILDS_DIFF = { key, builds, keys: null, diff: zbRemakeBuildsDiff(builds) };
  }
  const { diff, builds, keys } = REMAKE_BUILDS_DIFF;
  const open = list.findIndex(b => b[1] === REMAKE_BUILDS.open);
  const sceneName = p => p.split('/').pop().replace(/\.unity$/, '');
  const names = diff.names.map(esc).join(' · ');
  const byFields = diff.assets.filter(a => a.by === 'fields').length;
  let html = `<h1>Differences between builds</h1><p class="sub">The builds are ${names}. Each scene and each asset of the Resources folder has its size in bytes in each build. A size is that of the object in its Unity file. The pixels or samples in a .resS or .resource file beside it are not in that size. The open build’s cells are links. A row’s “Read” reads its object in every build.</p>`;
  html += `<h2 class="h">Scenes</h2><table class="plain build-scenes"><thead><tr><th>Scene</th>${diff.names.map(n => `<th>${esc(n)}</th>`).join('')}<th></th></tr></thead><tbody>`
    + diff.scenes.map(s => `<tr class="${s.status}"><td>${esc(sceneName(s.path))}</td>${s.cells.map((c, i) => `<td class="num">${c ? `${i === open ? `<a href="${remakeLink(c.file)}">` : ''}${c.objects.toLocaleString()} objects (${c.size.toLocaleString()} bytes)${i === open ? '</a>' : ''}` : '—'}</td>`).join('')}<td class="status">${s.status === 'same' ? 'same size' : s.status === 'differs' ? 'size differs' : 'absent'}</td></tr>`).join('')
    + '</tbody></table>';
  const c = diff.counts;
  const classes = [...new Set(diff.assets.map(a => a.cls))].sort((a, b) => a - b);
  html += `<h2 class="h">Resources</h2><p>${plural(diff.assets.length, 'asset')}. ${c.same.toLocaleString()} are the same in every build, ${c.differs.toLocaleString()} differ, and ${c.absent.toLocaleString()} are absent from a build. `
    + (keys ? `${byFields.toLocaleString()} are compared by their fields. The stream file’s path and offset and the path ids in references are left out of that. The rest are over ${ZB_REMAKE_FIELDS_MAX / 1024} kB and compared by size.</p>`
      : `These are by size. The name of a build’s stream file is part of a sound’s size. So sounds alike in every field are often of different sizes. Every object under ${ZB_REMAKE_FIELDS_MAX / 1024} kB in each build is read for its fields with this button.</p><div class="tools"><button class="btn" id="buildsFields">Compare the fields</button> <span id="buildsFieldsNote" class="note"></span></div>`)
    + `<div class="tools"><label>Show <select id="buildsStatus"><option value="">every asset</option><option value="differs">differs</option><option value="absent">absent from a build</option><option value="same">same</option></select></label> <label>Class <select id="buildsClass"><option value="">any</option>${classes.map(k => `<option value="${k}">${esc(zbUnityClassName(k))}</option>`).join('')}</select></label></div>`
    + `<table class="plain builds" data-counts='${JSON.stringify(c)}' data-by="${keys ? 'fields' : 'size'}"><thead><tr><th>Path</th><th>Class</th>${diff.names.map(n => `<th>${esc(n)}</th>`).join('')}<th></th></tr></thead><tbody></tbody></table>`;
  view.innerHTML = html;
  const tbody = view.querySelector('table.builds tbody'), status = $('buildsStatus'), cls = $('buildsClass');
  const draw = () => {
    const rows = diff.assets.map((a, i) => [a, i]).filter(([a]) => (!status.value || a.status === status.value) && (!cls.value || a.cls === +cls.value));
    tbody.innerHTML = rows.map(([a, i]) => `<tr class="${a.status}" data-row="${i}"><td>${esc(a.path)}</td><td>${esc(zbUnityClassName(a.cls))}</td>${a.cells.map((cell, b) => `<td class="num">${cell ? `${b === open ? `<a href="${remakeLink(cell.file, cell.pathId)}">` : ''}${cell.size == null ? '?' : cell.size.toLocaleString()}${b === open ? '</a>' : ''}` : '—'}</td>`).join('')}<td class="status">${a.status}${a.status === 'absent' ? '' : ` <span class="note">by ${a.by}</span>`} <a data-read="${i}">Read</a></td></tr>`).join('');
  };
  status.addEventListener('change', draw);
  cls.addEventListener('change', draw);
  draw();
  const fieldsBtn = $('buildsFields');
  if (fieldsBtn) fieldsBtn.addEventListener('click', async () => {
    fieldsBtn.disabled = true;
    const note = $('buildsFieldsNote');
    try {
      const k = await remakeBuildsFields(builds, diff, (n, of) => { note.textContent = `Read ${n.toLocaleString()} of ${of.toLocaleString()} objects…`; });
      REMAKE_BUILDS_DIFF.keys = k;
      REMAKE_BUILDS_DIFF.diff = zbRemakeBuildsDiff(builds, k);
      if (seq === REMAKE_SEQ) renderRemakeBuilds(view, seq);
    } catch (err) { note.textContent = `The fields are unread (${err.message}).`; fieldsBtn.disabled = false; }
  });
  tbody.addEventListener('click', async e => {
    const btn = e.target.closest('[data-read]');
    if (!btn) return;
    const i = +btn.dataset.read, a = diff.assets[i], tr = btn.closest('tr');
    if (tr.nextElementSibling && tr.nextElementSibling.classList.contains('read')) { tr.nextElementSibling.remove(); return; }
    const out = document.createElement('tr');
    out.className = 'read';
    out.innerHTML = `<td colspan="${diff.names.length + 3}" class="working">Reading…</td>`;
    tr.after(out);
    const parts = [], hashes = [];
    for (const [b, cell] of a.cells.entries()) {
      if (!cell) { parts.push(`${esc(diff.names[b])}: absent`); continue; }
      try {
        const { bytes, v } = await remakeBuildObject(builds[b], cell.file, cell.pathId);
        hashes.push([...new Uint8Array(await crypto.subtle.digest('SHA-1', bytes))].map(x => x.toString(16).padStart(2, '0')).join(''));
        parts.push(`${esc(diff.names[b])}: ${esc(zbRemakeObjectSummary(a.cls, v, bytes))}`);
      } catch (err) { parts.push(`${esc(diff.names[b])}: unread (${esc(err.message)})`); }
    }
    const same = hashes.length > 1 && new Set(hashes).size === 1;
    out.innerHTML = `<td colspan="${diff.names.length + 3}">${parts.join(' · ')}. ${hashes.length < 2 ? '' : same ? 'The objects’ bytes are the same in every build read.' : `The objects’ bytes differ (${new Set(hashes).size} versions).`}</td>`;
  });
}
