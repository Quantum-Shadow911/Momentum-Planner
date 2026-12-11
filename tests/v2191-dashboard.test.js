/* v2.19.1 — Dashboard is a live homepage: the plan-vs-actual timeline, week
   numbers (percentages + 7-day bars) and carryover are always visible without
   pressing anything. */
import { describe, it, expect } from 'vitest';
import { bootApp } from './helpers/boot.js';
const boot = await bootApp();
const { Store, dom } = boot;
const w = dom.window;
const Utils = w.Utils;
const Timeline = w.Timeline;
const App = w.App;
const today = () => Utils.todayStr();

function renderDashboard() {
  const host = document.getElementById('view') || document.body;
  App.go('dashboard');
  return document;
}

function addTodayTask(fields) {
  return Store.saveTask(Object.assign({
    title: 'Dash test task',
    startDate: today(),
    startTime: '09:00',
    durationMin: 60
  }, fields));
}

describe('v2.19.1 live dashboard', () => {
  it('shows the plan-vs-actual timeline inline on the homepage with no clicks', () => {
    const t = addTodayTask({ title: 'Inline timeline task', startTime: '10:00' });
    renderDashboard();
    const card = document.querySelector('#dashTimelineCard');
    expect(card).toBeTruthy();
    const inline = document.querySelector('#dashTimelineInline');
    expect(inline).toBeTruthy();
    expect(inline.querySelector('.tl-heads')).toBeTruthy();
    expect(inline.querySelector('.tl-row')).toBeTruthy();
    expect(inline.textContent).toContain('Inline timeline task');
    /* today's view carries the live current-time line */
    expect(inline.querySelector('.tl-now')).toBeTruthy();
    expect(inline.textContent).toContain('Current time');
    /* no dead buttons inline: the only action is opening the full timeline */
    expect(inline.querySelectorAll('.tl-log').length).toBe(0);
    expect(inline.querySelector('[data-tl-full]')).toBeTruthy();
    Store.deleteTask(t.id);
  });

  it('shows week numbers: percentages and a 7-day planned-vs-actual bar chart', () => {
    renderDashboard();
    const wn = document.querySelector('#dashWeekNumbers');
    expect(wn).toBeTruthy();
    /* 7 day rows, each with a planned bar and an actual bar */
    expect(wn.querySelectorAll('.wn-day').length).toBe(7);
    expect(wn.querySelectorAll('.wn-bar.wn-planned').length).toBe(7);
    expect(wn.querySelectorAll('.wn-bar.wn-actual').length).toBe(7);
    /* KPI percentages are visible */
    expect(wn.textContent).toMatch(/of today done/);
    expect(wn.textContent).toMatch(/of this week's deadlines done/);
    expect(wn.textContent).toMatch(/focus time vs plan today/);
  });

  it('reflects real recorded time in the percentages and bars', () => {
    const t = addTodayTask({ title: 'Focus evidence task', startTime: '11:00', durationMin: 60 });
    Store.logManualTime(today(), { taskId: t.id, start: Utils.parseDate(today()).toISOString().slice(0, 11) + '11:00', end: Utils.parseDate(today()).toISOString().slice(0, 11) + '11:30' });
    renderDashboard();
    const wn = document.querySelector('#dashWeekNumbers');
    const todayRow = wn.querySelectorAll('.wn-day')[6];
    expect(todayRow).toBeTruthy();
    expect(todayRow.textContent).toContain('today');
    /* today's actual bar has width and today's row shows 50% (30 of 60 min) */
    const actualBar = todayRow.querySelector('.wn-bar.wn-actual');
    expect(actualBar).toBeTruthy();
    expect(todayRow.querySelector('.wn-pct').textContent).toBe('50%');
    /* the timeline inline card shows the actual time too */
    const inline = document.querySelector('#dashTimelineInline');
    expect(inline.textContent).toContain('30m actual');
    Store.deleteTask(t.id);
  });

  it('refreshes the inline timeline automatically without user action', () => {
    const t = addTodayTask({ title: 'Refresh timeline task', startTime: '13:00' });
    renderDashboard();
    const inline = document.querySelector('#dashTimelineInline');
    expect(Timeline.refreshInline).toBeTruthy();
    expect(inline.querySelector('.tl-row')).toBeTruthy();
    Timeline.refreshInline();
    /* still the same live card, freshly rendered with rows intact */
    expect(inline.querySelector('.tl-row')).toBeTruthy();
    expect(inline.textContent).toContain('Refresh timeline task');
    expect(inline.querySelector('[data-tl-full]')).toBeTruthy();
    Store.deleteTask(t.id);
  });

  it('surfaces yesterday\u2019s unfinished work on the homepage (carryover)', () => {
    const y = Utils.addDays(today(), -1);
    const t = Store.saveTask({ title: 'Carryover dash task', startDate: y, dueDate: Utils.addDays(today(), 2) });
    renderDashboard();
    const co = document.querySelector('#dashCarryover');
    expect(co).toBeTruthy();
    expect(co.textContent).toContain('Needs attention');
    expect(co.textContent).toContain('Carryover dash task');
    Store.deleteTask(t.id);
  });

  it('no duplicate HTML ids are introduced by the new dashboard sections', () => {
    renderDashboard();
    const ids = [...document.querySelectorAll('[id]')].map(e => e.id);
    const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
    expect(dupes).toEqual([]);
  });
});
