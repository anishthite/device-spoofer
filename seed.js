// ISOLATED-world content script. Tells the service worker this origin's seed so it can
// rewrite request headers (User-Agent, Sec-CH-UA*) to match what spoof.js reports in JS.
(() => {
  const KEY = '__ds_seed';
  let seed;
  try { seed = localStorage.getItem(KEY); } catch (e) {}
  if (!seed) {
    seed = crypto.randomUUID();
    try { localStorage.setItem(KEY, seed); } catch (e) {}
  }
  const ver = (navigator.userAgent.match(/Chrome\/([\d.]+)/) || ['', '131.0.0.0'])[1];
  try { chrome.runtime.sendMessage({ type: 'seed', seed, ver, origin: location.origin }); } catch (e) {}
})();
