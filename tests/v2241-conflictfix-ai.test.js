/* v2.24.1 — the conflict fixer is driven by how Velocity THINKS:
   - the prompt carries privacy-safe urgency context (relative due dates,
     generic priority words) plus explicit chronological/break instructions;
   - the AI may reason before its JSON answer (robust array extraction);
   - a rejected suggestion is retried ONCE with the exact validator errors
     (opaque tokens only — never titles) so the AI can correct itself;
   - validation still enforces chronology, breaks, cutoff and exact ids. */
import { describe, it, expect } from 'vitest';
import { bootApp } from './helpers/boot.js';
const { Store, dom } = await bootApp();
const w = dom.window;
const Utils = w.Utils;
const Planner = w.Planner;
const ConflictFix = w.ConflictFix;
const Assistant = w.Assistant;

function day(offset) { return Utils.addDays(Utils.todayStr(), offset); }

function seedConflictDay(dateStr) {
  Store.saveEvent({ title: 'Dentist', date: dateStr, time: '16:00', endTime: '17:00' });
  const t1 = Store.saveTask({ title: 'Math homework', dueDate: dateStr, time: '16:30', estimateMin: 60, priority: 'urgent' });
  const t2 = Store.saveTask({ title: 'History reading', dueDate: dateStr });
  Store.addSession(t2.id, { date: dateStr, time: '16:45', durationMin: 30, objective: 'Chapter 4' });
  return { t1, t2 };
}

describe('v2.24.1 — the prompt gives Velocity what it needs to think', () => {
  it('includes relative due dates and priority words (never titles)', async () => {
    const d = day(5);
    seedConflictDay(d);
    /* a study session whose parent task is due three days later */
    const t3 = Store.saveTask({ title: 'Science project', dueDate: day(8) });
    Store.addSession(t3.id, { date: d, time: '17:30', durationMin: 45 });
    let prompt = null;
    Assistant.raw = (msgs) => { prompt = msgs[1].content; return Promise.resolve('[]'); };
    await ConflictFix.propose(Store.get(), d);
    expect(prompt).toContain('"due": "today"');
    expect(prompt).toContain('"due": "in 3 days"');
    expect(prompt).toContain('"priority": "urgent"');
    expect(prompt).not.toContain('Math homework');
    expect(prompt).not.toContain('Science project');
    expect(prompt).not.toContain('Dentist');
    expect(prompt).toContain('fixed-1');
  });

  it('instructs the AI to think, order chronologically and leave breaks', async () => {
    const d = day(6);
    seedConflictDay(d);
    let prompt = null;
    Assistant.raw = (msgs) => { prompt = msgs[1].content; return Promise.resolve('[]'); };
    await ConflictFix.propose(Store.get(), d);
    expect(prompt).toMatch(/chronological/i);
    expect(prompt).toMatch(/break of at least 10 minutes/);
    expect(prompt).toMatch(/Think about which items are most/i);
    expect(prompt).toMatch(/soonest "due", highest "priority"/);
  });

  it('dueHint maps deadlines to relative, privacy-safe wording', () => {
    const today = Utils.todayStr();
    expect(ConflictFix.dueHint(today, today)).toBe('today');
    expect(ConflictFix.dueHint(day(1), today)).toBe('tomorrow');
    expect(ConflictFix.dueHint(day(4), today)).toBe('in 4 days');
    expect(ConflictFix.dueHint(day(-2), today)).toBe('overdue by 2 days');
    expect(ConflictFix.dueHint(null, today)).toBe('no deadline');
  });
});

describe('v2.24.1 — the AI may reason before its answer', () => {
  it('finds the final JSON array even when the reasoning contains brackets', async () => {
    const d = day(9);
    seedConflictDay(d);
    const ctx = ConflictFix.collectDay(Store.get(), d);
    const taskItem = ctx.movable.find(m => m.kind === 'task');
    const sessItem = ctx.movable.find(m => m.kind === 'session');
    const reply = 'Option [A] keeps both at 16:30, which is worse.\n' +
      'Draft: [{"id": "' + taskItem.token + '", "time": "16:10"}] — still inside fixed-1.\n' +
      'Final answer:\n' +
      '[{"id": "' + taskItem.token + '", "time": "17:10"}, {"id": "' + sessItem.token + '", "time": "18:20"}]';
    Assistant.raw = () => Promise.resolve(reply);
    const res = await ConflictFix.propose(Store.get(), d);
    expect(res.source).toBe('ai');
    expect(res.attempts).toBe(1);
    expect(res.plan.find(p => p.id === taskItem.id).newStart).toBe(17 * 60 + 10);
    expect(res.plan.find(p => p.id === sessItem.id).newStart).toBe(18 * 60 + 20);
  });

  it('parseAIPlan still returns null for replies without any array', () => {
    const d = day(10);
    seedConflictDay(d);
    const ctx = ConflictFix.collectDay(Store.get(), d);
    expect(ConflictFix.parseAIPlan('Sorry, I cannot help with that.', ctx)).toBeNull();
    expect(ConflictFix.parseAIPlan(null, ctx)).toBeNull();
  });
});

