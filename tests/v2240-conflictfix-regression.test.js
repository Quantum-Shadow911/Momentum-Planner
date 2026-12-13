/* v2.24.0 — Phase 1 & 2 regression: AI plans are applied correctly (tasks AND
   sessions), undo restores original times, deadlines/durations/titles survive,
   and shared strict validation rejects every malformed or unsafe AI response.
   Also covers unschedulable days instead of invalid "ready to apply" plans. */
import { describe, it, expect } from 'vitest';
import { bootApp } from './helpers/boot.js';
const { Store, dom } = await bootApp();
const w = dom.window;
const Utils = w.Utils;
const Planner = w.Planner;
const ConflictFix = w.ConflictFix;
const Assistant = w.Assistant;

function day(offset) { return Utils.addDays(Utils.todayStr(), offset); }
function ctxUnused(d) { return ConflictFix.collectDay(Store.get(), d).movable; }

function seedConflictDay(dateStr) {
  Store.saveEvent({ title: 'Dentist', date: dateStr, time: '16:00', endTime: '17:00' });
  const t1 = Store.saveTask({ title: 'Math homework', dueDate: dateStr, time: '16:30', estimateMin: 60 });
  const t2 = Store.saveTask({ title: 'History reading', dueDate: dateStr });
  Store.addSession(t2.id, { date: dateStr, time: '16:45', durationMin: 30, objective: 'Chapter 4' });
  return { t1, t2 };
}

