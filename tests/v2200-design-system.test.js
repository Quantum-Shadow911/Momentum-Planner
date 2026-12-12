/* v2.21.0 — Phase 2 of the UI transformation: Lucide icon system, refined
   application shell (nav groups, collapsible sections, compact sidebar), and a
   centralized CSS design-token layer with de-duplicated theme definitions. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { bootApp } from './helpers/boot.js';

const css = readFileSync(new URL('../css/styles.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const boot = await bootApp();
const Icon = boot.Icon || globalThis.Icon;
const ICONS = ['home', 'calendar', 'calendar-days', 'list-checks', 'clipboard-list', 'clipboard-check',
  'book-open', 'file-text', 'trophy', 'graduation-cap', 'settings', 'search', 'moon', 'menu', 'plus',
  'chevron-down', 'chevron-right', 'panel-left-close', 'panel-left-open', 'lock', 'sparkles', 'music'];

describe('v2.21.0 Lucide icon system', () => {
  it('is a local module with no external icon CDN', () => {
    expect(html).toMatch(/js\/icons\.js/);
    expect(html).not.toMatch(/unpkg\.com\/lucide|cdn\.jsdelivr|lucide\.dev|iconify/);
  });

  it('renders stroke-based currentColor SVGs for every nav icon name', () => {
    expect(Icon).toBeTruthy();
    for (const name of ICONS) expect(Icon.has(name), name).toBe(true);
    const svg = Icon.svg('home', 17);
    expect(svg).toContain('<svg');
    expect(svg).toContain('stroke="currentColor"');
    expect(svg).toContain('width="17"');
    expect(Icon.svg('no-such-icon')).toBe('');
  });

  it('hydrates [data-icon] placeholders exactly once with accessible hiding', () => {
    const dom = new JSDOM('<body><span data-icon="check"></span><span data-icon="x"></span></body>');
    const doc = dom.window.document;
    Icon.hydrate(doc);
    const spans = doc.querySelectorAll('[data-icon]');
    expect(spans[0].querySelectorAll('svg').length).toBe(1);
    expect(spans[0].getAttribute('aria-hidden')).toBe('true');
    const afterFirst = doc.body.innerHTML;
    Icon.hydrate(doc);
    expect(doc.body.innerHTML).toBe(afterFirst);
  });
});

describe('v2.21.0 application shell', () => {
  it('renders 13 nav items in 5 labeled groups', () => {
    const items = [...document.querySelectorAll('.nav-item')];
    expect(items.length).toBe(13);
    const sections = [...document.querySelectorAll('.nav-section')].map(b => b.dataset.section);
    expect(sections).toEqual(['Overview', 'Plan', 'School', 'Study', 'Insights']);
    expect(sections.length).toBe(new Set(sections).size);
    // every item carries a Lucide icon placeholder and a text label
    for (const item of items) {
      expect(item.querySelector('[data-icon]'), item.dataset.view).toBeTruthy();
      expect(item.querySelector('.nav-label')?.textContent.trim().length).toBeGreaterThan(0);
    }
  });

  it('navigation uses icons, not emoji', () => {
    const nav = document.getElementById('sideNav');
    const emoji = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u;
    expect(emoji.test(nav.innerHTML)).toBe(false);
  });

  it('the duplicated quick settings button is gone; compact toggle exists', () => {
    expect(document.getElementById('settingsQuickBtn')).toBeNull();
    const compact = document.getElementById('compactToggle');
    expect(compact).toBeTruthy();
    expect(compact.getAttribute('aria-label')).toMatch(/compact/i);
  });

  it('compact sidebar toggles a body class and persists', () => {
    const compact = document.getElementById('compactToggle');
    compact.click();
    expect(document.body.classList.contains('sidebar-compact')).toBe(true);
    expect(compact.getAttribute('aria-pressed')).toBe('true');
    expect(window.localStorage.getItem('momentum.compactSidebar')).toBe('1');
    compact.click();
    expect(document.body.classList.contains('sidebar-compact')).toBe(false);
    expect(window.localStorage.getItem('momentum.compactSidebar')).toBe('0');
  });

  it('collapsing a nav section persists', () => {
    const plan = document.querySelector('.nav-section[data-section="Plan"]');
    expect(plan).toBeTruthy();
    plan.click();
    expect(JSON.parse(window.localStorage.getItem('momentum.navCollapsed') || '{}').Plan).toBe(true);
  });

  it('icon-only controls expose accessible names', () => {
    for (const id of ['menuBtn', 'assistantBtn', 'quickAddBtn', 'compactToggle']) {
      const el = document.getElementById(id);
      expect(el, id).toBeTruthy();
      const named = el.getAttribute('aria-label') || el.textContent.trim() || el.title;
      expect(String(named).length).toBeGreaterThan(0);
    }
  });
});

describe('v2.21.0 design-token layer (CSS)', () => {
  it('defines one spacing scale, radius scale and z-index scale', () => {
    for (const t of ['--space-1', '--space-2', '--space-3', '--space-4', '--space-5', '--space-6',
      '--radius-xs', '--radius-md', '--radius-lg', '--radius-xl',
      '--z-topbar', '--z-sidebar', '--z-modal', '--z-toast', '--z-max']) {
      expect(css).toContain(t + ':');
    }
  });

  it('uses z-index tokens instead of ad-hoc literals', () => {
    const raw = css.match(/z-index:\s*\d+/g) || [];
    expect(raw.every(z => z === 'z-index: 1'), 'only the local z-index: 1 stacking helper may remain: ' + raw.join(', ')).toBe(true);
  });

  it('theme and shell components are defined once (no layered overrides)', () => {
    expect(css.match(/:root\s*\{/g).length).toBeLessThanOrEqual(2);
    expect(css.match(/html\[data-theme="light"\]\s*\{/g).length).toBe(1);
    expect(css.match(/html\[data-theme="dark"\]\s*\{/g).length).toBe(1);
    // Anchor at line start so scoped refinements like `.dashboard-stats .stat`
    // (intentional contextual sizing) are allowed, while a second standalone
    // `.stat { }` component definition still fails.
    for (const sel of ['\\.btn-sm\\s*\\{', '\\.page-head\\s*\\{', '\\.stat\\s*\\{', '\\.settings-row\\s*\\{']) {
      expect((css.match(new RegExp('^' + sel, 'gm')) || []).length).toBe(1);
    }
  });

  it('keeps the focus-visible system and adds component-level rings', () => {
    expect((css.match(/:focus-visible/g) || []).length).toBeGreaterThanOrEqual(3);
    expect(css).toContain('--focus-ring:');
  });

  it('ships compact-sidebar and tooltip components', () => {
    expect(css).toMatch(/body\.sidebar-compact \.sidebar\s*\{/);
    expect(css).toMatch(/\[data-tip\]:hover::after/);
    expect(css).toMatch(/\.nav-icon svg,\s*\[data-icon\] svg\s*\{\s*display:\s*block/);
  });

  it('typography stays Plus Jakarta Sans + Inter with no Manrope', () => {
    expect(css).toMatch(/--font-heading:\s*"Plus Jakarta Sans Variable"/);
    expect(css).toMatch(/--font:\s*"Inter Variable"/);
    expect(css).not.toMatch(/Manrope/i);
    expect(css).toMatch(/font-variant-numeric:\s*tabular-nums/);
  });
});
