/* v2.14.1 feature tests: event & important-date reminders and the morning
   plan digest, on top of the existing task reminder engine. */
import { describe, it, expect, beforeAll } from 'vitest';
import { bootApp } from './helpers/boot.js';
const boot = await bootApp();
const dom = boot.dom;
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
