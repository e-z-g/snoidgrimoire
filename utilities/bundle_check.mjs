// The Zomb's Lair bundle (js/zb-7z.js) against 7-Zip's 7zz:
//
//   - the header's files, in order, are 7zz's, with the same names and sizes;
//   - every name in the bundle reads as a path (each piece base64 of UTF-16LE);
//   - the CD image and the installed game's folder taken out by the page's
//     reader are 7zz's, byte for byte (SHA-1 of the two runs of bytes);
//   - in headless Chrome, the bundle given as a File opens the map, with 22
//     archives, and Mods has the installed ZOOMBINI.EXE.
//
// The bundle is reference/zombs-lair-installer.exe, or $ZB_BUNDLE. Without it
// or without 7zz, the result is SKIP. 7zz's output is on standard output, so
// no file is written.
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { site, REF, ROOT } from './load.mjs';
import { findChrome, serve, loadPage, pageErrors } from './browser.mjs';

let fails = 0;
const fail = m => { if (fails++ < 20) console.log('FAIL ' + m); };
const bundle = process.env.ZB_BUNDLE || path.join(REF, 'zombs-lair-installer.exe');
if (!fs.existsSync(bundle)) { console.log('SKIP: no reference/zombs-lair-installer.exe'); process.exit(0); }
const sz = ['7zz', '7z'].find(c => spawnSync(c, ['i'], { stdio: 'ignore' }).status === 0);
if (!sz) { console.log('SKIP: no 7zz or 7z'); process.exit(0); }

const S = site({ files: ['js/zb-7z.js'] });
const fd = fs.openSync(bundle, 'r');
const src = {
  size: fs.fstatSync(fd).size,
  readAt: async (at, n) => { const b = Buffer.alloc(n); fs.readSync(fd, b, 0, n, at); return new Uint8Array(b.buffer, b.byteOffset, n); },
};

const t0 = Date.now();
const header = await S.zb7zOpen(src);
console.log(`header: ${header.files.length} files, the archive at ${header.start}, ${header.folders.length} block(s), ${Date.now() - t0} ms`);

