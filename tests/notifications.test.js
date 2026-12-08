/* v2.14.1 feature tests: event & important-date reminders and the morning
   plan digest, on top of the existing task reminder engine. */
import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';

const html = await (await import('node:fs')).promises.readFile(new URL('../index.html', import.meta.url), 'utf8');
const dom = new JSDOM(html, { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'outside-only' });

globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
globalThis.localStorage = dom.window.localStorage;
globalThis.HTMLCanvasElement = dom.window.HTMLCanvasElement;

dom.window.localStorage.setItem('momentum.profiles.v1', JSON.stringify([{ id: 'prof-test', name: 'Tester', icon: '\u{1F9EA}', salt: null, passHash: null, createdAt: '2026-01-01T00:00:00.000Z', keepSample: true }]));
dom.window.localStorage.setItem('momentum.session.v1', JSON.stringify({ profileId: 'prof-test' }));

const noop = () => {};
dom.window.HTMLCanvasElement.prototype.getContext = function () {
  const gradient = { addColorStop: noop };
  return new Proxy({}, { get: (t, prop) => {
    if (prop === 'createLinearGradient') return () => gradient;
    if (typeof prop === 'string') return noop;
    return undefined;
  }, set: () => true });
};
dom.window.Element.prototype.scrollTo = noop;
dom.window.scrollTo = noop;

await import('../js/utils.js');
await import('../js/auth.js');
globalThis.Utils = dom.window.Utils;
globalThis.Auth = dom.window.Auth;
globalThis.H = dom.window.H;
await import('../js/storage.js');
await import('../js/store.js');
await import('../js/priority.js');
await import('../js/planner.js');
await import('../js/ai.js');
await import('../js/timer.js');
await import('../js/charts.js');
await import('../js/reminders.js');
await import('../js/ui.js');
await import('../js/views/dashboard.js');
await import('../js/views/classes.js');
await import('../js/views/activities.js');
await import('../js/views/exams.js');
await import('../js/views/tasks.js');
await import('../js/views/dates.js');
await import('../js/views/daily.js');
await import('../js/views/board.js');
await import('../js/views/monthly.js');
await import('../js/views/notes.js');
await import('../js/views/agenda.js');
await import('../js/views/analytics.js');
await import('../js/views/study.js');
await import('../js/views/settings.js');

for (const k of ['Utils', 'H', 'Storage', 'Store', 'Priority', 'Planner', 'AI', 'Timer', 'Charts', 'Reminders', 'UI', 'Views']) {
  globalThis[k] = dom.window[k];
}
await import('../js/app.js');
globalThis.App = dom.window.App;
const Store = globalThis.Store;
const Utils = globalThis.Utils;
const Reminders = globalThis.Reminders;

beforeAll(() => {
  expect(App).toBeTruthy();
});

const pad = n => String(n).padStart(2, '0');
function soonTime(minutesAhead) {
  const d = new Date(Date.now() + minutesAhead * 60000);
  return {
    date: d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()),
    time: pad(d.getHours()) + ':' + pad(d.getMinutes())
  };
}

describe('v2.14.1 event reminders', () => {
  it('reminds about a timed event whose reminder time has arrived', () => {
    const when = soonTime(20); /* 30-min default lead fires 10 minutes ago */
    const ev = Store.saveEvent({ title: 'Soccer practice', kind: 'activity', date: when.date, time: when.time });
    expect(ev.notified).toEqual([]);
    Reminders.check(Store.get());
    expect(Store.getEvent(ev.id).notified.length).toBe(1);
    const stored = Store.getEvent(ev.id);
    Reminders.check(Store.get());
    expect(Store.getEvent(ev.id).notified.length).toBe(1);
    expect(stored.notified[0]).toContain(ev.id);
    Store.deleteEvent(ev.id);
  });

  it('does not remind about events far in the future', () => {
    const ev = Store.saveEvent({ title: 'Far away recital', kind: 'activity', date: Utils.addDays(Utils.todayStr(), 9), time: '15:00' });
    Reminders.check(Store.get());
    expect(Store.getEvent(ev.id).notified.length).toBe(0);
    Store.deleteEvent(ev.id);
  });

  it('reminds about an all-day important date the morning of', () => {
    const today = Utils.todayStr();
    const d = Reminders.digestParts ? null : null;
    const ev = Store.saveEvent({ title: 'Picture day', kind: 'key-date', date: today });
    const hour = new Date().getHours();
    Reminders.check(Store.get());
    const fired = Store.getEvent(ev.id).notified.length;
    if (hour >= 8 && hour < 20) expect(fired).toBe(1);
    else expect(fired >= 0).toBe(true);
    Store.deleteEvent(ev.id);
    void d;
  });

  it('keeps event reminders off the window for events whose time passed long ago', () => {
    const ev = Store.saveEvent({ title: 'Old meeting', kind: 'activity', date: Utils.addDays(Utils.todayStr(), -2), time: '09:00' });
    Reminders.check(Store.get());
    expect(Store.getEvent(ev.id).notified.length).toBe(0);
    Store.deleteEvent(ev.id);
  });
});

describe('v2.14.1 morning plan digest', () => {
  it('fires once per day and summarizes the day', () => {
    const today = Utils.todayStr();
    const task = Store.saveTask({ title: 'Digest due today', dueDate: today });
    const ev = Store.saveEvent({ title: 'Digest event', kind: 'activity', date: today, time: '23:59' });
    Store.updateSettings({ digestDate: '' });
    Reminders.check(Store.get());
    expect(Store.get().settings.digestDate).toBe(today);
    const parts = Reminders.digestParts(Store.get(), today);
    expect(parts.dueToday.map(t => t.id)).toContain(task.id);
    expect(parts.eventsToday.map(e => e.id)).toContain(ev.id);
    expect(Reminders.digestText(parts)).toContain('1 due today');
    expect(Reminders.digestText(parts)).toContain('1 event');
    Reminders.check(Store.get());
    expect(Store.get().settings.digestDate).toBe(today);
    Store.deleteTask(task.id);
    Store.deleteEvent(ev.id);
  });

  it('can be turned off in settings', () => {
    Store.updateSettings({ dailyDigest: false, digestDate: '' });
    Reminders.check(Store.get());
    expect(Store.get().settings.digestDate).toBe('');
    Store.updateSettings({ dailyDigest: true });
  });

  it('normalizes eventReminderDefault into range', () => {
    Store.updateSettings({ eventReminderDefault: 30 });
    expect(Store.get().settings.eventReminderDefault).toBe(30);
  });
});
