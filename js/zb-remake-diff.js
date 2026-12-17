/* zb-remake-diff.js -- a comparison of the 2015 remake's builds, with
   every asset of the Resources folder and every scene, build by build.
   =========================================================================

   A build is its Unity files, each read as a SerializedFile (zb-unity.js),
   and its catalog, from globalgamemanagers: the scenes in build order
   (BuildSettings, class 141) and each Resources path with its file and
   object (ResourceManager's m_Container, class 147). The comparison needs
   only the files' headers and those two objects, so the builds at an
   address are compared from their indexes (zb-range.js) and two more
   reads a build.

   An asset is a Resources path and a class, since a texture and the
   sprite cut from it are at one path. For each build it is the object's
   file, path id and size in bytes, or nothing. A row is "absent" where it
   is missing from a build. Otherwise it is "same" or "differs" by its
   fields where every build's fields are read (`keys`), and otherwise by
   its size. A size alone is a poor measure. The path of a build's stream
   file is in each sound, and that name is different in each build, so
   1,079 sounds alike in every field are of different sizes (17 December
   2026). zbRemakeFieldsKey's string is without what is particular to a
   build: the stream file's path and offset, and the path ids in
   references. In the page the objects read for their fields are those
   under ZB_REMAKE_FIELDS_MAX bytes, since the .swf text assets are 18 MB
   in each build and the Android build's textures are 502 MB with their
   pixels. A scene is the file level<n> for the scene's place in the build
   order, with its objects counted and their bytes summed.

   The page's script is page-remake-builds.js. `builds` in check_all
   compares the catalogs and sizes with UnityPy's. */

/* The catalog of a build's open files: { scenes, byObject, byFile,
   container }. `entries` maps a file's name to { name, sf }, and
   readObject(entry, obj) is a promise of the object's fields. */
async function zbRemakeCatalogOf(entries, readObject) {
  const cat = { scenes: [], byObject: new Map(), byFile: new Map(), container: [] };
  const gg = entries.get('globalgamemanagers');
  if (gg && gg.sf) for (const o of gg.sf.objects) {
    if (o.classId !== 141 && o.classId !== 147) continue;
    let v;
    try { v = await readObject(gg, o); } catch (e) { continue; }
    if (o.classId === 141) cat.scenes = v.scenes || [];
    else for (const [p, ptr] of v.m_Container || []) {
      const file = ptr.m_FileID ? zbUnitySideName(gg.sf.externals[ptr.m_FileID - 1]) : gg.name;
      cat.byObject.set(file + '/' + ptr.m_PathID, p);
      if (!cat.byFile.has(file)) cat.byFile.set(file, p);
      cat.container.push([p, file, ptr.m_PathID]);
    }
  }
  return cat;
}

const ZB_REMAKE_FIELDS_MAX = 65536;

/* An object's fields as a string to compare across builds: JSON with
   byte arrays as their length and an FNV-1a hash, and without the stream
   file's path and offset (Texture2D's m_StreamData, AudioClip's
   m_Resource) or a reference's file and path id. */
function zbRemakeFieldsKey(v) {
  const fnv = b => { let h = 0x811c9dc5; for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 0x01000193); return (h >>> 0).toString(16); };
  return JSON.stringify(v, (k, x) => {
    if (k === 'path' || k === 'offset' || k === 'm_Source' || k === 'm_Offset' || k === 'm_FileID' || k === 'm_PathID') return undefined;
    if (x instanceof Uint8Array) return `${x.length}:${fnv(x)}`;
    if (ArrayBuffer.isView(x)) return `${x.length}:${fnv(new Uint8Array(x.buffer, x.byteOffset, x.byteLength))}`;
    return typeof x === 'bigint' ? String(x) : x;
  });
}

/* The comparison of `builds`, each { name, entries, catalog }: the
   builds' names, the assets and the scenes, each with a cell a build and
   a status, and the count of each status among the assets. `keys`, where
   given, has a Map a build from file + '/' + path id to
   zbRemakeFieldsKey's string. */
function zbRemakeBuildsDiff(builds, keys) {
  const assets = new Map(), order = [];
  builds.forEach((b, i) => {
    const seen = new Map();
    for (const [p, file, pathId] of b.catalog.container) {
      const e = b.entries.get(file), obj = e && e.sf && e.sf.objects.find(o => o.pathId === pathId);
      const cls = obj ? obj.classId : -1;
      // Where a path names more than one object of a class, the nth is paired with the nth.
      const k0 = p + '\t' + cls, n = seen.get(k0) || 0;
      seen.set(k0, n + 1);
      const key = k0 + '\t' + n;
      if (!assets.has(key)) { assets.set(key, { path: p, cls, cells: builds.map(() => null) }); order.push(key); }
      const fields = keys && keys[i] ? keys[i].get(file + '/' + pathId) : undefined;
      assets.get(key).cells[i] = { file, pathId, size: obj ? obj.size : null, fields };
    }
  });
  const status = cells => cells.some(c => !c) ? 'absent' : new Set(cells.map(c => c.size)).size > 1 ? 'differs' : 'same';
  const rows = order.map(k => assets.get(k)).sort((a, b) => a.path.localeCompare(b.path) || a.cls - b.cls);
  for (const r of rows) {
    r.by = !r.cells.some(c => !c) && r.cells.every(c => c.fields !== undefined) ? 'fields' : 'size';
    r.status = r.by === 'fields' ? (new Set(r.cells.map(c => c.fields)).size > 1 ? 'differs' : 'same') : status(r.cells);
  }
  const scenePaths = [];
  for (const b of builds) for (const p of b.catalog.scenes) if (!scenePaths.includes(p)) scenePaths.push(p);
  const scenes = scenePaths.map(p => {
    const cells = builds.map(b => {
      const n = b.catalog.scenes.indexOf(p), e = n >= 0 && b.entries.get('level' + n);
      return e && e.sf ? { file: 'level' + n, objects: e.sf.objects.length, size: e.sf.objects.reduce((t, o) => t + o.size, 0) } : null;
    });
    return { path: p, cells, status: status(cells) };
  });
  const counts = { same: 0, differs: 0, absent: 0 };
  for (const r of rows) counts[r.status]++;
  return { names: builds.map(b => b.name), assets: rows, scenes, counts };
}

/* An object's fields in a few words, for a row read in each build: a
   texture's format and size, a sound's rate, channels and length, a text
   asset's length, a sprite's size. Anything else is its byte count. */
function zbRemakeObjectSummary(classId, v, bytes) {
  if (classId === 28) return `${ZB_UNITY_TEXTURE_FORMATS[v.m_TextureFormat] || 'format ' + v.m_TextureFormat}, ${v.m_Width} × ${v.m_Height}`;
  if (classId === 83) return `${v.m_Frequency} Hz, ${v.m_Channels === 1 ? 'mono' : v.m_Channels + ' channels'}, ${(+v.m_Length).toFixed(2)} s`;
  if (classId === 49) return `${(v.m_Script && v.m_Script.length) || 0} bytes of text`;
  if (classId === 213 && v.m_Rect) return `${Math.round(v.m_Rect.width)} × ${Math.round(v.m_Rect.height)}`;
  return `${bytes.length} bytes`;
}
