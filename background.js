importScripts('identity.js');

// One header-rewrite rule per origin, using the same seed that origin's page uses.
const ruleIdFor = (origin) => {
  const h = self.__dsIdentity.hash(origin);
  return 1 + (h % 900000);
};

async function applyOrigin(origin, seed, ver) {
  const id = self.__dsIdentity.pickIdentity(seed, ver);
  const requestHeaders = [
    { header: 'User-Agent', operation: 'set', value: id.ua },
    { header: 'Sec-Ch-Ua', operation: 'set', value: id.secChUa },
    { header: 'Sec-Ch-Ua-Mobile', operation: 'set', value: '?0' },
    { header: 'Sec-Ch-Ua-Platform', operation: 'set', value: `"${id.template.chPlatform}"` },
  ];
  const idRule = ruleIdFor(origin);
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [idRule],
    addRules: [{
      id: idRule,
      priority: 1,
      action: { type: 'modifyHeaders', requestHeaders },
      condition: {
        urlFilter: `${origin}/`,
        resourceTypes: ['main_frame', 'sub_frame', 'xmlhttprequest'],
      },
    }],
  }).catch(() => {});
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === 'seed' && msg.origin) applyOrigin(msg.origin, msg.seed, msg.ver);
});

chrome.runtime.onInstalled.addListener(() => {});
