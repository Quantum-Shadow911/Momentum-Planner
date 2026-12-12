/* v2.22.0 — Phase B: premium refinement.
   Dashboard hierarchy (two quick actions, consolidated Now/Next, compact quick
   add, relocated secondary actions), aurora + cursor glow off by default with
   Settings toggles, monthly.js icon completion, maskable PWA icons, and
   repository cleanup (no archived versions/ZIPs/.DS_Store in git). */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';

/* Repository-hygiene checks need .git metadata; the suite must also pass when
   run from an extracted source archive, so they are skipped without it. */
const hasGitMetadata = existsSync(new URL('../.git', import.meta.url));
import { bootApp } from './helpers/boot.js';

const css = readFileSync(new URL('../css/styles.css', import.meta.url), 'utf8');
const manifest = readFileSync(new URL('../manifest.webmanifest', import.meta.url), 'utf8');
const gitignorePath = new URL('../.gitignore', import.meta.url);
const gitignore = existsSync(gitignorePath) ? readFileSync(gitignorePath, 'utf8') : null;
const boot = await bootApp();
const App = boot.App;
const Store = boot.Store;
const w = boot.window;

function dashHtml() {
  App.go('dashboard');
  return document.getElementById('viewHost').innerHTML;
}

describe('v2.22.0 aurora + cursor glow defaults', () => {
  it('defaults both effects to off in settings', () => {
    const s = Store.get().settings;
    expect(s.cursorGlow).toBe(false);
    expect(s.aurora).toBe(false);
  });

  it('sets data-aurora / data-cursor-glow to "off" on <html>', () => {
    expect(document.documentElement.dataset.aurora).toBe('off');
    expect(document.documentElement.dataset.cursorGlow).toBe('off');
  });

  it('custom-accent aurora dimmer is gated on data-aurora="on" too', () => {
    expect(css).toContain('html[data-aurora="on"][data-accent] body::before');
    expect(css).not.toMatch(/html\[data-accent\] body::before/);
  });

  it('Settings has an Animated background toggle plus the cursor-glow toggle', () => {
    App.go('settings');
    const host = document.getElementById('viewHost');
    expect(host.querySelector('#setAurora')).toBeTruthy();
    expect(host.querySelector('#setCursorGlow')).toBeTruthy();
  });
});

describe('v2.22.0 dashboard hierarchy', () => {
  it('shows exactly two primary quick actions', () => {
    const host = document.getElementById('viewHost');
    App.go('dashboard');
    expect(host.querySelectorAll('.dash-quick-links .btn').length).toBe(2);
  });

  it('keeps the day-summary AI briefing button', () => {
    expect(dashHtml()).toContain('id="dashBriefing"');
  });

  it('relocates weekly check-in and week planning into card headers', () => {
    const html = dashHtml();
    expect(html).toContain('id="dashReview"');
    expect(html).toContain('id="dashPlanWeek"');
  });

  it('no longer renders the separate recommendation card', () => {
    expect(dashHtml()).not.toContain('reco-card');
    expect(dashHtml()).not.toContain('id="dashAskAI"');
    expect(dashHtml()).not.toContain('id="dashTimeline"');
  });

  it('welcome art is the SVG brand mark, not an emoji', () => {
    expect(dashHtml()).toMatch(/class="brand-mark" data-mark/);
  });

  it('quick add uses the compact help icon button', () => {
    const html = dashHtml();
    expect(html).toContain('id="dashDescribe"');
    expect(html).toMatch(/id="dashDescribe"[^>]*aria-label=/);
  });
});

describe('v2.22.0 Now/Next consolidation', () => {
  it('nownext ANYTIME entries can carry the recommendation reason', () => {
    const src = readFileSync(new URL('../js/nownext.js', import.meta.url), 'utf8');
    expect(src).toContain('rec.why');
  });

  it('dashboard still renders the live Now/Next card inline', () => {
    App.go('dashboard');
    expect(document.getElementById('viewHost').querySelector('#nnCard')).toBeTruthy();
  });
});

