/* v2.14.0 feature tests: important dates live in Clubs & events (editable),
   assignment board columns, drag-drop scheduling, and Magic schedule
   (AI plan parsing + offline fallback). */
import { describe, it, expect, beforeAll } from 'vitest';
import { bootApp } from './helpers/boot.js';
const boot = await bootApp();
const dom = boot.dom;
globalThis.App = dom.window.App;
const App = globalThis.App;
const Store = globalThis.Store;
const Utils = globalThis.Utils;
const Views = globalThis.Views;

beforeAll(() => {
  expect(App).toBeTruthy();
});

const today = () => Utils.todayStr();

describe('v2.14.0 important dates in Clubs & events', () => {
  it('shows an important date on the Clubs & events page with edit and delete buttons', () => {
    Store.saveEvent({ title: 'Picture day', date: Utils.addDays(today(), 5), kind: 'key-date', icon: '\u{1F4CC}' });
    App.go('activities');
    const host = document.getElementById('viewHost');
    expect(host.textContent).toContain('Picture day');
    expect(host.textContent).toContain('Important date');
    const row = [...host.querySelectorAll('.task-item')].find(r => r.textContent.includes('Picture day'));
    expect(row.querySelector('[data-act="edit"]')).toBeTruthy();
    expect(row.querySelector('[data-act="delete"]')).toBeTruthy();
  });

  it('edits an important date from the shared event editor and persists it', () => {
    App.go('activities');
    const ev = Store.get().events.find(e => e.title === 'Picture day');
    Views.activities.openEventEditor(ev.id);
    const title = document.getElementById('evTitle');
    title.value = 'Picture day (moved)';
    document.querySelector('#modalRoot .modal-foot .btn-primary').click();
    expect(Store.getEvent(ev.id).title).toBe('Picture day (moved)');
    Store.deleteEvent(ev.id);
  });
});

describe('v2.14.0 assignment board', () => {
  it('sorts tasks into To sort / Scheduled / In progress / Done columns', () => {
    const t = today();
    const sort = Store.saveTask({ title: 'Board sort me', dueDate: Utils.addDays(t, 4) });
    const sched = Store.saveTask({ title: 'Board planned', dueDate: Utils.addDays(t, 6), startDate: Utils.addDays(t, 2) });
    const doing = Store.saveTask({ title: 'Board started', status: 'in-progress' });
    const done = Store.saveTask({ title: 'Board finished' });
    Store.setTaskStatus(done.id, 'completed');

    App.go('board');
    const host = document.getElementById('viewHost');
    expect(host.querySelector('.kanban')).toBeTruthy();
    expect(host.querySelector('[data-col="sort"]').textContent).toContain('Board sort me');
    expect(host.querySelector('[data-col="scheduled"]').textContent).toContain('Board planned');
    expect(host.querySelector('[data-col="doing"]').textContent).toContain('Board started');
    expect(host.querySelector('[data-col="done"]').textContent).toContain('Board finished');

    [sort, sched, doing, done].forEach(x => Store.deleteTask(x.id));
  });

  it('columnOf prefers in-progress and completed over the scheduled day', () => {
    const t = today();
    expect(Views.board.columnOf({ status: 'not-started', startDate: null, sessions: [] }, t)).toBe('sort');
    expect(Views.board.columnOf({ status: 'not-started', startDate: t, sessions: [] }, t)).toBe('scheduled');
    expect(Views.board.columnOf({ status: 'in-progress', startDate: t, sessions: [] }, t)).toBe('doing');
    expect(Views.board.columnOf({ status: 'completed', startDate: t, sessions: [] }, t)).toBe('done');
    expect(Views.board.columnOf({ status: 'not-started', startDate: null, sessions: [{ date: Utils.addDays(t, 1), done: false }] }, t)).toBe('scheduled');
  });

  it('picking a day in the scheduler saves it as the start date', () => {
    const t = today();
    const task = Store.saveTask({ title: 'Board pick a day', dueDate: Utils.addDays(t, 5) });
    App.go('board');
    Views.board.openScheduler(task.id);
    const when = Utils.addDays(t, 3);
    document.getElementById('planDate').value = when;
    document.querySelector('#modalRoot .modal-foot .btn-primary').click();
    expect(Store.getTask(task.id).startDate).toBe(when);
    Store.deleteTask(task.id);
  });

  it('dragging to In progress updates the status', () => {
    const task = Store.saveTask({ title: 'Board drag me' });
    App.go('board');
    const body = document.querySelector('[data-col="doing"]');
    const drop = new dom.window.Event('drop', { bubbles: true, cancelable: true });
    drop.dataTransfer = { getData: () => task.id };
    body.dispatchEvent(drop);
    expect(Store.getTask(task.id).status).toBe('in-progress');
    Store.deleteTask(task.id);
  });
});

describe('v2.14.0 Magic schedule', () => {
  const t = '2026-12-08';

  it('parseMagicPlan reads the AI JSON reply and matches task titles', () => {
    const tasks = [
      { id: 't1', title: 'Math worksheet', dueDate: '2026-12-10' },
      { id: 't2', title: 'Science essay', dueDate: '2026-12-15' }
    ];
    const reply = 'Sure! Here is the plan:\n[{"title":"Math worksheet","date":"2026-12-09"},{"title":"Science essay","date":"2026-12-12"}]';
    const plans = Views.board.parseMagicPlan(reply, tasks, t);
    expect(plans).toEqual([
      { taskId: 't1', title: 'Math worksheet', date: '2026-12-09' },
      { taskId: 't2', title: 'Science essay', date: '2026-12-12' }
    ]);
  });

  it('parseMagicPlan rejects past days, bad dates and unknown titles', () => {
    const tasks = [{ id: 't1', title: 'Math worksheet', dueDate: '2026-12-10' }];
    const reply = '[{"title":"Math worksheet","date":"2026-12-01"},{"title":"Math worksheet","date":"Dec 9"},{"title":"Ghost task","date":"2026-12-09"},{"title":"Math worksheet","date":"2026-12-09"}]';
    const plans = Views.board.parseMagicPlan(reply, tasks, t);
    expect(plans).toEqual([{ taskId: 't1', title: 'Math worksheet', date: '2026-12-09' }]);
  });

  it('fallbackPlan schedules before the due date and spreads the load', () => {
    const tasks = [
      { id: 'a', title: 'A', dueDate: '2026-12-15', estimateMin: 30 },
      { id: 'b', title: 'B', dueDate: '2026-12-15', estimateMin: 30 },
      { id: 'c', title: 'C', dueDate: '2026-12-15', estimateMin: 30 }
    ];
    const plans = Views.board.fallbackPlan(tasks, t);
    expect(plans.every(p => p.date <= '2026-12-14' && p.date >= t)).toBe(true);
    const days = new Set(plans.map(p => p.date));
    expect(days.size).toBe(3);
  });

  it('fallbackPlan keeps a due-tomorrow task on today', () => {
    const plans = Views.board.fallbackPlan([{ id: 'a', title: 'A', dueDate: '2026-12-09', estimateMin: 30 }], t);
    expect(plans[0].date).toBe(t);
  });

  it('buildPlanPrompt stays inside the chat API message limit', () => {
    const tasks = Array.from({ length: 30 }, (_, i) => ({ id: 'x' + i, title: 'Assignment number ' + i + ' with a fairly long descriptive title for testing purposes', dueDate: '2026-12-20', estimateMin: 30 }));
    const prompt = Views.board.buildPlanPrompt(tasks, t);
    expect(prompt.length).toBeLessThanOrEqual(1800);
    expect(prompt).toContain('JSON array');
  });
});
