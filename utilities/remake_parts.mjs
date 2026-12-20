// The remake's Zoombini parts in every pose the screenshot pane tries, drawn
// as the pane draws them (remakeShotParts, in plain code), saved as PNG with
// the origin's place, for the screenshot reader to be fitted against.
//
//   node utilities/remake_parts.mjs APP OUT
//
// OUT receives a folder a pose, f<frame>, each with <clip>.png and
// parts.json, { clip: { x, y, w, h } }, x and y the origin's pixel in the
// PNG, and poses.json, the poses in the pane's order.
import fs from 'node:fs';
import path from 'node:path';
import { site } from './load.mjs';
import { writePng } from './png.mjs';
import { serve, loadPage, pageErrors } from './browser.mjs';
import { rangeServer } from './range_server.mjs';

const [APP, OUT] = process.argv.slice(2);
if (!APP || !OUT) { console.log('node utilities/remake_parts.mjs APP OUT'); process.exit(1); }
const S = site();
const paths = (function walk(dir, rel = '') {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(d => d.isDirectory() ? walk(path.join(dir, d.name), rel + d.name + '/') : S.zbAddressIndexWants(rel + d.name) ? [rel + d.name] : []);
})(APP);
const index = await S.zbAddressIndexBuild(await Promise.all(paths.map(async p => ({ path: p, file: new File([await fs.openAsBlob(path.join(APP, p))], path.basename(p)) }))));
const remote = await rangeServer(S, APP, paths, index);
fs.mkdirSync(OUT, { recursive: true });
const srv = await serve();
const r = await loadPage(srv.base + 'index.html', 'typeof remakeOpenAddress === "function" && document.readyState === "complete"', 120000, {
  then: async ({ evaluate }) => {
    await evaluate(`(async () => { await remakeOpenAddress(${JSON.stringify(remote.base)}); await remakeCatalog(); await remakeLayouts(); })()`);
    const out = await evaluate(`(async () => {
      const { parts, poses } = await remakeShotParts(), list = [];
      for (const [k, p] of parts) {
        let s = '';
        for (let i = 0; i < p.rgba.length; i += 0x8000) s += String.fromCharCode(...p.rgba.subarray(i, i + 0x8000));
        list.push({ k, width: p.width, height: p.height, ox: p.ox, oy: p.oy, data: btoa(s) });
      }
      return { poses, list };
    })()`);
    const info = {};
    for (const p of out.list) {
      const [pose, n] = p.k.split('/');
      fs.mkdirSync(path.join(OUT, pose), { recursive: true });
      fs.writeFileSync(path.join(OUT, pose, n + '.png'), writePng(Buffer.from(p.data, 'base64'), p.width, p.height));
      (info[pose] ||= {})[n] = { x: p.ox, y: p.oy, w: p.width, h: p.height };
    }
    for (const [pose, v] of Object.entries(info)) fs.writeFileSync(path.join(OUT, pose, 'parts.json'), JSON.stringify(v, null, 1));
    fs.writeFileSync(path.join(OUT, 'poses.json'), JSON.stringify(out.poses));
    console.log(`${out.poses.length} poses, ${out.list.length} parts`);
  },
});
for (const l of pageErrors(r.console)) console.log('page:', l.text);
remote.close();
process.exit(0);