describe('v2.24.1 — one self-correction round before falling back', () => {
  it('retries with the exact validator errors and then uses the corrected plan', async () => {
    const d = day(11);
    seedConflictDay(d);
    const ctx = ConflictFix.collectDay(Store.get(), d);
    const taskItem = ctx.movable.find(m => m.kind === 'task');
    const sessItem = ctx.movable.find(m => m.kind === 'session');
    const badReply = JSON.stringify([
      { id: taskItem.token, time: '17:10' },
      { id: sessItem.token, time: '17:30' } /* back-to-back: no 10-minute break */
    ]);
    const goodReply = JSON.stringify([
      { id: taskItem.token, time: '17:10' },
      { id: sessItem.token, time: '18:20' }
    ]);
    const calls = [];
    Assistant.raw = (msgs) => { calls.push(msgs); return Promise.resolve(calls.length === 1 ? badReply : goodReply); };
    const res = await ConflictFix.propose(Store.get(), d);
    expect(calls.length).toBe(2);
    expect(res.source).toBe('ai');
    expect(res.attempts).toBe(2);
    const feedback = calls[1][calls[1].length - 1].content;
    expect(feedback).toMatch(/was rejected/i);
    expect(feedback).toContain(taskItem.token);
    expect(feedback).toContain(sessItem.token);
    expect(feedback).toMatch(/need a break of at least 10 minutes/);
    /* the corrective feedback stays privacy-safe */
    expect(feedback).not.toContain('Math homework');
    expect(feedback).not.toContain('History reading');
    expect(feedback).not.toContain('Dentist');
  });

  it('falls back to the built-in fixer when both attempts fail validation', async () => {
    const d = day(13);
    seedConflictDay(d);
    const ctx = ConflictFix.collectDay(Store.get(), d);
    const bad = JSON.stringify(ctx.movable.map(m => ({ id: m.token, time: '16:10' })));
    let calls = 0;
    Assistant.raw = () => { calls++; return Promise.resolve(bad); };
    const res = await ConflictFix.propose(Store.get(), d);
    expect(calls).toBe(2);
    expect(res.source).toBe('local');
    expect(ConflictFix.validate(res.plan, res.ctx)).toBe(true);
  });

  it('does not retry when the provider is unreachable', async () => {
    const d = day(14);
    seedConflictDay(d);
    let calls = 0;
    Assistant.raw = () => { calls++; return Promise.reject(new Error('offline')); };
    const res = await ConflictFix.propose(Store.get(), d);
    expect(calls).toBe(1);
    expect(res.source).toBe('local');
    expect(res.note).toMatch(/could not be reached/i);
  });
});

describe('v2.24.1 — validation still enforces chronology, breaks and cutoff', () => {
  it('reports every problem with opaque tokens and no titles', () => {
    const d = day(15);
    seedConflictDay(d);
    const ctx = ConflictFix.collectDay(Store.get(), d);
    const plan = ctx.movable.map(m => ({
      id: m.id, taskId: m.taskId, kind: m.kind,
      sessionId: m.kind === 'session' ? m.sessionId : undefined,
      title: m.title, dur: m.dur, oldStart: m.start, newStart: m.start
    }));
    const r = ConflictFix.validateDetailed(plan, ctx);
    expect(r.ok).toBe(false);
    expect(r.errors.length).toBeGreaterThan(0);
    for (const e of r.errors) {
      expect(e).toMatch(/w\d|fixed-\d/);
      expect(e).not.toContain('Math homework');
      expect(e).not.toContain('Dentist');
    }
  });

  it('accepts a good chronological plan with breaks, and rejects back-to-back ones', () => {
    const d = day(16);
    seedConflictDay(d);
    const ctx = ConflictFix.collectDay(Store.get(), d);
    const build = (t, s) => ctx.movable.map(m => ({
      id: m.id, taskId: m.taskId, kind: m.kind,
      sessionId: m.kind === 'session' ? m.sessionId : undefined,
      title: m.title, dur: m.dur, oldStart: m.start,
      newStart: m.kind === 'task' ? t : s
    }));
    expect(ConflictFix.validateDetailed(build(17 * 60 + 10, 18 * 60 + 20), ctx).ok).toBe(true);
    const tight = ConflictFix.validateDetailed(build(17 * 60 + 10, 18 * 60 + 10), ctx);
    expect(tight.ok).toBe(false);
    expect(tight.errors.join(' ')).toMatch(/break of at least 10 minutes/);
    /* past the 22:00 cutoff */
    expect(ConflictFix.validateDetailed(build(21 * 60 + 30, 18 * 60 + 20), ctx).ok).toBe(false);
    /* inside the fixed 16:00–17:00 commitment */
    expect(ConflictFix.validateDetailed(build(16 * 60 + 10, 18 * 60 + 20), ctx).ok).toBe(false);
  });

  it('chronological order of an applied AI plan survives apply + undo', async () => {
    const d = day(17);
    const { t1, t2 } = seedConflictDay(d);
    const ctx = ConflictFix.collectDay(Store.get(), d);
    const taskItem = ctx.movable.find(m => m.kind === 'task');
    const sessItem = ctx.movable.find(m => m.kind === 'session');
    const reply = 'Thinking... [1, 2, 3]\nFinal: ' + JSON.stringify([
      { id: taskItem.token, time: '17:10' },
      { id: sessItem.token, time: '18:20' }
    ]);
    Assistant.raw = () => Promise.resolve(reply);
    const res = await ConflictFix.propose(Store.get(), d);
    expect(res.source).toBe('ai');
    const undo = ConflictFix.applyPlan(res.plan, d);
    expect(Planner.conflictsOn(Store.get(), d).length).toBe(0);
    const blocks = res.plan.map(p => ({ s: p.newStart, e: p.newStart + p.dur })).sort((a, b) => a.s - b.s);
    for (let i = 1; i < blocks.length; i++) expect(blocks[i].s - blocks[i - 1].e).toBeGreaterThanOrEqual(10);
    ConflictFix.undoPlan(undo, d);
    expect(Store.getTask(t1.id).time).toBe('16:30');
    expect(Store.getTask(t2.id).sessions[0].time).toBe('16:45');
    expect(Store.getTask(t1.id).dueDate).toBe(d);
    expect(Store.getTask(t1.id).estimateMin).toBe(60);
  });
});
