/* v2.19.0 Phase 1 — Carryover workflow: find yesterday's unfinished work,
   decide once, preserve deadlines, never duplicate, keep history. */
import { describe, it, expect } from 'vitest';
import { bootApp } from './helpers/boot.js';
const { Store, dom } = await bootApp();
const w = dom.window;
const Utils = w.Utils;
const Carryover = w.Carryover;
const App = w.App;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const today = () => Utils.todayStr();
const yesterday = () => Utils.addDays(today(), -1);

describe('v2.19.0 carryover detection', () => {
  it('finds unfinished tasks that were due yesterday (or earlier) with how overdue they are', () => {
    const t = Store.saveTask({ title: 'Old worksheet', dueDate: yesterday(), startDate: yesterday() });
    const list = Carryover.list(Store.get(), today());
    const hit = list.find(x => x.taskId === t.id);
    expect(hit, 'overdue task is listed').toBeTruthy();
    expect(hit.dueDate).toBe(yesterday());
    expect(hit.daysLate).toBeGreaterThanOrEqual(1);
    Store.deleteTask(t.id);
  });

  it('finds undone study sessions scheduled yesterday', () => {
    const t = Store.saveTask({ title: 'Essay reading' });
    Store.addSession(t.id, { date: yesterday(), time: '16:00', durationMin: 30, objective: 'Read ch. 2' });
    const ses = Store.getTask(t.id).sessions[0];
    const list = Carryover.list(Store.get(), today());
    const hit = list.find(x => x.sessionId === ses.id);
    expect(hit, 'session is listed').toBeTruthy();
    expect(hit.kind).toBe('session');
    expect(hit.time).toBe('16:00');
    Store.deleteTask(t.id);
  });

  it('ignores work that is still on time (due today or later)', () => {
    const t = Store.saveTask({ title: 'Still fine', dueDate: Utils.addDays(today(), 2) });
    const list = Carryover.list(Store.get(), today());
    expect(list.find(x => x.taskId === t.id)).toBeUndefined();
    Store.deleteTask(t.id);
  });
});

describe('v2.19.0 carryover decisions', () => {
  it('keep-today moves the work date but PRESERVES the original due date, without duplicating', () => {
    const before = Store.get().tasks.length;
    const t = Store.saveTask({ title: 'Math problems', dueDate: yesterday(), startDate: yesterday() });
    const entry = Carryover.list(Store.get(), today()).find(x => x.taskId === t.id);
    Carryover.decide(entry, 'keep');
    const after = Store.get().tasks.find(x => x.id === t.id);
    expect(after.startDate).toBe(today());
    expect(after.dueDate).toBe(yesterday());
    expect(Store.get().tasks.length).toBe(before + 1);
    expect(Carryover.list(Store.get(), today()).find(x => x.taskId === t.id)).toBeUndefined();
  });

  it('reschedule to a chosen date also keeps the deadline and logs the decision', () => {
    const t = Store.saveTask({ title: 'Lab write-up', dueDate: Utils.addDays(today(), 4), startDate: yesterday() });
    const entry = Carryover.list(Store.get(), today()).find(x => x.taskId === t.id);
    Carryover.decide(entry, 'reschedule', { date: Utils.addDays(today(), 1) });
    const after = Store.get().tasks.find(x => x.id === t.id);
    expect(after.startDate).toBe(Utils.addDays(today(), 1));
    expect(after.dueDate).toBe(Utils.addDays(today(), 4));
    const hist = Store.get().carryoverLog;
    expect(hist.some(c => c.taskId === t.id && c.action === 'reschedule')).toBe(true);
  });

  it('leave-unscheduled clears the work date, keeps the deadline, and stops re-suggesting', () => {
    const t = Store.saveTask({ title: 'Optional revision', dueDate: yesterday(), startDate: yesterday() });
    const entry = Carryover.list(Store.get(), today()).find(x => x.taskId === t.id);
    Carryover.decide(entry, 'unschedule');
    const after = Store.get().tasks.find(x => x.id === t.id);
    expect(after.startDate).toBe('');
    expect(after.dueDate).toBe(yesterday());
    expect(Carryover.list(Store.get(), today()).find(x => x.taskId === t.id)).toBeUndefined();
  });

  it('marking a carried-over session done is recorded and removes it from the list', () => {
    const t = Store.saveTask({ title: 'Chem flashcards' });
    Store.addSession(t.id, { date: yesterday(), durationMin: 25, objective: 'Drill ions' });
    const ses = Store.getTask(t.id).sessions[0];
    const entry = Carryover.list(Store.get(), today()).find(x => x.sessionId === ses.id);
    Carryover.decide(entry, 'complete');
    expect(Store.getTask(t.id).sessions.find(s => s.id === ses.id).done).toBe(true);
    expect(Carryover.list(Store.get(), today()).find(x => x.sessionId === ses.id)).toBeUndefined();
  });

  it('removing a carried-over task sends it to the trash (restorable), not a silent delete', () => {
    const t = Store.saveTask({ title: 'Wrong entry', dueDate: yesterday(), startDate: yesterday() });
    const entry = Carryover.list(Store.get(), today()).find(x => x.taskId === t.id);
    Carryover.decide(entry, 'remove');
    expect(Store.getTask(t.id)).toBeNull();
    expect(Store.get().trash.some(x => x.item && x.item.id === t.id)).toBe(true);
  });
});

describe('v2.19.0 carryover section on My day', () => {
  it('renders entries with all five actions and a history link', async () => {
    Store.saveTask({ title: 'Visible carryover', dueDate: yesterday(), startDate: yesterday() });
    App.go('daily');
    await sleep(40);
    const box = document.getElementById('carryoverSection');
    expect(box, 'carryover section exists on My day').toBeTruthy();
    expect(box.textContent).toContain('Needs attention');
    for (const label of ['Keep today', 'Pick date', 'Leave unscheduled', 'Done', 'Remove']) {
      expect(box.textContent).toContain(label);
    }
    expect(box.querySelector('#coHistory')).toBeTruthy();
  });

  it('shows a calm empty state when nothing was carried over', async () => {
    const log = Store.get().carryoverLog.slice();
    Store.get().carryoverLog.length = 0;
    Store.get().tasks.filter(t => t.status !== 'completed' && t.dueDate && t.dueDate < today()).forEach(t => {
      Store.logCarryover({ on: today(), for: yesterday(), kind: 'task', taskId: t.id, title: t.title, action: 'decided-elsewhere' });
    });
    App.go('daily');
    await sleep(40);
    const box = document.getElementById('carryoverSection');
    expect(box.textContent).toContain('Nothing carried over');
    log.forEach(c => Store.logCarryover(c));
  });
});
