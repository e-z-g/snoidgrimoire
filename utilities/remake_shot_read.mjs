// The remake's screenshot reader (js/zb-shot-remake.js) run on PNG files,
// against scenes drawn by utilities/remake_scenes.mjs and parts drawn by
// utilities/remake_parts.mjs. Both draw as the pane does, so a reading here
// is the pane's reading in any browser. Stone Rise is the exception. Its
// floor is not read here, so its Zoombinis are read against the scene file's
// placeholder stones.
//
//   node utilities/remake_shot_read.mjs SCENES POSES a.png b.png ...
//
// SCENES is remake_scenes.mjs's folder (level<n>.png, and small/level<n>.png
// for finding the scene), POSES remake_parts.mjs's folder (a folder a pose,
// in the order of poses.json). NOHOLD=1 reads without holding the band to
// one size, and DEBUG=x,y prints the fits near (x, y).
import fs from 'node:fs';
import path from 'node:path';
import { site } from './load.mjs';
import { readPng } from './png.mjs';

const [dir, poseDir, ...shots] = process.argv.slice(2);
if (!dir || !poseDir || !shots.length) { console.log('node utilities/remake_shot_read.mjs SCENES POSES a.png ...'); process.exit(1); }
const S = site();
const toImg = p => { const r = readPng(fs.readFileSync(p)); return { rgba: r.rgba, width: r.width, height: r.height }; };
const drawn = img => { const d = img.rgba; let k = 0; for (let i = 0; i < d.length; i += 4 * 7) if (d[i] !== 0x33 || d[i + 1] !== 0x33 || d[i + 2] !== 0x44) k++; return k > d.length / (4 * 7) / 3; };
const smallDir = path.join(dir, 'small');
const scenes = fs.readdirSync(smallDir).filter(f => /^level\d+\.png$/.test(f)).map(f => ({ n: +f.slice(5, -4), img: toImg(path.join(smallDir, f)) }))
  .filter(s => drawn(s.img)).sort((a, b) => a.n - b.n);
const poses = JSON.parse(fs.readFileSync(path.join(poseDir, 'poses.json')));
const parts = new Map();
for (const pose of poses) {
  const info = JSON.parse(fs.readFileSync(path.join(poseDir, pose, 'parts.json')));
  for (const [n, v] of Object.entries(info)) parts.set(pose + '/' + n, { ...toImg(path.join(poseDir, pose, n + '.png')), ox: v.x, oy: v.y });
}
const NAMES = { hair: ['shaggy', 'polytail', 'tuft', 'buzz', 'hat'], eyes: ['dots', 'sleepy', 'sunglasses', 'glasses', 'single'], nose: ['yellow', 'purple', 'red', 'green', 'blue'], feet: ['wheels', 'propeller', 'spring', 'sneakers', 'skates'] };
const opts = process.env.DEBUG ? { debug: process.env.DEBUG.split(',').map(Number) } : {};
if (process.env.NOHOLD) opts.hold = false;
for (const p of shots) {
  const t = Date.now(), img = toImg(p);
  const r = S.zbRemakeShotPlace(img.rgba, img.width, img.height, scenes);
  const top = r.ranked.slice(0, 3).map(x => `level${x.n} ${x.score != null ? x.score.toFixed(3) : '-'} (coarse ${x.coarse.toFixed(3)})${x.scale ? ` at ${Math.round(x.x0)},${Math.round(x.y0)} x${x.scale.toFixed(3)}` : ''}`);
  console.log(`${path.basename(p)}: ${img.width} x ${img.height}, trim ${r.trim.width} x ${r.trim.height}, ${Date.now() - t} ms\n  ${top.join('\n  ')}`);
  // As in the pane: the scene at its full height, and the fit scaled to it.
  const best = r.ranked[0], full = toImg(path.join(dir, `level${best.n}.png`));
  const { img: shot, f: shrunk } = S.zbRemakeShotSmaller({ rgba: r.trim.rgba, width: r.trim.width, height: r.trim.height });
  const f = full.height / scenes.find(s => s.n === best.n).img.height;
  const back = S.zbRemakeShotBackdrop(shot, full, { x0: best.x0 * f, y0: best.y0 * f, scale: best.scale * f * shrunk });
  const zs = S.zbRemakeShotZoombinis(shot, back, parts, poses, opts);
  zs.forEach((z, i) => console.log(`  ${i + 1} (${z.x}, ${z.y}) ${z.pose} ${z.flip ? 'left ' : 'right'} ${['hair', 'eyes', 'nose', 'feet'].map(t => `${NAMES[t][z.traits[t]]} (${z.margins[t]})`).join(', ')}, size ${z.k.toFixed(2)}, gain ${z.gain.toFixed(1)}`));
  console.log(`  ${zs.length} Zoombinis, ${Date.now() - t} ms`);
}
