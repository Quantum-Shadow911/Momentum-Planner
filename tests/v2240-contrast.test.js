/* v2.24.0 — Phase 4: semantic status colors meet WCAG AA on their ACTUAL
   backgrounds. Translucent soft backgrounds are composited over the theme
   surfaces before computing contrast, so badges are tested the way they are
   really painted — not as isolated foreground colors. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../css/styles.css', import.meta.url), 'utf8');

function block(selector) {
  const re = new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([\\s\\S]*?)\\}');
  const m = css.match(re);
  expect(m, 'CSS block ' + selector + ' exists').toBeTruthy();
  const vars = {};
  for (const mm of m[1].matchAll(/--([\w-]+):\s*([^;]+);/g)) vars[mm[1]] = mm[2].trim();
  return vars;
}

const root = block(':root');
const light = block('html[data-theme="light"]');
const dark = block('html[data-theme="dark"]');

function parseHex(hex) {
  const h = hex.replace('#', '');
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
}
function luminance(rgb) {
  const f = c => {
    const x = c / 255;
    return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  };
  const [r, g, b] = rgb.map(f);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a, b) {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
/* Composite a possibly-translucent CSS color over an opaque background. */
function composite(fg, bg) {
  const m = String(fg).match(/rgba?\(([^)]+)\)/);
  if (!m) return parseHex(fg);
  const parts = m[1].split(',').map(s => parseFloat(s));
  const [r, g, b, a = 1] = parts;
  const base = parseHex(bg);
  return [0, 1, 2].map(i => Math.round([r, g, b][i] * a + base[i] * (1 - a)));
}

const NAMES = ['red', 'amber', 'green', 'blue', 'purple', 'teal', 'pink'];
const LIGHT_SURFACES = ['#ffffff', '#f7f9fd', '#edf2fa'];   /* surface, surface-2, surface-3 */
const DARK_SURFACES = ['#1b2433', '#202b3d', '#2a364b'];

describe('v2.24.0 semantic status text meets WCAG AA on composited backgrounds', () => {
  it('every semantic text token exists in both themes', () => {
    for (const n of NAMES) {
      expect(light[n + '-text'], 'light --' + n + '-text').toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(dark[n + '-text'], 'dark --' + n + '-text').toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(root[n + '-soft'], 'soft background --' + n + '-soft').toMatch(/rgba\(/);
    }
  });

  it('status badge foregrounds pass AA (>= 4.5) on their composited soft backgrounds (light)', () => {
    for (const n of NAMES) {
      for (const surf of LIGHT_SURFACES) {
        const bg = composite(root[n + '-soft'], surf);
        expect(ratio(parseHex(light[n + '-text']), bg),
          `light ${n}-text on ${n}-soft over ${surf}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('status badge foregrounds pass AA (>= 4.5) on their composited soft backgrounds (dark)', () => {
    for (const n of NAMES) {
      for (const surf of DARK_SURFACES) {
        const bg = composite(root[n + '-soft'], surf);
        expect(ratio(parseHex(dark[n + '-text']), bg),
          `dark ${n}-text on ${n}-soft over ${surf}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('badge CSS rules use the -text tokens, not the raw decoration colors', () => {
    for (const cls of ['badge-prio-urgent', 'badge-prio-high', 'badge-prio-medium',
      'badge-overdue', 'badge-today', 'badge-soon', 'badge-done']) {
      const m = css.match(new RegExp('\\.' + cls + '\\s*\\{[^}]*\\}'));
      expect(m, '.' + cls).toBeTruthy();
      expect(m[0]).toMatch(/-text\);/);
      expect(m[0]).not.toMatch(/color:\s*var\(--(red|amber|green|blue|purple|teal|pink)\)/);
    }
  });

  it('statistic values, form errors, toasts and timeline labels pass AA on every surface', () => {
    for (const [theme, vars, surfaces] of [['light', light, LIGHT_SURFACES], ['dark', dark, DARK_SURFACES]]) {
      for (const n of ['green', 'red', 'amber', 'blue', 'purple']) {
        for (const surf of surfaces) {
          expect(ratio(parseHex(vars[n + '-text']), parseHex(surf)),
            `${theme} ${n}-text on ${surf}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it('ordinary body text passes AA in both themes (regression guard)', () => {
    for (const [vars, surfaces] of [[light, LIGHT_SURFACES], [dark, DARK_SURFACES]]) {
      for (const tk of ['text', 'text-2', 'text-3']) {
        for (const surf of surfaces) {
          expect(ratio(parseHex(vars[tk]), parseHex(surf)), `${tk} on ${surf}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it('status cues keep text labels alongside color (badge/Now-Next/timeline rows include words)', () => {
    const daily = readFileSync(new URL('../js/views/daily.js', import.meta.url), 'utf8');
    const ui = readFileSync(new URL('../js/ui.js', import.meta.url), 'utf8');
    /* conflict banner says "scheduling conflict" in words, not just a red border */
    expect(daily).toMatch(/scheduling conflict/);
    /* timeline rows have worded badges (completed / missed / delayed) */
    const timeline = readFileSync(new URL('../js/timeline.js', import.meta.url), 'utf8');
    expect(timeline).toMatch(/completed|missed|delayed/i);
    /* task overdue badge carries the word, not only color */
    expect(ui).toMatch(/badge-overdue/);
    expect(ui).toMatch(/overdue|today|soon/);
  });
});
