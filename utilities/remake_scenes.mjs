// Every scene of a remake build, drawn as the screenshot pane draws it
// (remakeRasterScene, in plain code), each saved as a PNG, for the
// screenshot reader to be fitted against. The build is served as an
// address (range_server.mjs), as for the page.
//
//   node utilities/remake_scenes.mjs APP OUT [n ...]
//
// APP is the build's app folder (the one its index was made from); OUT is a
// folder for level<n>.png, 768 high, and small/level<n>.png, 144 high, the
// pane's size for finding the scene.
import fs from 'node:fs';
import path from 'node:path';
import { writePng } from './png.mjs';
import { site } from './load.mjs';
import { serve, loadPage, pageErrors } from './browser.mjs';
import { rangeServer } from './range_server.mjs';

const [APP, OUT, ...only] = process.argv.slice(2);
if (!APP || !OUT) { console.log('node utilities/remake_scenes.mjs APP OUT [n ...]'); process.exit(1); }
const S = site();
const paths = (function walk(dir, rel = '') {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(d => d.isDirectory() ? walk(path.join(dir, d.name), rel + d.name + '/') : S.zbAddressIndexWants(rel + d.name) ? [rel + d.name] : []);
})(APP);
const index = await S.zbAddressIndexBuild(await Promise.all(paths.map(async p => ({ path: p, file: new File([await fs.openAsBlob(path.join(APP, p))], path.basename(p)) }))));
const remote = await rangeServer(S, APP, paths, index);
fs.mkdirSync(OUT, { recursive: true });
const srv = await serve();
const r = await loadPage(srv.base + 'index.html', 'typeof remakeOpenAddress === "function" && document.readyState === "complete"', 120000, {
  device: { width: 1600, height: 1000, scale: 1 },
  then: async ({ evaluate }) => {
    await evaluate(`(async () => { await remakeOpenAddress(${JSON.stringify(remote.base)}); document.getElementById('start').hidden = true; document.getElementById('views').hidden = false; })()`);
    const count = await evaluate('(async () => { await remakeCatalog(); return REMAKE_CATALOG.scenes.length; })()');
    const wanted = only.length ? only.map(Number) : [...Array(count).keys()];
    fs.mkdirSync(path.join(OUT, 'small'), { recursive: true });
    for (const n of wanted) {
      const t = Date.now();
      // Each scene as the screenshot pane draws it (remakeRasterScene), at
      // 768 high and at the pane's 144 high for finding the scene.
      for (const [H, file] of [[768, `level${n}.png`], [144, `small/level${n}.png`]]) {
        const img = await evaluate(`(async () => {
          const entry = REMAKE_FILES.get('level${n}');
          if (!entry || !entry.sf) return null;
          const p = await remakeRasterScene(await remakeScene(entry.name), ${H});
          let s = '';
          for (let i = 0; i < p.rgba.length; i += 0x8000) s += String.fromCharCode(...p.rgba.subarray(i, i + 0x8000));
          return { width: p.width, height: p.height, data: btoa(s), missed: p.missed };
        })()`);
        if (!img) { console.log(`level${n}: not drawn`); break; }
        fs.writeFileSync(path.join(OUT, file), writePng(Buffer.from(img.data, 'base64'), img.width, img.height));
        if (H === 768) console.log(`level${n}: ${Date.now() - t} ms, ${img.missed.sprites} sprites and ${img.missed.clips} clips left out`);
      }
    }
  },
});
for (const l of pageErrors(r.console)) console.log('page:', l.text);
console.log(`${remote.sent.requests} requests, ${Math.round(remote.sent.bytes / 1e6)} MB`);
remote.close(); srv.close && srv.close();
process.exit(0);