describe('v2.22.0 monthly view icons', () => {
  it('renders icon placeholders instead of interface emoji', () => {
    App.go('dates');
    const host = document.getElementById('viewHost');
    expect(host.querySelectorAll('[data-icon]').length).toBeGreaterThan(0);
    expect(host.innerHTML).not.toMatch(/\u270F\uFE0F|\uD83D\uDD01|\uD83D\uDCDA|\u2B50/);
  });

  it('monthly.js has its own hydrate call for the day dialog', () => {
    const src = readFileSync(new URL('../js/views/monthly.js', import.meta.url), 'utf8');
    expect(src).toContain('Icon.hydrate(wrap)');
  });
});

describe('v2.22.0 brand mark ids are unique per instance', () => {
  it('two marks on one page never share a gradient id', () => {
    const Icon = w.Icon;
    const a = Icon.mark(38);
    const b = Icon.mark(38);
    const idOf = (s) => (s.match(/linearGradient id="([^"]+)"/) || [])[1];
    expect(idOf(a)).toBeTruthy();
    expect(idOf(a)).not.toBe(idOf(b));
    expect(a).toContain('url(#' + idOf(a) + ')');
  });
});

describe('v2.22.0 maskable PWA icons', () => {
  function ihdr(path) {
    const b = readFileSync(new URL(path, import.meta.url));
    expect(b.slice(0, 8).toString('binary')).toBe('\u0089PNG\r\n\u001a\n');
    return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  }

  it('provides 192 and 512 maskable PNGs', () => {
    expect(existsSync(new URL('../icons/icon-192-maskable.png', import.meta.url))).toBe(true);
    expect(existsSync(new URL('../icons/icon-512-maskable.png', import.meta.url))).toBe(true);
    expect(ihdr('../icons/icon-192-maskable.png')).toEqual({ w: 192, h: 192 });
    expect(ihdr('../icons/icon-512-maskable.png')).toEqual({ w: 512, h: 512 });
  });

  it('manifest points the maskable purpose at the dedicated files', () => {
    expect(manifest).toContain('"purpose": "maskable"');
    expect(manifest).toContain('icons/icon-192-maskable.png');
    expect(manifest).toContain('icons/icon-512-maskable.png');
    expect(manifest.match(/"purpose":\s*"maskable"/g).length).toBe(2);
  });
});

describe('v2.22.0 repository cleanup', () => {
  it('.gitignore excludes .DS_Store', () => {
    if (!gitignore) return; // extracted archive without dotfiles — nothing to check
    expect(gitignore).toContain('.DS_Store');
  });

  it('no archived version folders, ZIPs or .DS_Store are tracked in git', () => {
    if (!hasGitMetadata) return; // extracted archive — nothing to check against
    const tracked = execSync('git ls-files', { encoding: 'utf8' });
    expect(tracked).not.toMatch(/^Momentum-Planner-v2\.8/m);
    expect(tracked).not.toMatch(/\.zip$/m);
    expect(tracked).not.toMatch(/\.DS_Store$/m);
  });

  it('Pages workflow publishes a staged production directory', () => {
    const wfPath = new URL('../.github/workflows/deploy-pages.yml', import.meta.url);
    if (!existsSync(wfPath)) return; // extracted archive without CI config
    const wf = readFileSync(wfPath, 'utf8');
    expect(wf).toContain('path: _site');
    expect(wf).toContain('cp index.html manifest.webmanifest sw.js _site/');
  });
});

describe('v2.22.0 CSS consolidation', () => {
  it('removed the duplicate .note-card:hover block', () => {
    expect(css.match(/\.note-card:hover/g).length).toBe(1);
  });

  it('no dead recommendation-card CSS remains', () => {
    expect(css).not.toContain('.reco-card');
  });

  it('disabled controls have explicit states', () => {
    expect(css).toContain('.btn:disabled');
    expect(css).toContain('.input:disabled');
  });
});