describe('v2.24.0 Phase 1 — AI plans reconstruct complete, applicable entries', () => {
  it('parses an AI plan for a timed TASK into a full entry (taskId, kind, dur, oldStart)', async () => {
    const d = day(12);
    seedConflictDay(d);
    const ctx = ConflictFix.collectDay(Store.get(), d);
    const taskItem = ctx.movable.find(m => m.kind === 'task');
    const sessItem = ctx.movable.find(m => m.kind === 'session');
    Assistant.raw = () => Promise.resolve('Sure!\n[{"id": "' + taskItem.token + '", "time": "17:10"}, {"id": "' + sessItem.token + '", "time": "18:20"}]');
    const res = await ConflictFix.propose(Store.get(), d);
    expect(res.source).toBe('ai');
    const entry = res.plan.find(p => p.id === taskItem.id);
    expect(entry).toBeTruthy();
    expect(entry.kind).toBe('task');
    expect(entry.taskId).toBe(taskItem.taskId);
    expect(entry.title).toBe(taskItem.title);
    expect(entry.dur).toBe(60);
    expect(entry.oldStart).toBe(16 * 60 + 30);
    expect(entry.newStart).toBe(17 * 60 + 10);
  });

  it('parses an AI plan for a STUDY SESSION into a full entry (sessionId present)', async () => {
    const d = day(13);
    seedConflictDay(d);
    const ctx = ConflictFix.collectDay(Store.get(), d);
    const sessItem = ctx.movable.find(m => m.kind === 'session');
    const taskItem = ctx.movable.find(m => m.kind === 'task');
    Assistant.raw = () => Promise.resolve(JSON.stringify([
      { id: taskItem.token, time: '17:10' }, { id: sessItem.token, time: '18:20' }]));
    const res = await ConflictFix.propose(Store.get(), d);
    expect(res.source).toBe('ai');
    const entry = res.plan.find(p => p.id === sessItem.id);
    expect(entry.kind).toBe('session');
    expect(entry.taskId).toBe(sessItem.taskId);
    expect(entry.sessionId).toBe(sessItem.sessionId);
    expect(entry.dur).toBe(30);
  });

  it('APPLYING an AI plan actually moves both the task and the session and clears conflicts', async () => {
    const d = day(14);
    const { t1, t2 } = seedConflictDay(d);
    const ctx = ConflictFix.collectDay(Store.get(), d);
    const sessItem = ctx.movable.find(m => m.kind === 'session');
    const taskItem = ctx.movable.find(m => m.kind === 'task');
    Assistant.raw = () => Promise.resolve(JSON.stringify([
      { id: taskItem.token, time: '17:10' }, { id: sessItem.token, time: '18:20' }]));
    const res = await ConflictFix.propose(Store.get(), d);
    expect(res.source).toBe('ai');
    const undo = ConflictFix.applyPlan(res.plan, d);
    expect(undo.length).toBe(2);
    expect(Store.getTask(t1.id).time).toBe('17:10');           /* the timed task moved */
    expect(Store.getTask(t2.id).sessions[0].time).toBe('18:20'); /* the session moved */
    expect(Planner.conflictsOn(Store.get(), d).length).toBe(0);
    /* metadata untouched */
    expect(Store.getTask(t1.id).dueDate).toBe(d);
    expect(Store.getTask(t1.id).estimateMin).toBe(60);
    expect(Store.getTask(t1.id).title).toBe('Math homework');
    expect(Store.getTask(t2.id).dueDate).toBe(d);
    expect(Store.getTask(t2.id).sessions[0].durationMin).toBe(30);
  });

  it('UNDO after an AI plan restores every original time (and the conflicts)', async () => {
    const d = day(15);
    const { t1, t2 } = seedConflictDay(d);
    const ctx = ConflictFix.collectDay(Store.get(), d);
    const sessItem = ctx.movable.find(m => m.kind === 'session');
    const taskItem = ctx.movable.find(m => m.kind === 'task');
    Assistant.raw = () => Promise.resolve(JSON.stringify([
      { id: taskItem.token, time: '19:00' }, { id: sessItem.token, time: '20:15' }]));
    const res = await ConflictFix.propose(Store.get(), d);
    const undo = ConflictFix.applyPlan(res.plan, d);
    expect(Store.getTask(t1.id).time).toBe('19:00');
    ConflictFix.undoPlan(undo, d);
    expect(Store.getTask(t1.id).time).toBe('16:30');
    expect(Store.getTask(t2.id).sessions[0].time).toBe('16:45');
    expect(Planner.conflictsOn(Store.get(), d).length).toBeGreaterThan(0);
  });

  it('rejects AI replies with unknown, duplicate, or missing ids and malformed times', async () => {
    const d = day(16);
    seedConflictDay(d);
    const ctx = ConflictFix.collectDay(Store.get(), d);
    const [m1, m2] = ctx.movable;
    /* unknown id */
    expect(ConflictFix.parseAIPlan('[{"id": "zz9", "time": "17:00"}]', ctx)).toBeNull();
    /* duplicate id */
    expect(ConflictFix.parseAIPlan(JSON.stringify([
      { id: m1.token, time: '17:00' }, { id: m1.token, time: '18:00' }]), ctx)).toBeNull();
    /* missing item */
    expect(ConflictFix.parseAIPlan(JSON.stringify([{ id: m1.token, time: '17:00' }]), ctx)).toBeNull();
    /* malformed time */
    expect(ConflictFix.parseAIPlan(JSON.stringify([
      { id: m1.token, time: '17pm' }, { id: m2.token, time: '18:00' }]), ctx)).toBeNull();
    /* out-of-range time */
    expect(ConflictFix.parseAIPlan(JSON.stringify([
      { id: m1.token, time: '25:00' }, { id: m2.token, time: '18:00' }]), ctx)).toBeNull();
    /* not an array / not JSON */
    expect(ConflictFix.parseAIPlan('move things around please', ctx)).toBeNull();
    expect(ConflictFix.parseAIPlan(null, ctx)).toBeNull();
  });

  it('the real ids of an AI plan never appear in the outgoing prompt', () => {
    const d = day(16);
    seedConflictDay(d);
    const ctx = ConflictFix.collectDay(Store.get(), d);
    const prompt = ConflictFix.buildPrompt(ctx);
    ctx.movable.forEach(m => expect(prompt).not.toContain(m.id)); /* real task/session ids stay local */
  });
});