// 7zz's list, in the archive's order.
const listed = [];
{
  const r = spawnSync(sz, ['l', '-slt', bundle], { encoding: 'utf8', maxBuffer: 1 << 26 });
  const lines = r.stdout.split('\n');
  let cur = null;
  for (const line of lines.slice(lines.findIndex(l => l.startsWith('----------')) + 1)) {
    const m = /^(\w[\w ]*) = (.*)$/.exec(line);
    if (!m) continue;
    if (m[1] === 'Path') { cur = { path: m[2] }; listed.push(cur); }
    else if (cur && m[1] === 'Size') cur.size = +m[2];
    else if (cur && m[1] === 'Folder') cur.dir = m[2] === '+';
  }
}
if (listed.length !== header.files.length) fail(`${header.files.length} files, and ${listed.length} in 7zz's list`);
let wrongNames = 0, wrongSizes = 0, unread = 0;
header.files.forEach((f, i) => {
  const l = listed[i];
  if (!l) return;
  if (f.name.replace(/\//g, '\\') !== l.path && f.name !== l.path) wrongNames++;
  if (!f.dir && f.size !== l.size) wrongSizes++;
  if (f.path.split('/').some(p => p !== 'empty.empty' && /^[A-Za-z0-9+/]{4,}={0,2}$/.test(p) && p.length % 4 === 0 && /[A-Z]A[A-Za-z]A/.test(p))) unread++;
});
if (wrongNames) fail(`${wrongNames} names differ from 7zz's`);
if (wrongSizes) fail(`${wrongSizes} sizes differ from 7zz's`);
if (unread) fail(`${unread} paths with a piece still in base64`);
console.log(`names and sizes: ${header.files.length - wrongNames} of ${header.files.length} as in 7zz's list`);

// The page's picks: the CD image and the installed game's folder.
const pick = f => /^Game\/Disc\/[^/]+\.iso$/i.test(f.path) || /^Game\/HDD\/ZOOMBINI\/[^/]+$/i.test(f.path) && !/empty\.empty$/.test(f.path);
const picked = header.files.filter(f => !f.dir && pick(f));
const t1 = Date.now();
const out = await S.zb7zExtract(src, header, pick);
const secs = (Date.now() - t1) / 1000;
const unpacked = Math.max(...picked.map(f => f.offset + f.size));
console.log(`taken out: ${picked.length} files, ${(picked.reduce((a, f) => a + f.size, 0) / 1e6).toFixed(1)} MB, after ${(unpacked / 1e6).toFixed(0)} MB unpacked in ${secs.toFixed(1)} s (${(unpacked / 1e6 / secs).toFixed(0)} MB/s)`);
if (!picked.some(f => /\.iso$/i.test(f.path))) fail('no CD image in Game/Disc');
if (!picked.some(f => /\/ZOOMBINI\.EXE$/i.test(f.path))) fail('no ZOOMBINI.EXE in Game/HDD/ZOOMBINI');

// 7zz's bytes for the same files, in the archive's order, one after another.
const ours = crypto.createHash('sha1');
for (const f of picked) ours.update(out.get(f.path));
const r = spawnSync(sz, ['e', '-so', bundle, ...picked.map(f => f.name.replace(/\//g, '\\'))], { maxBuffer: 1 << 28 });
if (r.status !== 0) fail(`7zz e failed: ${String(r.stderr).trim().split('\n').pop()}`);
const theirs = crypto.createHash('sha1').update(r.stdout).digest('hex');
const mine = ours.digest('hex');
if (r.stdout.length !== picked.reduce((a, f) => a + f.size, 0)) fail(`${r.stdout.length} bytes from 7zz for the ${picked.length} files`);
if (mine !== theirs) fail(`the files' SHA-1 is ${mine}, and 7zz's is ${theirs}`);
else console.log(`the ${picked.length} files are 7zz's, byte for byte (SHA-1 ${mine.slice(0, 12)})`);

fs.closeSync(fd);

// The page: the bundle handed to the picker's code as a File, in headless
// Chrome. The map is up, the 22 archives are open, and Mods has the program.
const chrome = findChrome();
if (!chrome) console.log('SKIP the page: no Chrome');
else {
  const exeSize = picked.find(f => /\/ZOOMBINI\.EXE$/i.test(f.path)).size;
  const srv = await serve();
  const rel = path.relative(ROOT, bundle).split(path.sep).map(encodeURIComponent).join('/');
  const r = await loadPage(srv.base + 'index.html', "document.readyState === 'complete' && typeof bundleTryFiles === 'function'", 20000, {
    chrome,
    then: async p => {
      const t = Date.now();
      const ok = await p.evaluate(`(async () => {
        const blob = await (await fetch(${JSON.stringify(rel)})).blob();
        return bundleTryFiles([new File([blob], 'Logical Journey of the Zoombinis.exe')]);
      })()`);
      const state = await p.evaluate(`({ ok: ${ok}, archives: ARCHIVES.size, map: ARCHIVES.has('RODMAP'), hash: location.hash,
        exe: MOD_EXE && MOD_EXE.bytes.length, status: document.getElementById('status').textContent, source: SOURCE })`);
      state.secs = (Date.now() - t) / 1000;
      return state;
    },
  });
  srv.close();
  for (const e of pageErrors(r.console)) fail(`page: ${e.text} ${e.where || ''}`);
  const s = r.more;
  if (!s) fail('page: the bundle is not open');
  else {
    console.log(`page: ${s.archives} archives and a program of ${s.exe} bytes in ${s.secs.toFixed(1)} s, at ${s.hash || 'the start'}`);
    if (!s.ok) fail(`page: the bundle is unread (${s.status})`);
    if (s.archives !== 22) fail(`page: ${s.archives} archives in the page, not 22`);
    if (!s.map) fail('page: no RODMAP');
    if (s.exe !== exeSize) fail(`page: Mods' program is ${s.exe} bytes, not ${exeSize}`);
    if (s.hash !== '#journey') fail(`page: the address is ${s.hash}, not #journey`);
  }
}

if (fails) process.exit(1);
console.log('ok');
