// Shared identity logic. Loaded in the page's MAIN world (as a content script) and in the
// extension service worker (importScripts). Pure functions, no chrome/DOM access.
(function (root) {
  const hash = (s) => {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  };

  const templates = [
    {
      platform: 'Win32', uaPlat: 'Windows NT 10.0; Win64; x64',
      chPlatform: 'Windows', platformVersion: '15.0.0', arch: 'x86',
      gpu: 'ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)',
      renderer: 'Intel(R) UHD Graphics 620', vendor: 'Google Inc. (Intel)',
      cores: 8, mem: 8, dpr: 1,
      screens: [[1920, 1040], [1536, 824], [1366, 728]],
    },
    {
      platform: 'Win32', uaPlat: 'Windows NT 10.0; Win64; x64',
      chPlatform: 'Windows', platformVersion: '15.0.0', arch: 'x86',
      gpu: 'ANGLE (NVIDIA, NVIDIA GeForce GTX 1650 Direct3D11 vs_5_0 ps_5_0, D3D11)',
      renderer: 'NVIDIA GeForce GTX 1650', vendor: 'Google Inc. (NVIDIA)',
      cores: 12, mem: 16, dpr: 1,
      screens: [[2560, 1400], [1920, 1040], [1600, 860]],
    },
    {
      platform: 'MacIntel', uaPlat: 'Macintosh; Intel Mac OS X 10_15_7',
      chPlatform: 'macOS', platformVersion: '14.5.0', arch: 'arm',
      gpu: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)',
      renderer: 'Apple M1', vendor: 'Google Inc. (Apple)',
      cores: 8, mem: 8, dpr: 2,
      screens: [[1512, 944], [1440, 900], [1728, 1078]],
    },
    {
      platform: 'MacIntel', uaPlat: 'Macintosh; Intel Mac OS X 10_15_7',
      chPlatform: 'macOS', platformVersion: '14.5.0', arch: 'arm',
      gpu: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro, Unspecified Version)',
      renderer: 'Apple M2 Pro', vendor: 'Google Inc. (Apple)',
      cores: 10, mem: 16, dpr: 2,
      screens: [[1728, 1078], [2560, 1415], [1512, 944]],
    },
  ];

  function pickIdentity(seed, chromeVersion) {
    const ver = chromeVersion || '131.0.0.0';
    const major = ver.split('.')[0];
    const t = templates[hash(seed + 't') % templates.length];
    const screenSize = t.screens[hash(seed + 's') % t.screens.length];
    // Vary the build digits per seed so two profiles never share a UA string.
    const build = `${hash(seed + 'b1') % 4000}.${hash(seed + 'b2') % 250}`;
    const fullVer = `${major}.0.${build}`;
    const ua = `Mozilla/5.0 (${t.uaPlat}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${fullVer} Safari/537.36`;
    const brands = [
      { brand: 'Chromium', version: major },
      { brand: 'Google Chrome', version: major },
      { brand: 'Not_A Brand', version: '24' },
    ];
    return {
      ua, template: t, screenSize, brands,
      noiseBit: hash(seed + 'canvas') & 0xff,
      fullVersion: fullVer,
      secChUa: brands.map((b) => `"${b.brand}";v="${b.version}"`).join(', '),
    };
  }

  // Runs in the page's MAIN world. Serialized via toString(), so keep it self-contained.
  function applySpoof(id) {
    const t = id.template;
    const noiseBit = id.noiseBit;
    const origToDataURL = HTMLCanvasElement.prototype.toDataURL;
    const origGetImageData = CanvasRenderingContext2D.prototype.getImageData;

    const define = (obj, prop, get) => {
      try { Object.defineProperty(obj, prop, { get, configurable: true }); } catch (e) {}
    };
    const defineVal = (obj, prop, val) => define(obj, prop, () => val);

    defineVal(Navigator.prototype, 'userAgent', id.ua);
    defineVal(Navigator.prototype, 'platform', t.platform);
    defineVal(Navigator.prototype, 'hardwareConcurrency', t.cores);
    defineVal(Navigator.prototype, 'deviceMemory', t.mem);
    defineVal(Navigator.prototype, 'vendor', 'Google Inc.');

    if (window.NavigatorUAData) {
      defineVal(NavigatorUAData.prototype, 'platform', t.chPlatform);
      defineVal(NavigatorUAData.prototype, 'mobile', false);
      defineVal(NavigatorUAData.prototype, 'brands', id.brands);
      const orig = NavigatorUAData.prototype.getHighEntropyValues;
      NavigatorUAData.prototype.getHighEntropyValues = async function (hints) {
        const v = await orig.call(this, hints);
        v.platform = t.chPlatform;
        v.platformVersion = t.platformVersion;
        v.architecture = t.arch;
        v.brands = id.brands;
        v.mobile = false;
        return v;
      };
    }

    defineVal(Screen.prototype, 'width', id.screenSize[0]);
    defineVal(Screen.prototype, 'height', id.screenSize[1]);
    defineVal(Screen.prototype, 'availWidth', id.screenSize[0]);
    defineVal(Screen.prototype, 'availHeight', id.screenSize[1]);
    defineVal(Screen.prototype, 'colorDepth', 24);
    defineVal(Screen.prototype, 'pixelDepth', 24);
    try { Object.defineProperty(window, 'devicePixelRatio', { get: () => t.dpr, configurable: true }); } catch (e) {}
    defineVal(Window.prototype, 'devicePixelRatio', t.dpr);

    const gpuParams = new Map([
      [0x1F00, 'WebKit'], [0x1F01, 'WebKit WebGL'],
      [0x9245, t.vendor], [0x9246, t.renderer],
      [0x1F02, 'WebGL 1.0 (OpenGL ES 2.0 Chromium)'],
    ]);
    for (const Ctor of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
      if (!Ctor) continue;
      const orig = Ctor.prototype.getParameter;
      Ctor.prototype.getParameter = function (p) {
        return gpuParams.has(p) ? gpuParams.get(p) : orig.call(this, p);
      };
    }

    HTMLCanvasElement.prototype.toDataURL = function (...args) {
      try {
        if (this.width && this.height) {
          const c = document.createElement('canvas');
          c.width = this.width; c.height = this.height;
          const ctx = c.getContext('2d');
          ctx.drawImage(this, 0, 0);
          const x = noiseBit % this.width;
          const y = (noiseBit * 7) % this.height;
          const d = ctx.getImageData(x, y, 1, 1);
          d.data[0] = (d.data[0] + noiseBit + 1) & 0xff;
          ctx.putImageData(d, x, y);
          return origToDataURL.apply(c, args);
        }
      } catch (e) {}
      return origToDataURL.apply(this, args);
    };

    CanvasRenderingContext2D.prototype.getImageData = function (...args) {
      const d = origGetImageData.apply(this, args);
      if (d.data.length) d.data[0] = (d.data[0] + noiseBit + 1) & 0xff;
      return d;
    };
  }

  root.__dsIdentity = { pickIdentity, applySpoof, hash };
})(self);
