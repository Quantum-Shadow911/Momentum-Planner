/* v2.23.0 — AI conflict fixing: overlapping days can be rearranged by Velocity
   into a chronological schedule with breaks, working around fixed commitments.
   Covers the deterministic fallback packer, AI plan parsing/validation,
   apply + undo, and the daily-view "Fix with Velocity" flow. */
import { describe, it, expect } from 'vitest';
import { bootApp } from './helpers/boot.js';
const { Store, dom } = await bootApp();
const w = dom.window;
const Utils = w.Utils;
const Planner = w.Planner;
const ConflictFix = w.ConflictFix;
const App = w.App;
const Assistant = w.Assistant;
const settle = (ms = 120) => new Promise(r => setTimeout(r, ms));

function day(offset) { return Utils.addDays(Utils.todayStr(), offset); }

function seedConflictDay(dateStr) {
  const ev = Store.saveEvent({ title: 'Dentist', date: dateStr, time: '16:00', endTime: '17:00' });
  const t1 = Store.saveTask({ title: 'Math homework', dueDate: dateStr, time: '16:30', estimateMin: 60 });
  const t2 = Store.saveTask({ title: 'History reading', dueDate: dateStr });
  Store.addSession(t2.id, { date: dateStr, time: '16:45', durationMin: 30, objective: 'Chapter 4' });
  return { ev, t1, t2 };
}

describe('v2.23.0 collecting a conflicted day', () => {
  it('separates fixed commitments from movable sessions and timed tasks', () => {
    const d = day(3);
    seedConflictDay(d);
    const ctx = ConflictFix.collectDay(Store.get(), d);
    expect(Planner.conflictsOn(Store.get(), d).length).toBeGreaterThan(0);
    expect(ctx.fixed.some(f => f.kind === 'event' && f.label === 'Dentist' && f.start === 16 * 60)).toBe(true);
    const mov = ctx.movable;
    expect(mov.length).toBe(2);
    expect(mov.some(m => m.kind === 'task' && m.start === 16 * 60 + 30 && m.dur === 60)).toBe(true);
    expect(mov.some(m => m.kind === 'session' && m.start === 16 * 60 + 45 && m.dur === 30)).toBe(true);
  });
});

describe('v2.23.0 the built-in packer (offline fallback)', () => {
  it('orders work chronologically after the fixed block with breaks and no overlaps', () => {
    const d = day(4);
    seedConflictDay(d);
    const ctx = ConflictFix.collectDay(Store.get(), d);
    const plan = ConflictFix.proposeLocal(Store.get(), d, ctx).plan;
    expect(plan.length).toBe(2);
    /* the fixed dentist visit is not in the plan */
    expect(plan.some(p => p.title === 'Dentist')).toBe(false);
    /* both movable items are pushed clear of the 16:00–17:00 event */
    plan.forEach(p => {
      expect(p.newStart).toBeGreaterThanOrEqual(17 * 60);
      expect(p.newStart + p.dur).toBeLessThanOrEqual(ConflictFix.DAY_END);
    });
    /* chronological with at least the default break between the two blocks */
    const [a, b] = plan.sort((x, y) => x.newStart - y.newStart);
    expect(b.newStart - (a.newStart + a.dur)).toBeGreaterThanOrEqual(ConflictFix.GAP_MIN);
    /* durations are preserved exactly */
    expect(a.dur + b.dur).toBe(90);
  });

  it('applies the plan so no conflicts remain, and undo restores the original times', () => {
    const d = day(5);
    const { t1, t2 } = seedConflictDay(d);
    const beforeTask = Store.getTask(t1.id).time;
    const beforeSession = Store.getTask(t2.id).sessions[0].time;
    expect(Planner.conflictsOn(Store.get(), d).length).toBeGreaterThan(0);
    const ctx = ConflictFix.collectDay(Store.get(), d);
    const plan = ConflictFix.proposeLocal(Store.get(), d, ctx).plan;
    expect(ConflictFix.validate(plan, ctx)).toBe(true);
    const undo = ConflictFix.applyPlan(plan, d);
    expect(undo.length).toBe(2);
    expect(Planner.conflictsOn(Store.get(), d).length).toBe(0);
    /* deadline and duration survive the move */
    expect(Store.getTask(t1.id).dueDate).toBe(d);
    expect(Store.getTask(t1.id).estimateMin).toBe(60);
    ConflictFix.undoPlan(undo, d);
    expect(Store.getTask(t1.id).time).toBe(beforeTask);
    expect(Store.getTask(t2.id).sessions[0].time).toBe(beforeSession);
    expect(Planner.conflictsOn(Store.get(), d).length).toBeGreaterThan(0);
  });
});

