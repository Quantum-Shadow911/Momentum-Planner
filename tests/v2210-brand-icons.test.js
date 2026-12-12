/* v2.21.0 — Phase A: brand identity and iconography.
   Original SVG lightning-bolt brand mark everywhere (sidebar, login, favicon,
   PWA, desktop), Lucide icon registry 40 -> 99, and emoji used as interface
   icons replaced across all views with data-icon placeholders. */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { bootApp } from './helpers/boot.js';

const css = readFileSync(new URL('../css/styles.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const manifest = readFileSync(new URL('../manifest.webmanifest', import.meta.url), 'utf8');
const brand = readFileSync(new URL('../assets/brand.svg', import.meta.url), 'utf8');
const boot = await bootApp();
const Icon = boot.Icon || globalThis.Icon;

const BOLT = 'M27.5 8 15 27h7.6L20 40l13-19.2h-7.7L30.2 8Z';

describe('v2.21.0 brand mark', () => {
  it('Icon.mark() renders an accessible gradient bolt tile at any size', () => {
    const m = Icon.mark(38);
    expect(m).toContain('<svg');
    expect(m).toContain('aria-label="Momentum"');
    expect(m).toContain('#4f46e5');
    expect(m).toContain('#6d70f2');
    expect(m).toContain('width="38"');
    expect(Icon.mark(20)).toContain('width="20"');
  });

  it('assets/brand.svg is the same original bolt', () => {
    expect(existsSync(new URL('../assets/brand.svg', import.meta.url))).toBe(true);
    expect(brand).toContain(BOLT);
    expect(brand).toContain('#4f46e5');
  });

  it('hydrate fills [data-mark] placeholders exactly once', () => {
    const dom = new JSDOM('<body><span class="brand-mark" data-mark data-size="34"></span></body>');
    const doc = dom.window.document;
    Icon.hydrate(doc);
    const el = doc.querySelector('[data-mark]');
    expect(el.querySelector('svg')).toBeTruthy();
    expect(el.querySelector('svg').getAttribute('aria-label')).toBe('Momentum');
    const afterFirst = doc.body.innerHTML;
    Icon.hydrate(doc);
    expect(doc.body.innerHTML).toBe(afterFirst);
  });

  it('the mark is used in the sidebar and login screen, not an emoji logo', () => {
    expect(html).toMatch(/brand-mark[^>]*data-mark/);
    expect(html).not.toMatch(/class="brand-mark">\u26a1/);
  });

  it('favicon is the bolt SVG data URI (no emoji)', () => {
    expect(html).toMatch(/<link rel="icon" href="data:image\/svg\+xml/);
    expect(html).toContain('%234f46e5');
    expect(html).toContain('M27.5 8 15 27h7.6L20 40l13-19.2h-7.7L30.2 8Z');
  });
});

describe('v2.21.0 PWA / desktop icons', () => {
  const pngs = ['icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
  it('generates 180/192/512 px PNG icons from the bolt mark', () => {
    const sizes = { 'icons/icon-180.png': 180, 'icons/icon-192.png': 192, 'icons/icon-512.png': 512 };
    for (const p of pngs) {
      const buf = readFileSync(new URL('../' + p, import.meta.url));
      // PNG signature + IHDR width/height (big-endian at offsets 16 and 20)
      expect(buf.slice(1, 4).toString()).toBe('PNG');
      expect(buf.readUInt32BE(16)).toBe(sizes[p]);
      expect(buf.readUInt32BE(20)).toBe(sizes[p]);
    }
  });

  it('manifest uses the indigo identity and lists the icons', () => {
    expect(manifest).toContain('"theme_color": "#5a5ee8"');
    expect(manifest).toContain('"background_color": "#f4f7fc"');
    expect(manifest).toContain('icon-192.png');
    expect(manifest).toContain('icon-512.png');
  });

  it('index.html theme-color matches the brand indigo', () => {
    expect(html).toContain('<meta name="theme-color" content="#5a5ee8">');
  });
});

describe('v2.21.0 icon registry', () => {
  it('holds at least 95 Lucide-style icons', () => {
    expect(Icon.names().length).toBeGreaterThanOrEqual(95);
  });

  it('new Phase A icons exist and render', () => {
    for (const name of ['circle', 'circle-dot', 'list', 'link', 'rotate-cw', 'rotate-ccw',
      'highlighter', 'eraser', 'image', 'camera', 'layers', 'scale', 'flask-conical',
      'repeat', 'hand', 'mail', 'bot', 'key-round', 'paperclip']) {
      expect(Icon.has(name), name).toBe(true);
      expect(Icon.svg(name, 12)).toContain('<svg');
    }
  });
});

describe('v2.21.0 views use data-icon placeholders, not emoji', () => {
  it('dashboard renders section titles with icon spans', () => {
    const titles = [...document.querySelectorAll('#viewHost .card-title')].map(t => t.innerHTML).join('');
    expect(titles).toContain('data-icon=');
  });

  it('openModal hydrates icon placeholders inside modal bodies', async () => {
    const UI = boot.UI || globalThis.UI;
    const modal = UI.openModal({ title: 'Icon test', body: '<span data-icon="check"></span>', buttons: [] });
    expect(modal.querySelector('[data-icon] svg')).toBeTruthy();
    modal.remove();
  });
});

describe('v2.21.0 CSS wiring for icons and mark', () => {
  it('styles [data-icon] spans and the brand mark svg', () => {
    expect(css).toContain('.brand-mark svg');
    expect(css).toContain('[data-icon]');
    expect(css).toContain('.card-title [data-icon]');
    expect(css).toContain('.empty-icon svg');
  });

  it('index.html loads the sidebar brand mark placeholder', () => {
    expect(html).toContain('data-mark');
  });
});
