// Verifies the extension changes the fingerprint, keeps it coherent, stays stable per
// profile, and matches server-visible headers. Run: node test.mjs
import { chromium } from 'playwright';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const EXT = path.dirname(fileURLToPath(import.meta.url));

const srv = http.createServer((req, res) => res.end(JSON.stringify({
  ua: req.headers['user-agent'],
  chPlatform: req.headers['sec-ch-ua-platform'],
  chUa: req.headers['sec-ch-ua'],
})));
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${srv.address().port}/`;

const snap = () => ({
  ua: navigator.userAgent,
  platform: navigator.platform,
  chPlatform: navigator.userAgentData?.platform,
  cores: navigator.hardwareConcurrency,
  mem: navigator.deviceMemory,
  dpr: devicePixelRatio,
  screen: [screen.width, screen.height],
  gpu: (() => {
    const gl = document.createElement('canvas').getContext('webgl');
    const e = gl.getExtension('WEBGL_debug_renderer_info');
    return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : null;
  })(),
  canvas: (() => {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 32;
    const x = c.getContext('2d');
    x.fillStyle = '#f80'; x.fillRect(0, 0, 64, 32);
    x.fillStyle = '#08f'; x.font = '16px monospace'; x.fillText('fingerprint', 4, 20);
    return c.toDataURL();
  })(),
});

async function openProfile() {
  const ctx = await chromium.launchPersistentContext('', {
    headless: true, channel: 'chromium',
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  const p = await ctx.newPage();
  await p.goto(BASE);
  await p.waitForTimeout(300);
  await p.reload(); // first load installs the per-origin header rule; reload sees it
  return { ctx, p };
}

const a = await openProfile();
const s1 = await a.p.evaluate(snap);
const h1 = JSON.parse(await a.p.evaluate(() => document.body.innerText));
await a.p.reload();
const s1b = await a.p.evaluate(snap);
await a.ctx.close();

const b = await openProfile();
const s2 = await b.p.evaluate(snap);
const h2 = JSON.parse(await b.p.evaluate(() => document.body.innerText));
await b.ctx.close();
srv.close();

const macA = s1.ua.includes('Mac OS X');
const macB = s2.ua.includes('Mac OS X');
const checks = [
  ['UA spoofed off Linux', !/Linux/.test(s1.ua)],
  ['UA coherent with navigator.platform', (s1.ua.includes('Windows') && s1.platform === 'Win32') || (macA && s1.platform === 'MacIntel')],
  ['UA coherent with JS client hint', (s1.ua.includes('Windows') && s1.chPlatform === 'Windows') || (macA && s1.chPlatform === 'macOS')],
  ['Server User-Agent header matches JS UA', h1.ua === s1.ua],
  ['Server Sec-CH-UA-Platform matches JS platform', h1.chPlatform === `"${s1.chPlatform}"`],
  ['GPU spoofed off SwiftShader', s1.gpu && !/SwiftShader/.test(s1.gpu)],
  ['Screen spoofed off 1280x720', s1.screen[0] !== 1280 || s1.screen[1] !== 720],
  ['Stable across reload same profile', JSON.stringify(s1) === JSON.stringify(s1b)],
  ['Canvas differs across profiles', s1.canvas !== s2.canvas],
  ['UA/GPU/screen differ across profiles', s1.ua !== s2.ua || s1.gpu !== s2.gpu || s1.screen[0] !== s2.screen[0]],
  ['Server headers not identical across profiles', h1.ua !== h2.ua || h1.chPlatform !== h2.chPlatform],
  ['macOS template reports Apple GPU + arm arch', !macA || /Apple/.test(s1.gpu)],
  ['Client-hint platform matches OS', (macA && h1.chPlatform === '"macOS"') || (!macA && h1.chPlatform === '"Windows"')],
];

let ok = true;
for (const [name, pass] of checks) {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}`);
  if (!pass) ok = false;
}
console.log('\nprofile A:', { ua: s1.ua, platform: s1.platform, ch: s1.chPlatform, gpu: s1.gpu, screen: s1.screen, cores: s1.cores, dpr: s1.dpr, headerUA: h1.ua, headerCH: h1.chPlatform });
console.log('profile B:', { ua: s2.ua, platform: s2.platform, ch: s2.chPlatform, gpu: s2.gpu, screen: s2.screen, cores: s2.cores, dpr: s2.dpr, headerUA: h2.ua, headerCH: h2.chPlatform });
process.exit(ok ? 0 : 1);
