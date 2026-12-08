/* v2.10.6 — Momentum Blocker browser extension (extension/ folder).
   The extension is the ONLY way to deliver the user's exact ask:
   type a URL → full-screen "Blocked by Momentum" page. These tests
   pin the manifest shape, the rule builder, and the example packs. */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXT = path.join(ROOT, 'extension');
const manifest = JSON.parse(readFileSync(path.join(EXT, 'manifest.json'), 'utf8'));
const MomentumRules = (await import('../extension/rules.js')).default
  || globalThis.MomentumRules
  || (await import('../extension/rules.js'));

describe('Momentum Blocker extension (v2.10.6)', () => {
  it('is a valid MV3 manifest with DNR + storage permissions', () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.name).toBe('Momentum Blocker');
    expect(manifest.version).toBe('2.10.7');
    expect(manifest.permissions).toContain('declarativeNetRequest');
    expect(manifest.permissions).toContain('storage');
    expect(manifest.background.service_worker).toBe('background.js');
    expect(manifest.options_page).toBe('options.html');
  });

  it('references only files that exist on disk', () => {
    const refs = [
      manifest.background.service_worker,
      manifest.options_page,
      'blocked.html',
      'blocked.css',
      'blocked.js',
      'rules.js',
    ];
    for (const r of refs) {
      expect(existsSync(path.join(EXT, r)), r).toBe(true);
    }
    for (const icon of Object.values(manifest.icons)) {
      expect(existsSync(path.join(EXT, icon)), icon).toBe(true);
    }
  });

  it('declares blocked.html web-accessible — Chrome REFUSES DNR redirects to non-web-accessible resources', () => {
    /* Regression for v2.10.6: without this, the redirect silently fails and
       blocked sites just load normally. */
    const war = manifest.web_accessible_resources || [];
    const flat = war.flatMap(w => w.resources || []);
    expect(flat).toContain('blocked.html');
    const matches = war.flatMap(w => w.matches || []);
    expect(matches).toContain('http://*/*');
    expect(matches).toContain('https://*/*');
  });

  it('cleanDomain strips scheme, www, path, and port', () => {
    expect(MomentumRules.cleanDomain('https://www.tiktok.com/for-you?x=1')).toBe('tiktok.com');
    expect(MomentumRules.cleanDomain('youtube.com:443')).toBe('youtube.com');
    expect(MomentumRules.cleanDomain('  http://reddit.com/r/all  ')).toBe('reddit.com');
    expect(MomentumRules.cleanDomain('not a domain')).toBe('');
    expect(MomentumRules.cleanDomain('')).toBe('');
  });

  it('parseDomainList handles mixed separators and dedupes', () => {
    const list = MomentumRules.parseDomainList(
      'https://www.instagram.com\nfacebook.com, https://www.instagram.com/ \n\nx.com'
    );
    expect(list).toEqual(['instagram.com', 'facebook.com', 'x.com']);
  });

  it('buildRules emits one main_frame redirect rule per domain', () => {
    const rules = MomentumRules.buildRules(['tiktok.com', 'instagram.com']);
    expect(rules.length).toBe(2);
    rules.forEach((r, i) => {
      expect(r.id).toBe(i + 1);
      expect(r.priority).toBe(1);
      expect(r.action.type).toBe('redirect');
      expect(r.action.redirect.extensionPath).toContain('/blocked.html?site=');
      expect(r.condition.requestDomains).toEqual([rules[i].condition.requestDomains[0]]);
      expect(r.condition.resourceTypes).toEqual(['main_frame']);
    });
    const dec = decodeURIComponent(rules[0].action.redirect.extensionPath.split('site=')[1]);
    expect(dec).toBe('tiktok.com');
  });

  it('ships starter example packs (original curated lists)', () => {
    const p = MomentumRules.EXAMPLE_PACKS;
    expect(Object.keys(p).sort()).toEqual(['everything', 'games', 'social', 'video']);
    expect(p.social.length).toBe(7);
    expect(p.video.length).toBe(4);
    expect(p.games.length).toBe(5);
    expect(p.everything.length).toBeGreaterThanOrEqual(14);
    /* everything = social + video + games, no duplicates */
    expect(new Set(p.everything).size).toBe(p.everything.length);
    expect(p.everything).toContain('tiktok.com');
    expect(p.everything).toContain('youtube.com');
    expect(p.everything).toContain('roblox.com');
  });
});
