/* Momentum Blocker — service worker: keeps declarativeNetRequest rules in sync
   with the saved domain list. One rule per domain, full replacement on change. */
importScripts('rules.js');

const STORAGE_KEY = 'blockedDomains';

async function syncRules() {
  const { blockedDomains = [] } = await chrome.storage.local.get(STORAGE_KEY);
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const removeRuleIds = existing.rules.map(r => r.id);
  const addRules = MomentumRules.buildRules(blockedDomains);
  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds, addRules });
  return addRules.length;
}

chrome.runtime.onInstalled.addListener(() => {
  /* Seed with the starter pack so real blocking works the moment it's installed.
     The user can change this any time on the options page. */
  (async () => {
    const { seeded } = await chrome.storage.local.get('seeded');
    if (!seeded) {
      await chrome.storage.local.set({ blockedDomains: MomentumRules.EXAMPLE_PACKS.everything.slice(), seeded: true });
    }
    await syncRules();
  })();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[STORAGE_KEY]) syncRules();
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === 'getBlockedCount') {
    chrome.storage.local.get(STORAGE_KEY).then(({ blockedDomains = [] }) => {
      sendResponse({ count: blockedDomains.length });
    });
    return true;
  }
});
