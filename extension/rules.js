/* Momentum Blocker — shared rule-building logic.
   UMD so it runs in the service worker, the options page, and tests. */
(function (global) {
  'use strict';

  /* Original example packs — the same curated lists Momentum's Study Studio uses. */
  const EXAMPLE_PACKS = {
    social: ['tiktok.com', 'instagram.com', 'snapchat.com', 'x.com', 'twitter.com', 'facebook.com', 'reddit.com'],
    video: ['youtube.com', 'netflix.com', 'twitch.tv', 'disneyplus.com'],
    games: ['roblox.com', 'discord.com', 'steampowered.com', 'epicgames.com', 'chess.com'],
    everything: [
      'tiktok.com', 'instagram.com', 'snapchat.com', 'x.com', 'twitter.com', 'facebook.com', 'reddit.com',
      'youtube.com', 'netflix.com', 'twitch.tv', 'disneyplus.com',
      'roblox.com', 'discord.com', 'steampowered.com', 'epicgames.com', 'chess.com'
    ]
  };

  /* Clean a pasted line into a bare domain (strip scheme, www, path, port). */
  function cleanDomain(raw) {
    let d = String(raw || '').trim().toLowerCase();
    if (!d) return '';
    d = d.replace(/^[a-z][a-z0-9+.-]*:\/\//, '');   /* scheme */
    d = d.replace(/^www\./, '');
    d = d.split(/[/?#]/)[0];                         /* path/query */
    d = d.split(':')[0];                             /* port */
    d = d.replace(/\.+$/, '');
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)) return '';
    return d;
  }

  /* Parse a textarea (one domain per line, commas allowed too) into a clean, de-duped list. */
  function parseDomainList(text) {
    const out = [];
    const seen = {};
    String(text || '').split(/[\n,]+/).forEach(line => {
      const d = cleanDomain(line);
      if (d && !seen[d]) { seen[d] = true; out.push(d); }
    });
    return out;
  }

  /* Build one declarativeNetRequest rule per domain so the blocked page can
     name the site. Rule ids are 1-based and stable across updates. */
  function buildRules(domains) {
    const list = (domains || []).filter(Boolean).slice(0, 5000);
    return list.map((domain, i) => ({
      id: i + 1,
      priority: 1,
      action: {
        type: 'redirect',
        redirect: { extensionPath: '/blocked.html?site=' + encodeURIComponent(domain) }
      },
      condition: {
        requestDomains: [domain],
        resourceTypes: ['main_frame']
      }
    }));
  }

  const api = { EXAMPLE_PACKS, cleanDomain, parseDomainList, buildRules };
  global.MomentumRules = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