describe('v2.24.0 Phase 2 — shared strict validation for AI and local plans', () => {
  it('rejects a plan that violates the minimum break between work blocks', async () => {
    const d = day(17);
    seedConflictDay(d);
    const ctx = ConflictFix.collectDay(Store.get(), d);
    const [m1, m2] = ctx.movable;
    /* 17:10 + 60min ends 18:10; 18:15 leaves only a 5-minute break */
    const plan = [
      { id: m1.id, taskId: m1.taskId, kind: m1.kind, sessionId: m1.sessionId, title: m1.title, dur: m1.dur, oldStart: m1.start, newStart: 17 * 60 + 10 },
      { id: m2.id, taskId: m2.taskId, kind: m2.kind, sessionId: m2.sessionId, title: m2.title, dur: m2.dur, oldStart: m2.start, newStart: 18 * 60 + 15 }
    ];
    expect(ConflictFix.validate(plan, ctx)).toBe(false);
    /* a full 10-minute break passes */
    plan[1].newStart = 18 * 60 + 20;
    expect(ConflictFix.validate(plan, ctx)).toBe(true);
  });

  it('rejects a plan that finishes after the 22:00 cutoff', async () => {
    const d = day(17);
    seedConflictDay(d);
    const ctx = ConflictFix.collectDay(Store.get(), d);
    const [m1, m2] = ctx.movable;
    const plan = [
      { id: m1.id, taskId: m1.taskId, kind: m1.kind, sessionId: m1.sessionId, title: m1.title, dur: m1.dur, oldStart: m1.start, newStart: 17 * 60 + 10 },
      { id: m2.id, taskId: m2.taskId, kind: m2.kind, sessionId: m2.sessionId, title: m2.title, dur: m2.dur, oldStart: m2.start, newStart: 21 * 60 + 45 } /* ends 22:15 */
    ];
    expect(ConflictFix.validate(plan, ctx)).toBe(false);
    expect(ConflictFix.parseAIPlan(JSON.stringify([
      { id: m1.token, time: '17:10' }, { id: m2.token, time: '21:45' }]), ctx)).toBeNull();
  });

  it('rejects a plan whose durations no longer match the real items', () => {
    const d = day(17);
    seedConflictDay(d);
    const ctx = ConflictFix.collectDay(Store.get(), d);
    const [m1, m2] = ctx.movable;
    const plan = [
      { id: m1.id, taskId: m1.taskId, kind: m1.kind, sessionId: m1.sessionId, title: m1.title, dur: 45, oldStart: m1.start, newStart: 17 * 60 + 10 }, /* wrong dur */
      { id: m2.id, taskId: m2.taskId, kind: m2.kind, sessionId: m2.sessionId, title: m2.title, dur: m2.dur, oldStart: m2.start, newStart: 18 * 60 + 20 }
    ];
    expect(ConflictFix.validate(plan, ctx)).toBe(false);
  });

  it('reports an UNSCHEDULABLE day instead of an invalid plan (event until 23:00)', async () => {
    const d = day(18);
    Store.saveEvent({ title: 'Evening match', date: d, time: '15:00', endTime: '23:00' });
    const t1 = Store.saveTask({ title: 'Big essay block', dueDate: d, time: '15:30', estimateMin: 120 });
    const t2 = Store.saveTask({ title: 'Chem revision', dueDate: d });
    Store.addSession(t2.id, { date: d, time: '16:00', durationMin: 90 });
    Assistant.raw = () => Promise.reject(new Error('offline'));
    const res = await ConflictFix.propose(Store.get(), d);
    expect(res.unschedulable).toBe(true);
    expect(res.reason).toMatch(/cannot be fixed automatically/i);
    expect(res.plan).toBeUndefined();
    /* nothing was changed and the UI has no plan to apply */
    expect(Store.getTask(t1.id).time).toBe('15:30');
  });

  it('a day with more work than free time before 22:00 is unschedulable', async () => {
    const d = day(19);
    /* one fixed commitment eats the whole day; 4 hours of work cannot fit in the hour left */
    Store.saveEvent({ title: 'All-day trip', date: d, time: '08:00', endTime: '21:00' });
    Store.saveTask({ title: 'Huge project', dueDate: d, time: '21:10', estimateMin: 120 });
    Store.saveTask({ title: 'Other work', dueDate: d, time: '21:40', estimateMin: 120 });
    Assistant.raw = () => Promise.reject(new Error('offline'));
    const res = await ConflictFix.propose(Store.get(), d);
    expect(res.unschedulable).toBe(true);
    expect(res.reason).toMatch(/cannot be fixed automatically/i);
    expect(res.plan).toBeUndefined();
    /* a genuinely impossible day never yields a "valid" plan from the AI either */
    Assistant.raw = () => Promise.resolve(JSON.stringify(
      ctxUnused(d).map(m => ({ id: m.token, time: '21:05' }))));
    const res2 = await ConflictFix.propose(Store.get(), d);
    expect(res2.unschedulable).toBe(true);
  });

  it('a still-fitting day with items past 22:00 can be fixed by moving earlier', async () => {
    const d = day(20);
    Store.saveEvent({ title: 'Late club', date: d, time: '19:00', endTime: '20:00' });
    const t1 = Store.saveTask({ title: 'Reading A', dueDate: d, time: '19:30', estimateMin: 30 });
    const t2 = Store.saveTask({ title: 'Reading B', dueDate: d, time: '19:45', estimateMin: 30 });
    Assistant.raw = () => Promise.reject(new Error('offline'));
    const res = await ConflictFix.propose(Store.get(), d);
    expect(res.plan).toBeTruthy();
    const undo = ConflictFix.applyPlan(res.plan, d);
    expect(Planner.conflictsOn(Store.get(), d).length).toBe(0);
    ConflictFix.undoPlan(undo, d);
    expect(Store.getTask(t1.id).time).toBe('19:30');
    expect(Store.getTask(t2.id).time).toBe('19:45');
  });
});
