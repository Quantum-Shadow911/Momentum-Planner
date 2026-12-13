/* v2.24.0 — Phase 6 dashboard refinement: collapsible secondary panels, a
   compact two-column KPI strip on tablet/mobile, optional non-punitive streak,
   and the full monthly calendar folded away behind a full-calendar link. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { bootApp } from './helpers/boot.js';
const { Store, dom } = await bootApp();
const w = dom.window;
const App = w.App;
const settle = (ms = 60) => new Promise(r => setTimeout(r, ms));

describe('v2.24.0 dashboard refinement', () => {
  it('secondary panels are collapsible <details> with accessible summaries', async () => {
    App.go('dashboard');
    await settle();
    const host = w.document.getElementById('viewHost');
    const week = host.querySelector('#dashWeekCard');
    const timeline = host.querySelector('#dashTimelineCard');
    expect(week.tagName).toBe('DETAILS');
    expect(week.open).toBe(true); /* weekly numbers stay visible */
    expect(week.querySelector('summary')).toBeTruthy();
    expect(timeline.tagName).toBe('DETAILS');
    expect(timeline.open).toBe(false); /* secondary, collapsed by default */
    const folds = host.querySelectorAll('details.dash-fold');
    expect(folds.length).toBeGreaterThanOrEqual(3);
  });

  it('the full monthly calendar is folded with a Full calendar link, not removed', async () => {
    App.go('dashboard');
    await settle();
    const host = w.document.getElementById('viewHost');
    const cal = host.querySelector('.cal-center');
    expect(cal).toBeTruthy();
    expect(cal.tagName).toBe('DETAILS');
    expect(cal.open).toBe(false);
    const link = cal.querySelector('[data-go="dates"]');
    expect(link).toBeTruthy();
    expect(link.textContent).toMatch(/Full calendar/);
    /* the mini calendar still exists inside (nothing deleted) */
    expect(cal.querySelector('#miniCal')).toBeTruthy();
  });

  it('action buttons inside summaries do not toggle the fold', async () => {
    App.go('dashboard');
    await settle();
    const host = w.document.getElementById('viewHost');
    const week = host.querySelector('#dashWeekCard');
    const before = week.open;
    const review = week.querySelector('#dashReview');
    review.click();
    await settle(30);
    expect(week.open).toBe(before); /* stopPropagation guard keeps it unchanged */
  });

  it('quick add keeps the due date blank by default', async () => {
    App.go('dashboard');
    await settle();
    const host = w.document.getElementById('viewHost');
    const date = host.querySelector('#dashQuickDate');
    expect(date.value).toBe('');
  });

  it('the streak chip is optional: turning the setting off removes it, on restores the behavior', async () => {
    App.go('dashboard');
    await settle();
    const host = w.document.getElementById('viewHost');
    const had = !!host.querySelector('.streak-chip');
    Store.updateSettings({ showStreak: false });
    await settle();
    expect(host.querySelector('.streak-chip')).toBeFalsy();
    Store.updateSettings({ showStreak: true });
    await settle();
    expect(!!host.querySelector('.streak-chip')).toBe(had); /* exactly the original visibility */
  });

  it('the KPI strip gets a two-column layout on tablet/mobile via CSS', () => {
    const css = readFileSync(new URL('../css/styles.css', import.meta.url), 'utf8');
    expect(css).toMatch(/@media \(max-width: 1024px\)[\s\S]*?\.dashboard-stats\s*\{[^}]*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
  });

  it('the streak setting exists with a default-on migration', () => {
    expect(Store.get().settings.showStreak).toBe(true);
  });
});
