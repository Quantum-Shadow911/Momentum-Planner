/* v2.19.2 — typography system: self-hosted Inter Variable (interface text)
   and Plus Jakarta Sans Variable (headings), tabular numerals for numeric data, a
   readable minimum font size, and system-font fallbacks for offline use. */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync, statSync } from 'node:fs';

const css = readFileSync(new URL('../css/styles.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

describe('v2.19.2 self-hosted variable fonts', () => {
  it('declares Inter Variable and Plus Jakarta Sans Variable with local woff2 sources', () => {
    expect(css).toMatch(/@font-face\s*\{[^}]*font-family:\s*'Inter Variable'[^}]*assets\/fonts\/inter-latin-wght-normal\.woff2/);
    expect(css).toMatch(/@font-face\s*\{[^}]*font-family:\s*'Plus Jakarta Sans Variable'[^}]*assets\/fonts\/plus-jakarta-sans-latin-wght-normal\.woff2/);
    expect(css).toMatch(/font-weight:\s*100 900/);
    expect(css).toMatch(/font-weight:\s*200 800/);
    expect(css.match(/font-display:\s*swap/g).length).toBe(4);
  });

  it('ships the font files in assets/fonts as real woff2 binaries', () => {
    for (const f of ['inter-latin-wght-normal.woff2', 'inter-latin-ext-wght-normal.woff2', 'plus-jakarta-sans-latin-wght-normal.woff2', 'plus-jakarta-sans-latin-ext-wght-normal.woff2']) {
      const p = new URL('../assets/fonts/' + f, import.meta.url);
      expect(existsSync(p), f + ' exists').toBe(true);
      const head = readFileSync(p).subarray(0, 4).toString('latin1');
      expect(head, f + ' has wOF2 magic').toBe('wOF2');
      expect(statSync(p).size).toBeGreaterThan(5000);
    }
  });

  it('no external font service is referenced', () => {
    expect(css).not.toMatch(/fonts\.googleapis|fonts\.gstatic|typekit|use\.typekit/);
    expect(html).not.toMatch(/fonts\.googleapis|fonts\.gstatic/);
  });
});

describe('v2.19.2 font stack and hierarchy', () => {
  it('body font prefers Inter Variable with system fallbacks', () => {
    expect(css).toMatch(/--font:\s*"Inter Variable",\s*"Inter",\s*"Segoe UI",\s*system-ui,\s*-apple-system,\s*"Helvetica Neue",\s*Arial,\s*sans-serif;/);
    expect(css).toMatch(/body\s*\{[^}]*font-family:\s*var\(--font\)/);
  });

  it('headings use Plus Jakarta Sans Variable via --font-heading', () => {
    expect(css).toMatch(/--font-heading:\s*"Plus Jakarta Sans Variable",\s*"Plus Jakarta Sans",\s*"Inter Variable",\s*"Inter",\s*"Segoe UI",\s*system-ui,\s*sans-serif;/);
    expect(css).toMatch(/h1,\s*h2,\s*h3,\s*h4\s*\{[^}]*font-family:\s*var\(--font-heading\)/);
    expect(css).toMatch(/\.card-title,\s*\.eyebrow\s*\{\s*font-family:\s*var\(--font-heading\);/);
  });

  it('headings keep a substantial variable weight (not thin)', () => {
    expect(css).toMatch(/h1,\s*h2,\s*h3,\s*h4\s*\{[^}]*font-weight:\s*650/);
  });

  it('uses tabular numerals for dates, times, countdowns and stats', () => {
    expect(css).toMatch(/font-variant-numeric:\s*tabular-nums/);
    const group = css.match(/\n\/\* Tabular numerals[^\n]*\n([^\n]+)\{/);
    expect(group, 'tabular-nums group rule exists').toBeTruthy();
    for (const sel of ['.stat-value', '.cal-day-num', '.tt-hour', '.timer-time']) {
      expect(group[1]).toContain(sel);
    }
  });
});

describe('v2.19.2 readability floor and loading', () => {
  it('has no font sizes below 11px', () => {
    expect(css.match(/font-size:\s*(?:9|10|10\.5)px/g)).toBeNull();
  });

  it('preloads the two primary latin fonts with crossorigin', () => {
    expect(html).toMatch(/<link rel="preload" href="assets\/fonts\/inter-latin-wght-normal\.woff2" as="font"[^>]*crossorigin>/);
    expect(html).toMatch(/<link rel="preload" href="assets\/fonts\/plus-jakarta-sans-latin-wght-normal\.woff2" as="font"[^>]*crossorigin>/);
  });

  it('stylesheet and asset cache are version-stamped to 2.19.2', () => {
    expect(html).toMatch(/css\/styles\.css\?v=2\.19\.2/);
    const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
    expect(sw).toMatch(/momentum-v2\.19\.2/);
  });
});
