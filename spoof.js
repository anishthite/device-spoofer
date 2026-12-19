// MAIN-world content script, document_start. Reads the per-profile seed and applies overrides.
(() => {
  const KEY = '__ds_seed';
  let seed;
  try { seed = localStorage.getItem(KEY); } catch (e) {}
  if (!seed) {
    seed = crypto.randomUUID();
    try { localStorage.setItem(KEY, seed); } catch (e) {}
  }
  const ver = (navigator.userAgent.match(/Chrome\/([\d.]+)/) || ['', '131.0.0.0'])[1];
  const id = window.__dsIdentity.pickIdentity(seed, ver);
  window.__dsIdentity.applySpoof(id);
})();
