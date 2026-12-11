/* v2.17.0 Phase 1 — WCAG AA text contrast in both themes.
   Parses the real custom properties out of css/styles.css and computes
   WCAG 2.x relative-luminance contrast ratios for ordinary text. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../css/styles.css', import.meta.url), 'utf8');

function blockVars(re) {
  const m = css.match(re);
  expect(m, 'css block ' + re + ' exists').toBeTruthy();
  const vars = {};
  for (const mm of m[1].matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) vars[mm[1]] = mm[2].toLowerCase();
  return vars;
}

const root = blockVars(/:root\s*\{([\s\S]*?)\n\}/);
const light = blockVars(/html\[data-theme="light"\]\s*\{([\s\S]*?)\n\}/);
const dark = blockVars(/html\[data-theme="dark"\]\s*\{([\s\S]*?)\n\}/);

function lum(hex) {
  const n = [1, 3, 5].map(i => {
    let c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * n[0] + 0.7152 * n[1] + 0.0722 * n[2];
}
function ratio(a, b) {
  const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

const AA = 4.5;

describe('v2.17.0 text contrast meets WCAG AA (light theme)', () => {
  const surfaces = ['#f4f7fc', '#ffffff', '#f7f9fd', '#edf2fa'];
  for (const v of ['text', 'text-2', 'text-3']) {
    it(`${v} (${light[v]}) passes on every light surface`, () => {
      for (const s of surfaces) expect(ratio(light[v], s), `${light[v]} on ${s}`).toBeGreaterThanOrEqual(AA);
    });
  }
  it('primary button text (white on accent) passes', () => {
    expect(ratio('#ffffff', root.accent)).toBeGreaterThanOrEqual(AA);
  });
  it('danger button hover text (white on #dc2626) passes', () => {
    expect(css.includes('#dc2626')).toBe(true);
    expect(ratio('#ffffff', '#dc2626')).toBeGreaterThanOrEqual(AA);
  });
});

describe('v2.17.0 text contrast meets WCAG AA (dark theme)', () => {
  const surfaces = ['#111827', '#1b2433', '#202b3d', '#2a364b', '#151e2d'];
  for (const v of ['text', 'text-2', 'text-3']) {
    it(`${v} (${dark[v]}) passes on every dark surface`, () => {
      for (const s of surfaces) expect(ratio(dark[v], s), `${dark[v]} on ${s}`).toBeGreaterThanOrEqual(AA);
    });
  }
  it('accent text on dark surfaces passes', () => {
    for (const s of ['#111827', '#1b2433']) expect(ratio(dark.accent, s)).toBeGreaterThanOrEqual(AA);
  });
  it('dark primary button (bg-colored text on accent) and its hover pass', () => {
    expect(css).toMatch(/html\[data-theme="dark"\] \.btn-primary \{ background: var\(--accent\);/);
    expect(css).toMatch(/\.btn-primary:hover \{ background: #98a2fb;/);
    expect(ratio(dark.bg, dark.accent)).toBeGreaterThanOrEqual(AA);
    expect(ratio(dark.bg, '#98a2fb')).toBeGreaterThanOrEqual(AA);
  });
});
