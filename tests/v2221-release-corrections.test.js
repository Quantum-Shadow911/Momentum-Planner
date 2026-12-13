/* v2.24.0 — release corrections and final polish.
   Version consistency (app + electron + workflows), WCAG AA contrast for every
   accent × theme combination, brand master-source consistency, focus-visible
   coverage, non-color status cues, deployment gating, and desktop-app
   internet-requirement documentation. */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';

const css = readFileSync(new URL('../css/styles.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const epkg = JSON.parse(readFileSync(new URL('../electron/package.json', import.meta.url), 'utf8'));
const elock = JSON.parse(readFileSync(new URL('../electron/package-lock.json', import.meta.url), 'utf8'));
const mainJs = readFileSync(new URL('../electron/main.js', import.meta.url), 'utf8');
const offlineHtml = readFileSync(new URL('../electron/offline.html', import.meta.url), 'utf8');
const brand = readFileSync(new URL('../assets/brand.svg', import.meta.url), 'utf8');
const manifest = readFileSync(new URL('../manifest.webmanifest', import.meta.url), 'utf8');
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const testWf = readFileSync(new URL('../.github/workflows/test.yml', import.meta.url), 'utf8');
const pagesWf = readFileSync(new URL('../.github/workflows/deploy-pages.yml', import.meta.url), 'utf8');
const buildWf = readFileSync(new URL('../.github/workflows/build-app.yml', import.meta.url), 'utf8');
const icons = await import('../js/icons.js');
const Icon = icons.default || icons;

const V = '2.24.0';

function ratio(a, b) {
  const lum = (hex) => {
    const n = [1, 3, 5].map(i => {
      let c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * n[0] + 0.7152 * n[1] + 0.0722 * n[2];
  };
  const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

describe('v2.24.0 version consistency', () => {
  it('app, electron and lockfile share the release version', () => {
    expect(pkg.version).toBe(V);
    expect(epkg.version).toBe(V);
    expect(elock.version).toBe(V);
  });

  it('service worker cache and app shell are version-stamped', () => {
    const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
    expect(sw).toContain('momentum-v' + V);
    expect(html).toContain('?v=' + V);
  });

  it('desktop workflow tags and release notes use the release version', () => {
    expect(buildWf).toContain('tag_name: app-v' + V);
    expect(buildWf).toContain('Momentum (v' + V + ')');
    expect(buildWf).toContain('Momentum-' + V + '-universal.dmg');
    expect(buildWf).toContain('Momentum-Setup-' + V + '.exe');
  });

  it('electron-builder artifact names match the release notes', () => {
    expect(epkg.build.mac.artifactName).toBe('Momentum-${version}-${arch}.${ext}');
    expect(epkg.build.win.artifactName).toBe('Momentum-Setup-${version}.${ext}');
  });

  it('desktop builds install reproducibly with npm ci from a committed lockfile', () => {
    expect(existsSync(new URL('../electron/package-lock.json', import.meta.url))).toBe(true);
    expect((buildWf.match(/run: npm ci/g) || []).length).toBe(2);
    expect(buildWf).not.toContain('run: npm install');
  });

  it('release notes have no duplicated Mac install sections', () => {
    expect((buildWf.match(/## Mac install/g) || []).length).toBe(2); // one per job body
    expect(buildWf).not.toContain('## First open on Mac');
    expect((buildWf.match(/## Internet requirement/g) || []).length).toBe(2);
  });
});

describe('v2.24.0 deployment safety', () => {
  it('Pages deployment is gated on a passing test job', () => {
    expect(pagesWf).toContain('  test:');
    expect(pagesWf).toContain('needs: test');
    expect(pagesWf).toContain('run: npm test');
  });

  it('Pages still publishes only the curated production directory', () => {
    expect(pagesWf).toContain('cp index.html manifest.webmanifest sw.js _site/');
    expect(pagesWf).toContain('path: _site');
  });

  it('CI pins a Node release compatible with jsdom 31', () => {
    expect(pkg.engines.node).toContain('22.22.2');
    expect((testWf.match(/node-version: 22/g) || []).length).toBe(1);
    expect(pagesWf).toContain('node-version: 22');
  });

  it('gitignore excludes env files, build output and test artifacts', () => {
    const gi = readFileSync(new URL('../.gitignore', import.meta.url), 'utf8');
    for (const entry of ['.env', '_site/', 'electron/dist/', 'coverage/', '*.log']) {
      expect(gi).toContain(entry);
    }
  });
});

describe('v2.24.0 desktop app behavior', () => {
  it('documents the internet requirement explicitly', () => {
    expect(mainJs).toContain('INTERNET REQUIREMENT');
    expect(mainJs).toContain('needs an internet connection');
    expect(offlineHtml).toContain('Momentum needs internet');
    expect(offlineHtml).toContain('Try again');
  });

  it('keeps the Electron security configuration restrictive', () => {
    expect(mainJs).toContain('contextIsolation: true');
    expect(mainJs).toContain('nodeIntegration: false');
    expect(mainJs).toContain('sandbox: true');
    expect(mainJs).toContain('will-navigate');
    expect(mainJs).toContain('setWindowOpenHandler');
    // external links only open via the system browser when they are http(s)
    expect(mainJs).toContain('/^https?:\\/\\//i.test(url)');
    // in-window navigation is limited to the hosted planner origin
    expect(mainJs).toContain('url.startsWith(LIVE)');
  });

  it('offline.html is actually used as the load-failure fallback', () => {
    expect(mainJs).toContain("loadFile('offline.html')");
    expect(epkg.build.files).toContain('offline.html');
  });
});

describe('v2.24.0 brand master source', () => {
  const BOLT = 'M27.5 8 15 27h7.6L20 40l13-19.2h-7.7L30.2 8Z';

  it('assets/brand.svg, the icon mark and the favicon share one bolt path', () => {
    expect(brand).toContain(BOLT);
    expect(Icon.mark(24)).toContain(BOLT);
    expect(html).toContain(BOLT);
  });

  it('all manifest icon files exist on disk', () => {
    for (const m of JSON.parse(manifest).icons) {
      expect(existsSync(new URL('../' + m.src, import.meta.url)), m.src).toBe(true);
    }
  });
});

describe('v2.24.0 accessibility', () => {
  it('every accent in light theme keeps white button text at WCAG AA', () => {
    const accents = {
      indigo: '#5a5ee8', turquoise: '#0f766e', violet: '#7c3aed',
      sunset: '#c2410c', ocean: '#0369a1', rose: '#e11d48'
    };
    for (const [name, hex] of Object.entries(accents)) {
      expect(ratio('#ffffff', hex), name + ' light accent vs white').toBeGreaterThanOrEqual(4.5);
    }
    // values in CSS must match the audited ones
    expect(css).toContain('--accent: #0f766e');
    expect(css).toContain('--accent: #c2410c');
    expect(css).toContain('--accent: #0369a1');
  });

  it('every accent in dark theme keeps accent-on-surface text at WCAG AA', () => {
    const darkAccents = {
      indigo: '#818cf8', turquoise: '#2dd4bf', violet: '#a78bfa',
      sunset: '#fb923c', ocean: '#38bdf8', rose: '#fb7185'
    };
    const surfaces = ['#0f1220', '#191d31', '#1f2439'];
    for (const [name, hex] of Object.entries(darkAccents)) {
      for (const s of surfaces) {
        expect(ratio(hex, s), name + ' ' + hex + ' on ' + s).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('focus-visible rings cover buttons, icon buttons, nav and inputs', () => {
    expect(css).toContain(':focus-visible');
    expect(css).toContain('.btn:focus-visible, .icon-btn:focus-visible, .nav-item:focus-visible');
    expect(css).toContain('.input:focus-visible, .select:focus-visible, .textarea:focus-visible');
  });

  it('reduced-motion preferences are respected', () => {
    expect((css.match(/prefers-reduced-motion/g) || []).length).toBeGreaterThanOrEqual(3);
  });

  it('Now/Next status is conveyed by text, not color alone', () => {
    const nn = readFileSync(new URL('../js/nownext.js', import.meta.url), 'utf8');
    for (const label of ['NOW', 'NEXT', 'UPCOMING', 'OVERDUE', 'ANYTIME']) {
      expect(nn).toContain("'" + label + "'");
    }
  });
});

describe('v2.24.0 documentation accuracy', () => {
  it('README no longer claims nothing is ever sent anywhere', () => {
    expect(readme).not.toContain('nothing is sent anywhere');
  });

  it('README explains local storage vs external AI processing', () => {
    expect(readme).toContain("Velocity's AI features explicitly send");
    expect(readme).toContain('external AI');
    expect(readme).toContain('localStorage');
  });

  it('README documents the desktop internet requirement', () => {
    expect(readme).toContain('needs an internet connection');
  });
});
