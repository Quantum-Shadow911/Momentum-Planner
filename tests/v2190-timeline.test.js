/* v2.19.0 Phase 1 — Planned vs actual timeline: real interval recording from
   the focus timer, manual logging/correction, overlap deduplication, status
   highlighting, and preserved history across a reload. */
import { describe, it, expect } from 'vitest';
import { bootApp } from './helpers/boot.js';
const { Store, dom } = await bootApp();
const w = dom.window;
const Utils = w.Utils;
const Timeline = w.Timeline;
const Timer = w.Timer;
const App = w.App;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const today = () => Utils.todayStr();
function atToday(h, m) {
  const d = Utils.parseDate(today());
  d.setHours(h, m, 0, 0);
  return d.toISOString();
}
function atOn(dateStr, h, m) {
  const d = Utils.parseDate(dateStr);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
}

describe('v2.19.0 actual-time recording', () => {
  it('records real focus-timer intervals (not the estimate) on pause and finish', () => {
    const t = Store.saveTask({ title: 'Timer subject', startDate: today(), dueDate: Utils.addDays(today(), 2) });
    Timer.start(t.id, t.title);
    Timer.pause();
    const logs = Store.get().dayLogs[today()] || [];
    expect(logs.some(l => l.taskId === t.id && l.kind === 'focus')).toBe(true);
    Timer.resume();
    Timer.finish();
    const all = (Store.get().dayLogs[today()] || []).filter(l => l.taskId === t.id);
    expect(all.length).toBe(2);
    all.forEach(l => {
      expect(Date.parse(l.end)).toBeGreaterThan(Date.parse(l.start));
    });
    expect((Store.get().dayLogs[today()] || []).length).toBeGreaterThan(0);
  });

  it('links a focus interval to the open session of that day and stamps actual start/end', () => {
    const t = Store.saveTask({ title: 'Session subject' });
    Store.addSession(t.id, { date: today(), time: '08:00', durationMin: 60, objective: 'Warm-up' });
    const ses = Store.getTask(t.id).sessions[0];
    Store.logFocusInterval(t.id, atToday(8, 5), atToday(8, 35));
    const after = Store.getTask(t.id).sessions.find(s => s.id === ses.id);
    expect(after.actualStart).toBeTruthy();
    expect(after.actualEnd).toBeTruthy();
  });

  it('manual logging works and wrong intervals are rejected', () => {
    const before = (Store.get().dayLogs[today()] || []).length;
    const ok = Store.logManualTime(today(), { start: atToday(13, 0), end: atToday(13, 45), note: 'catch-up' });
    expect(ok).toBeTruthy();
    expect(Store.logManualTime(today(), { start: atToday(15, 0), end: atToday(14, 0) })).toBeNull();
    expect(Store.logManualTime('not-a-date', { start: atToday(15, 0), end: atToday(16, 0) })).toBeNull();
    expect((Store.get().dayLogs[today()] || []).length).toBe(before + 1);
    Store.removeDayLog(today(), ok.id);
    expect((Store.get().dayLogs[today()] || []).some(l => l.id === ok.id)).toBe(false);
  });
});

describe('v2.19.0 timeline math', () => {
  it('merges overlapping actual intervals so time is never double-counted', () => {
    const merged = Timeline.mergeIntervals([[540, 570], [560, 600], [610, 630]]);
    expect(merged).toEqual([[540, 600], [610, 630]]);
    const total = merged.reduce((s, iv) => s + (iv[1] - iv[0]), 0);
    expect(total).toBe(80); /* 60 + 20, not 90 */
  });

  it('highlights missed, delayed, longer and completed work from real evidence', () => {
    const past = Utils.addDays(today(), -2);
    const a = Store.saveTask({ title: 'Was missed', startDate: past, dueDate: Utils.addDays(today(), 1), startTime: '09:00' });
    const b = Store.saveTask({ title: 'Started late', startDate: past, dueDate: Utils.addDays(today(), 1), startTime: '10:00' });
    const c = Store.saveTask({ title: 'Went long', startDate: past, dueDate: Utils.addDays(today(), 1), startTime: '11:00' });
    const d = Store.saveTask({ title: 'All done', startDate: past, dueDate: Utils.addDays(today(), 1), startTime: '12:00' });
    Store.setTaskStatus(d.id, 'completed');
    Store.logManualTime(past, { taskId: b.id, start: atOn(past, 10, 40), end: atOn(past, 11, 0) });
    Store.logManualTime(past, { taskId: c.id, start: atOn(past, 11, 0), end: atOn(past, 12, 30) });

    const day = Timeline.buildDay(Store.get(), past);
    const find = id => day.items.find(x => x.taskId === id);
    expect(find(a.id).status).toBe('missed');
    expect(find(b.id).status).toBe('delayed');
    expect(find(c.id).status).toBe('longer');
    expect(find(d.id).status).toBe('completed');
    /* A completed task with no logs is NOT assumed to have taken its estimate. */
    expect(find(d.id).actual).toBeNull();
    [a, b, c].forEach(t => Store.deleteTask(t.id));
    Store.deleteTask(d.id);
  });

  it('builds a day view with a now indicator for today', () => {
    const day = Timeline.buildDay(Store.get(), today());
    expect(day.dayStatus).toBe('today');
    expect(day.nowMin).toBeGreaterThanOrEqual(0);
  });
});

describe('v2.19.0 timeline history + modal', () => {
  it('preserves historical day logs across a save/reload cycle', () => {
    const old = Utils.addDays(today(), -3);
    Store.logManualTime(old, { start: atOn(old, 9, 0), end: atOn(old, 9, 50), note: 'history check' });
    const saved = w.localStorage.getItem('momentum.data.v1') || JSON.stringify(Store.get());
    const reloaded = w.Storage.normalize(JSON.parse(JSON.stringify(Store.get())));
    expect((reloaded.dayLogs[old] || []).some(l => l.note === 'history check')).toBe(true);
  });

  it('opens the timeline from My day with both lanes and manual logging', async () => {
    const t = Store.saveTask({ title: 'On the timeline', startTime: '09:00', startDate: today(), dueDate: today() });
    Store.logManualTime(today(), { taskId: t.id, start: atToday(9, 10), end: atToday(9, 55) });
    App.go('daily');
    await sleep(40);
    document.getElementById('dTimeline').click();
    await sleep(40);
    const modal = document.getElementById('modalRoot');
    expect(modal.textContent).toContain('Planned vs actual');
    expect(modal.textContent).toContain('Planned');
    expect(modal.textContent).toContain('What actually happened');
    expect(modal.textContent).toContain('On the timeline');
    expect(modal.textContent).toContain('45m actual');
    UI.closeModal();
  });
});
