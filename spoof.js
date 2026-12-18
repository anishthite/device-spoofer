// Runs at document_start in the page's own world. Seed lives in localStorage so it is
// per-profile (and clears with site data, which is the reset you want).
(() => {
  const KEY = '__ds_seed';
  let seed = localStorage.getItem(KEY);
  if (!seed) {
    seed = crypto.randomUUID();
    try { localStorage.setItem(KEY, seed); } catch (e) {}
  }

  // Deterministic hash -> uint32
  const hash = (s) => {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  };
  const pick = (arr, salt) => arr[hash(seed + salt) % arr.length];

  const realUA = navigator.userAgent;
  const ver = (realUA.match(/Chrome\/([\d.]+)/) || ['', '131.0.0.0'])[1];

  // Coherent identity templates: UA platform + GPU + screen + cores all agree with each other.
  const templates = [
    {
      platform: 'Win32', uaPlat: 'Windows NT 10.0; Win64; x64',
      gpu: 'ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)',
      renderer: 'Intel(R) UHD Graphics 620', vendor: 'Google Inc. (Intel)',
      cores: 8, mem: 8, screens: [[1920, 1040], [1536, 824], [1366, 728]],
    },
    {
      platform: 'Win32', uaPlat: 'Windows NT 10.0; Win64; x64',
      gpu: 'ANGLE (NVIDIA, NVIDIA GeForce GTX 1650 Direct3D11 vs_5_0 ps_5_0, D3D11)',
      renderer: 'NVIDIA GeForce GTX 1650', vendor: 'Google Inc. (NVIDIA)',
      cores: 12, mem: 16, screens: [[1920, 1040], [2560, 1400], [1600, 860]],
    },
    {
      platform: 'MacIntel', uaPlat: 'Macintosh; Intel Mac OS X 10_15_7',
      gpu: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)',
      renderer: 'Apple M1', vendor: 'Google Inc. (Apple)',
      cores: 8, mem: 8, screens: [[1512, 944], [1440, 900], [1728, 1078]],
    },
    {
      platform: 'MacIntel', uaPlat: 'Macintosh; Intel Mac OS X 10_15_7',
      gpu: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro, Unspecified Version)',
      renderer: 'Apple M2 Pro', vendor: 'Google Inc. (Apple)',
      cores: 10, mem: 16, screens: [[1728, 1078], [2560, 1415], [1512, 944]],
    },
  ];

  const t = pick(templates, 't');
  const screenSize = pick(t.screens, 's');
  const ua = `Mozilla/5.0 (${t.uaPlat}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${ver} Safari/537.36`;
  const noiseBit = hash(seed + 'canvas') & 0xff;

  const define = (obj, prop, get) => {
    try { Object.defineProperty(obj, prop, { get, configurable: true }); } catch (e) {}
  };

  // --- navigator ---
  define(Navigator.prototype, 'userAgent', () => ua);
  define(Navigator.prototype, 'platform', () => t.platform);
  define(Navigator.prototype, 'hardwareConcurrency', () => t.cores);
  define(Navigator.prototype, 'deviceMemory', () => t.mem);
  define(Navigator.prototype, 'vendor', () => 'Google Inc.');

  if (navigator.userAgentData) {
    const chPlatform = t.platform === 'Win32' ? 'Windows' : 'macOS';
    define(NavigatorUAData.prototype, 'platform', () => chPlatform);
    define(NavigatorUAData.prototype, 'mobile', () => false);
    define(NavigatorUAData.prototype, 'brands', () => [
      { brand: 'Chromium', version: ver.split('.')[0] },
      { brand: 'Google Chrome', version: ver.split('.')[0] },
      { brand: 'Not_A Brand', version: '24' },
    ]);
    const orig = navigator.userAgentData.getHighEntropyValues.bind(navigator.userAgentData);
    navigator.userAgentData.getHighEntropyValues = async (hints) => {
      const v = await orig(hints);
      v.platform = chPlatform;
      v.platformVersion = t.platform === 'Win32' ? '15.0.0' : '14.5.0';
      return v;
    };
  }

  // --- screen ---
  define(Screen.prototype, 'width', () => screenSize[0]);
  define(Screen.prototype, 'height', () => screenSize[1]);
  define(Screen.prototype, 'availWidth', () => screenSize[0]);
  define(Screen.prototype, 'availHeight', () => screenSize[1]);
  define(Screen.prototype, 'colorDepth', () => 24);
  define(Screen.prototype, 'pixelDepth', () => 24);

  // --- WebGL ---
  const GL = window.WebGLRenderingContext && WebGLRenderingContext.prototype;
  const GL2 = window.WebGL2RenderingContext && WebGL2RenderingContext.prototype;
  const gpuParams = new Map([
    [0x1F00, 'WebKit'], [0x1F01, 'WebKit WebGL'],
    [0x9245, t.vendor], [0x9246, t.renderer],
    [0x1F02, 'WebGL 1.0 (OpenGL ES 2.0 Chromium)'],
  ]);
  for (const proto of [GL, GL2].filter(Boolean)) {
    const orig = proto.getParameter;
    proto.getParameter = function (p) {
      if (gpuParams.has(p)) return gpuParams.get(p);
      return orig.call(this, p);
    };
  }

  // --- canvas: tweak a copy, never the caller's canvas ---
  const origToDataURL = HTMLCanvasElement.prototype.toDataURL;
  HTMLCanvasElement.prototype.toDataURL = function (...args) {
    try {
      if (this.width && this.height) {
        const c = document.createElement('canvas');
        c.width = this.width; c.height = this.height;
        const ctx = c.getContext('2d');
        ctx.drawImage(this, 0, 0);
        const x = noiseBit % Math.max(1, this.width);
        const y = (noiseBit * 7) % Math.max(1, this.height);
        const d = ctx.getImageData(x, y, 1, 1);
        d.data[0] = (d.data[0] + noiseBit + 1) & 0xff;
        ctx.putImageData(d, x, y);
        return origToDataURL.apply(c, args);
      }
    } catch (e) {}
    return origToDataURL.apply(this, args);
  };
  const origGetImageData = CanvasRenderingContext2D.prototype.getImageData;
  CanvasRenderingContext2D.prototype.getImageData = function (...args) {
    const d = origGetImageData.apply(this, args);
    if (d.data.length) d.data[0] = (d.data[0] + noiseBit + 1) & 0xff;
    return d;
  };
})();
