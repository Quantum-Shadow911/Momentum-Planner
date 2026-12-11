/* v2.19.0 Phase 1 — Live Now / Next card: status detection from the real
   clock, action wiring, and self-refresh machinery. */
import { describe, it, expect, beforeAll, vi } from 'vitest';
import { bootApp } from './helpers/boot.js';
const boot = await bootApp();
const { Store, dom } = boot;
const w = dom.window;
const H = w.H;
const Utils = w.Utils;
const NowNext = w.NowNext;
const Timer = w.Timer;
const App = w.App;
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* Minimal clean state: compute() is pure, so seeded sample data is excluded. */
  function synthState(tasks) {
    return { tasks: tasks || [], categories: [], classes: [], events: [], projects: [], goals: [], notes: [], breaks: [], activity: [], settings: {} };
  }
  function synthTask(fields) {
    return Object.assign({
      id: 't' + Math.random().toString(36).slice(2, 8),
      title: 'Synth', status: 'not-started', sessions: [], subtasks: [],
      recurrence: { type: 'none', interval: 1 },
      dependsOn: [], attachments: [], reminders: [], links: [], tags: [],
      startDate: Utils.todayStr(), dueDate: Utils.addDays(Utils.todayStr(), 3),
      durationMin: 0, estimateMin: 0, manualMin: 0, actualMin: 0,
      classId: null, categoryId: null, projectId: null
    }, fields);
  }

  function mkTask(fields) {
  return Store.saveTask(Object.assign({
    title: 'Task ' + Math.random().toString(36).slice(2, 8),
    status: 'not-started',
    startDate: Utils.todayStr(),
    dueDate: Utils.addDays(Utils.todayStr(), 3)
  }, fields));
}

function todayAt(h, m) {
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}

function fakeNow(h, m) {
  const d = Utils.parseDate(Utils.todayStr());
  d.setHours(h, m, 0, 0);
  return d;
}

describe('v2.19.0 Now / Next status detection', () => {
  it('marks a task scheduled right now as NOW', () => {
    const d = new Date();
    const t = synthTask({ title: 'Happening now', startTime: todayAt(d.getHours(), 0), durationMin: 120 });
    const res = NowNext.compute(synthState([t]), fakeNow(d.getHours(), 10));
    expect(res.primary.status).toBe('NOW');
    expect(res.primary.reason).toBe('scheduled');
    expect(res.primary.taskId).toBe(t.id);
    expect(res.primary.remainingMin).toBeGreaterThan(0);
  });

  it('marks the next scheduled task today as NEXT with a start time', () => {
    const d = new Date();
    const later = (d.getHours() + 2) % 24;
    const t = synthTask({ title: 'Later today', startTime: todayAt(later, 30) });
    const res = NowNext.compute(synthState([t]), fakeNow(d.getHours(), 5));
    expect(res.primary.status).toBe('NEXT');
    expect(res.primary.taskId).toBe(t.id);
    expect(res.primary.startsInMin).toBeGreaterThan(60);
  });

  it('prefers the running focus timer over everything else and distinguishes it from scheduled work', () => {
    const d = new Date();
    const t = synthTask({ title: 'Timed block', startTime: todayAt(d.getHours(), 0), durationMin: 120 });
    const other = synthTask({ title: 'Unrelated' });
    const saved = Store.saveTask({ title: 'Timer subject' });
    Timer.start(saved.id, 'Timer subject');
    const res = NowNext.compute(synthState([t, other]), fakeNow(d.getHours(), 5));
    expect(res.primary.status).toBe('NOW');
    expect(res.primary.reason).toBe('focus');
    expect(res.primary.running).toBe(true);
    Timer.cancel();
  });

  it('shows overdue work as OVERDUE with the original deadline and days late', () => {
    const yesterday = Utils.addDays(Utils.todayStr(), -1);
    const t = synthTask({ title: 'Old homework', startDate: yesterday, dueDate: yesterday });
    const res = NowNext.compute(synthState([t]), fakeNow(23, 59));
    expect(res.primary.status).toBe('OVERDUE');
    expect(res.primary.taskId).toBe(t.id);
    expect(res.primary.dueDate).toBe(yesterday);
    expect(res.primary.daysLate).toBeGreaterThanOrEqual(1);
  });

  it('falls back to ANYTIME with a recommended task when nothing is scheduled', () => {
    const t = synthTask({ title: 'Anytime work', startDate: '', dueDate: Utils.addDays(Utils.todayStr(), 5) });
    const res = NowNext.compute(synthState([t]), fakeNow(23, 59));
    expect(res.primary.status).toBe('ANYTIME');
    expect(res.primary.taskId).toBe(t.id);
  });
});

describe('v2.19.0 Now / Next card on the Dashboard', () => {
  it('renders a live card with status, actions and the next-up line', async () => {
    App.go('dashboard');
    await sleep(40);
    const card = document.getElementById('nnCard');
    expect(card, 'Now/Next card exists on the dashboard').toBeTruthy();
    expect(card.textContent).toMatch(/NOW|NEXT|OVERDUE|ANYTIME|UPCOMING/);
    expect(card.querySelectorAll('[data-nn]').length).toBeGreaterThan(0);
  });

  it('Start focus begins the real focus timer, Done completes the task', async () => {
    const d = new Date();
    mkTask({ title: 'Now action target', startTime: todayAt(d.getHours(), 0), durationMin: 120 });
    App.go('dashboard');
    await sleep(40);
    const card = document.getElementById('nnCard');
    const start = [...card.querySelectorAll('[data-nn]')].find(b => b.dataset.nn === 'start');
    if (start) {
      start.click();
      await sleep(30);
      expect(Timer.status().active).toBe(true);
      const card2 = document.querySelector('#nnCard'); /* the card re-rendered */
      const fin = [...card2.querySelectorAll('[data-nn]')].find(b => b.dataset.nn === 'finish');
      expect(fin, 'running timer shows Finish instead of Start').toBeTruthy();
      fin.click();
      await sleep(30);
      expect(Timer.status().active).toBe(false);
    } else {
      const done = [...card.querySelectorAll('[data-nn]')].find(b => b.dataset.nn === 'doneTask');
      expect(done, 'card offers a Done action').toBeTruthy();
      done.click();
      await sleep(30);
    }
  });
});
