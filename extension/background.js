/* Momentum Blocker — service worker: keeps declarativeNetRequest rules in sync
   with the saved domain list. One rule per domain, full replacement on change. */
importScripts('rules.js');

const STORAGE_KEY = 'blockedDomains';

/* getDynamicRules() resolves to { rules: [...] } in some Chrome versions
   and to a plain array in others — accept both. */
function ruleList(result) {
  if (Array.isArray(result)) return result;
  return (result && Array.isArray(result.rules)) ? result.rules : [];
}

async function syncRules() {
  const { blockedDomains = [] } = await chrome.storage.local.get(STORAGE_KEY);
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const removeRuleIds = ruleList(existing).map(r => r.id);
  const addRules = MomentumRules.buildRules(blockedDomains);
  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds, addRules });
  return addRules.length;
}

/* Run syncs one at a time — concurrent syncs can collide on rule IDs. */
let syncQueue = Promise.resolve();
function queueSync() {
  syncQueue = syncQueue
    .then(() => syncRules())
    .then((n) => { if (n > 0) console.log('Momentum Blocker: active rules for', n, 'sites'); })
    .catch((e) => console.error('Momentum Blocker sync failed:', e));
  return syncQueue;
}

chrome.runtime.onInstalled.addListener(() => {
  /* Seed with the starter pack so real blocking works the moment it's installed.
     The user can change this any time on the options page. */
  (async () => {
    try {
      const { seeded } = await chrome.storage.local.get('seeded');
      if (!seeded) {
        await chrome.storage.local.set({ blockedDomains: MomentumRules.EXAMPLE_PACKS.everything.slice(), seeded: true });
      }
    } catch (e) {
      console.error('Momentum Blocker seeding failed:', e);
    }
    queueSync();
  })();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[STORAGE_KEY]) queueSync();
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === 'getBlockedCount') {
    chrome.storage.local.get(STORAGE_KEY).then(({ blockedDomains = [] }) => {
      sendResponse({ count: blockedDomains.length });
    });
    return true;
  }
});