describe('v2.23.0 Velocity proposes the plan (with validation)', () => {
  it('uses the AI plan when it is valid, and reports it as the source', async () => {
    const d = day(6);
    seedConflictDay(d);
    const ctx = ConflictFix.collectDay(Store.get(), d);
    const sessItem = ctx.movable.find(m => m.kind === 'session');
    const taskItem = ctx.movable.find(m => m.kind === 'task');
    Assistant.raw = () => Promise.resolve('Here you go!\n[' +
      `{"id": "${taskItem.token}", "time": "17:10"},` +
      `{"id": "${sessItem.token}", "time": "18:20"}]`);
    const res = await ConflictFix.propose(Store.get(), d);
    expect(res.source).toBe('ai');
    expect(res.plan.find(p => p.id === taskItem.id).newStart).toBe(17 * 60 + 10);
    expect(res.plan.find(p => p.id === sessItem.id).newStart).toBe(18 * 60 + 20);
    expect(ConflictFix.validate(res.plan, res.ctx)).toBe(true);
  });

  it('falls back to the built-in fixer when the AI is unreachable', async () => {
    const d = day(7);
    seedConflictDay(d);
    Assistant.raw = () => Promise.reject(new Error('offline'));
    const res = await ConflictFix.propose(Store.get(), d);
    expect(res.source).toBe('local');
    expect(res.note).toMatch(/could not be reached/i);
    expect(ConflictFix.validate(res.plan, res.ctx)).toBe(true);
  });

  it('rejects an AI plan that still overlaps a fixed commitment', async () => {
    const d = day(8);
    seedConflictDay(d);
    const ctx = ConflictFix.collectDay(Store.get(), d);
    /* both items placed inside the 16:00–17:00 dentist visit */
    Assistant.raw = () => Promise.resolve(JSON.stringify(
      ctx.movable.map(m => ({ id: m.token, time: '16:10' }))));
    const res = await ConflictFix.propose(Store.get(), d);
    expect(res.source).toBe('local');
  });

  it('rejects an AI plan that leaves overlaps between work items', async () => {
    const d = day(9);
    seedConflictDay(d);
    const ctx = ConflictFix.collectDay(Store.get(), d);
    const sessItem = ctx.movable.find(m => m.kind === 'session');
    const taskItem = ctx.movable.find(m => m.kind === 'task');
    /* both at 18:00 → overlapping each other */
    Assistant.raw = () => Promise.resolve(JSON.stringify([
      { id: sessItem.token, time: '18:00' }, { id: taskItem.token, time: '18:00' }]));
    const res = await ConflictFix.propose(Store.get(), d);
    expect(res.source).toBe('local');
  });

  it('says there is nothing to do on a day without conflicts', async () => {
    const d = day(10);
    const t = Store.saveTask({ title: 'Quiet work', dueDate: d, time: '10:00', estimateMin: 30 });
    const res = await ConflictFix.propose(Store.get(), d);
    expect(res.source).toBe('none');
    expect(res.plan.length).toBe(0);
    Assistant.raw = () => { throw new Error('must not be called'); };
    await ConflictFix.propose(Store.get(), d); /* must not throw */
  });

  it('the prompt uses opaque tokens and generic labels — no titles or names leave the device', () => {
    const d = day(3);
    const ctx = ConflictFix.collectDay(Store.get(), d);
    const prompt = ConflictFix.buildPrompt(ctx);
    expect(prompt).not.toContain('Dentist');
    expect(prompt).not.toContain('Math homework');
    expect(prompt).not.toContain('History reading');
    expect(prompt).toContain('fixed-1');
    expect(prompt).toContain('cannot move');
    expect(prompt).toContain('JSON');
    ctx.movable.forEach(m => expect(prompt).toContain(m.token));
    /* tokens map back to real items locally */
    const tokens = ctx.movable.map(m => m.token);
    expect(new Set(tokens).size).toBe(tokens.length);
    tokens.forEach(t => expect(t).toMatch(/^w\d+$/));
  });
});

describe('v2.23.0 the daily-view fix flow', () => {
  it('shows "Fix with Velocity" on a conflicted day and applies an approved plan', async () => {
    const d = Utils.todayStr();
    seedConflictDay(d);
    Assistant.raw = () => Promise.reject(new Error('offline (test)'));
    App.go('daily');
    await settle(50);
    const host = w.document.getElementById('viewHost');
    const btn = host.querySelector('#dFixConflicts');
    expect(btn).toBeTruthy();
    btn.click();
    await settle(250); /* propose falls back to the local packer */
    const modal = w.document.querySelector('#modalRoot');
    expect(modal.textContent).toMatch(/built-in fixer|calmer schedule/i);
    const applyBtn = [...modal.querySelectorAll('.modal-foot .btn, button')]
      .find(b => /Apply \d+ move/.test(b.textContent));
    expect(applyBtn).toBeTruthy();
    applyBtn.click();
    await settle(80);
    expect(Planner.conflictsOn(Store.get(), d).length).toBe(0);
    expect(host.querySelector('#dFixConflicts')).toBeFalsy(); /* banner gone */
  });

  it('cancel leaves every time untouched', async () => {
    const d = Utils.todayStr();
    seedConflictDay(d); /* fresh conflicts — the previous test fixed today's */
    const a = Store.saveTask({ title: 'Cancel probe', dueDate: d, time: '16:30', estimateMin: 60 });
    const before = Store.get().tasks.map(t => t.title + '|' + (t.time || '')).join(';');
    const beforeSessions = Store.get().tasks.flatMap(t => (t.sessions || []).map(s => s.time)).join(';');
    App.go('daily');
    await settle(50);
    const host = w.document.getElementById('viewHost');
    host.querySelector('#dFixConflicts').click();
    await settle(250);
    const modal = w.document.querySelector('#modalRoot');
    const cancelBtn = [...modal.querySelectorAll('button')].find(b => b.textContent.trim() === 'Cancel');
    cancelBtn.click();
    await settle(50);
    expect(Store.get().tasks.map(t => t.title + '|' + (t.time || '')).join(';')).toBe(before);
    expect(Store.get().tasks.flatMap(t => (t.sessions || []).map(s => s.time)).join(';')).toBe(beforeSessions);
  });
});
