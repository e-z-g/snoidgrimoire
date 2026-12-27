/* zb-feature.js -- a feature script (SCRB) drawn: which sheet its shapes
   are sprites of, and where each tick puts them.
   =========================================================================
   Needs zb-script.js, zb-bitmap.js. The DOM is not used.

   A SCRB's records are a shape, x and y, a tick to a frame (zb-script.js).
   Nothing in the file is a link to the sheet that the shapes number: that
   link is in the program's code for the place. What the disc shows instead is a rule of the
   numbering, which the extraction project's animate.py draws by
   (render_scrb: the sheet is the script's number with its last two digits
   dropped) and which this widens: THE SHEET IS THE LAST ONE NUMBERED AT OR
   BELOW THE SCRIPT. Over the disc's 1,796 feature scripts, 1,789 draw
   something. For 1,590 the two rules name the same sheet. For 192 (HOTEL
   101xx, LILLY 101xx, NET 91xx, ZOOMBINI 1-18) there is no sheet at the
   hundred and the one below is tBMP 10000, 10000, 9000 and 1. For seven a
   sheet lies between the hundred and the script, numbered as the first of
   them and plainly theirs: CAVES SCRB 9025-9028 use shapes 4, 3, 2 and
   1 of tBMP 9025's four, FERRY SCRB 1450-1452 shapes 2, 3 and 1 of tBMP
   1450's three, where by animate.py's rule they are tBMP 9000 and 1400. No
   script anywhere is for a shape outside its sheet (HOTEL's 101xx reach shape
   40 of 40), and every one's sprites land on the room. That is the
   evidence: nobody has read the rule out of the program, and
   utilities/feature_check.mjs checks it over the whole disc.

   A shape is one-based (shape n is the sheet's frame n - 1) and is drawn
   with its registration point at the record's x and y, which are the
   room's: animate.py's reading, and ScummVM's for a snoid's parts. */

/* The sheets of an archive: [{ id, frames }], ascending, counted the first time and then looked up. */
const ZB_FEATURE_SHEETS = new WeakMap();
function zbFeatureSheets(arc) {
  if (!ZB_FEATURE_SHEETS.has(arc)) {
    const out = [];
    for (const { id } of arc.list('tBMP')) {
      const offs = tbmpFrameOffsets(arc.get('tBMP', id));
      if (offs) out.push({ id, frames: offs.offsets.length });
    }
    ZB_FEATURE_SHEETS.set(arc, out.sort((a, b) => a.id - b.id));
  }
  return ZB_FEATURE_SHEETS.get(arc);
}
/* The sheet of a feature script: { id, frames }, or null for a script that
   is empty or whose highest shape is in no sheet at or below it. */
function zbFeatureSheet(arc, scriptId, script) {
  let max = 0;
  for (const f of script.frames) for (const r of f.records) if (r.shape > max) max = r.shape;
  if (!max) return null;
  let found = null;
  for (const s of zbFeatureSheets(arc)) if (s.id <= scriptId) found = s;
  return found && found.frames >= max ? found : null;
}
/* Each tick's sprites where they go: [[{ shape, x, y, width, height }]], x
   and y the top left in the room, and the box round all of them
   ({ x0, y0, x1, y1 }, null when nothing is drawn). `frames` are the
   sheet's, `regs` its registration points ({ xs, ys }, one-based) or null. */
/* The ticks of a feature script as in the program (zbtools' matching
   decompilation of ZOOMBI32.EXE, runViewScript, features.cpp:463-510).
   Each tick it reads at most 24 records. A tick that begins on the
   frame's closing word draws nothing new and leaves the last picture up
   (held), though the word's event and sound still come. In a frame of
   exactly 24 records, the closing word is on the next tick, which is
   then such a tick; the tick count still wraps at the header's frame
   count, so the script falls a tick behind and its last frame never plays
   (FERRY SCRB 1517, 1518, 1519, 1523, 1524, 1527 and 1529 and LILLY
   10169 on the disc). Returns [{ records, event, end, sound, held }],
   frameCount long. */
function zbFeatureTicks(script) {
  const out = [];
  for (const f of script.frames) {
    if (f.records.length > 24) throw new Error(`a frame of ${f.records.length} records, more than the program's limit of 24`);
    if (f.records.length === 24) {
      out.push({ records: f.records, event: 0, end: null, sound: null, held: false });
      out.push({ records: [], event: f.event, end: f.end, sound: f.sound, held: true });
    } else out.push({ ...f, held: !f.records.length });
  }
  return out.slice(0, script.frameCount);
}

/* Each tick's sprites as drawn ({ ticks, box, played }, played being
   zbFeatureTicks'): a held tick shows the last picture again. The program
   draws a tick's records only up to the first of shape 0 or past its
   sheet (drawCels, features.cpp:196). Here those are skipped and the
   rest are drawn, so that the ferry's rafts show: FERRY SCRB 1510-1529 begin with
   shape 0, and the ferry reads them as data. */
function zbFeaturePlaced(script, frames, regs) {
  let box = null, last = [];
  const played = zbFeatureTicks(script);
  const ticks = played.map(t => t.held ? last : (last = t.records.filter(r => r.shape > 0 && r.shape <= frames.length).map(r => {
    const fr = frames[r.shape - 1], x = r.x - (regs ? regs.xs[r.shape] : 0), y = r.y - (regs ? regs.ys[r.shape] : 0);
    if (fr.width && fr.height) {
      box = box || { x0: x, y0: y, x1: x + fr.width, y1: y + fr.height };
      box.x0 = Math.min(box.x0, x); box.y0 = Math.min(box.y0, y);
      box.x1 = Math.max(box.x1, x + fr.width); box.y1 = Math.max(box.y1, y + fr.height);
    }
    return { shape: r.shape, x, y, width: fr.width, height: fr.height };
  })));
  return { ticks, box, played };
}
