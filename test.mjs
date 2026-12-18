// Verifies the extension actually changes the fingerprint, keeps it coherent, and stays
// stable per profile. Run: node test.mjs
import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const EXT = path.dirname(fileURLToPath(import.meta.url));
const URL_ = 'https://example.com';

const snap = () => ({
  ua: navigator.userAgent,
  platform: navigator.platform,
  chPlatform: navigator.userAgentData?.platform,
  cores: navigator.hardwareConcurrency,
  mem: navigator.deviceMemory,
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
  await p.goto(URL_);
  return { ctx, p };
}

const a = await openProfile();
const s1 = await a.p.evaluate(snap);
await a.p.reload();
const s1b = await a.p.evaluate(snap);
await a.ctx.close();

const b = await openProfile();
const s2 = await b.p.evaluate(snap);
await b.ctx.close();

const checks = [
  ['UA spoofed off Linux', !/Linux/.test(s1.ua)],
  ['UA coherent with platform', (s1.ua.includes('Windows') && s1.platform === 'Win32') || (s1.ua.includes('Mac OS X') && s1.platform === 'MacIntel')],
  ['UA coherent with client hint', (s1.ua.includes('Windows') && s1.chPlatform === 'Windows') || (s1.ua.includes('Mac OS X') && s1.chPlatform === 'macOS')],
  ['GPU spoofed off SwiftShader', s1.gpu && !/SwiftShader/.test(s1.gpu)],
  ['Screen spoofed off 1280x720', s1.screen[0] !== 1280 || s1.screen[1] !== 720],
  ['Stable across reload same profile', JSON.stringify(s1) === JSON.stringify(s1b)],
  ['Canvas differs across profiles', s1.canvas !== s2.canvas],
  ['UA differs or GPU differs across profiles', s1.ua !== s2.ua || s1.gpu !== s2.gpu || s1.screen[0] !== s2.screen[0]],
];

let ok = true;
for (const [name, pass] of checks) {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}`);
  if (!pass) ok = false;
}
console.log('\nprofile A:', { ua: s1.ua, platform: s1.platform, ch: s1.chPlatform, gpu: s1.gpu, screen: s1.screen, cores: s1.cores });
console.log('profile B:', { ua: s2.ua, platform: s2.platform, ch: s2.chPlatform, gpu: s2.gpu, screen: s2.screen, cores: s2.cores });
process.exit(ok ? 0 : 1);
