/* Momentum — conflict fixer (v2.23.0).
   When a day has overlapping blocks, Velocity (the AI) proposes a calmer,
   chronological arrangement of the movable study sessions and timed tasks,
   working around fixed commitments (classes and events) and leaving short
   breaks between work blocks. A deterministic built-in packer produces the
   same kind of plan when the AI cannot be reached, and every AI plan is
   validated locally before you are shown it. Nothing is ever moved without
   your explicit approval in the before/after dialog, and a toast undo
   restores the previous times. */
(function (global) {
  'use strict';

  const GAP_MIN = 10;          /* break (minutes) placed between work blocks */
  const DAY_END = 22 * 60;     /* nothing is scheduled to finish after 22:00 */

  function hhmmOf(mins) { return Utils.hhmm(Math.max(0, Math.min(24 * 60 - 1, Math.round(mins)))); }

  /* ---- Collect the day's blocks: fixed commitments vs movable work ---- */

  function collectDay(state, dateStr) {
    const dow = Utils.parseDate(dateStr).getDay();
    const fixed = [];
    (state.classes || []).forEach(c => {
      (c.slots || []).filter(s => s && s.day === dow && s.start).forEach(slot => {
        const start = Utils.minutesOf(slot.start);
        const endRaw = slot.end ? Utils.minutesOf(slot.end) : start + 60;
        fixed.push({ kind: 'class', label: c.name, start, end: Math.max(start + 5, endRaw) });
      });
    });
    Priority.eventsOn(state, dateStr).forEach(e => {
      if (!e.time) return;
      const start = Utils.minutesOf(e.time);
      const endRaw = e.endTime ? Utils.minutesOf(e.endTime) : start + 60;
      fixed.push({ kind: 'event', label: e.title, start, end: Math.max(start + 5, endRaw) });
    });
    const movable = [];
    Priority.sessionsOn(state, dateStr).forEach(({ session: sess, task: t }) => {
      if (!sess.time || sess.done) return;
      movable.push({
        kind: 'session', id: t.id + ':' + sess.id, taskId: t.id, sessionId: sess.id,
        title: t.title + (sess.objective ? ' — ' + sess.objective : ''),
        start: Utils.minutesOf(sess.time), dur: Math.max(5, sess.durationMin || 30)
      });
    });
    (state.tasks || []).forEach(t => {
      if (t.status === 'completed' || t.dueDate !== dateStr || !t.time) return;
      movable.push({
        kind: 'task', id: t.id, taskId: t.id,
        title: t.title, start: Utils.minutesOf(t.time),
        dur: Math.max(5, t.estimateMin || t.durationMin || 60)
      });
    });
    fixed.sort((a, b) => a.start - b.start || a.end - b.end);
    movable.sort((a, b) => a.start - b.start || String(a.id).localeCompare(String(b.id)));
    return { fixed, movable };
  }

  /* ---- Deterministic packer: original order, chronological, with breaks ---- */

  function proposeLocal(state, dateStr, ctx, gapMin) {
    const gap = Math.max(0, gapMin == null ? GAP_MIN : gapMin);
    let prevEnd = null;
    const out = [];
    /* Keep every item as close to its original time as possible (minimal
       disturbance), in the original chronological order, jumping only when it
       would overlap a fixed commitment or the previous (gap-separated) block. */
    ctx.movable.forEach(item => {
      let t = item.start;
      if (prevEnd != null && t < prevEnd + gap) t = prevEnd + gap;
      let guard = 0;
      while (guard++ < 200) {
        const hit = ctx.fixed.find(f => t < f.end && t + item.dur > f.start);
        if (!hit) break;
        t = hit.end + gap; /* jump past the fixed commitment */
      }
      if (t + item.dur > DAY_END) t = item.start; /* keep the original time rather than push past the evening */
      out.push(Object.assign({}, item, { oldStart: item.start, newStart: t }));
      prevEnd = Math.max(prevEnd == null ? -Infinity : prevEnd, t + item.dur);
    });
    return out;
  }

  /* ---- Validation: a plan is only shown if the day it produces is conflict-free ---- */

  function overlapsFixed(item, ctx) {
    return ctx.fixed.some(f => item.newStart < f.end && item.newStart + item.dur > f.start);
  }

  function validate(plan, ctx) {
    if (!Array.isArray(plan) || plan.length !== ctx.movable.length) return false;
    const byId = new Map(plan.map(p => [p.id, p]));
    for (const item of ctx.movable) {
      const p = byId.get(item.id);
      if (!p) return false;
      if (!Number.isFinite(p.newStart) || p.newStart < 0 || p.newStart + item.dur > 24 * 60) return false;
      if (overlapsFixed(Object.assign({}, item, p), ctx)) return false;
    }
    const blocks = plan.map(p => {
      const item = ctx.movable.find(m => m.id === p.id);
      return { start: p.newStart, end: p.newStart + item.dur };
    }).sort((a, b) => a.start - b.start);
    for (let i = 1; i < blocks.length; i++) if (blocks[i].start < blocks[i - 1].end) return false;
    return true;
  }

  /* ---- Parse a JSON plan out of the AI reply ---- */

  function parseAIPlan(text, ctx) {
    if (typeof text !== 'string') return null;
    const s = text.indexOf('['), e = text.lastIndexOf(']');
    if (s < 0 || e <= s) return null;
    let arr;
    try { arr = JSON.parse(text.slice(s, e + 1)); } catch (_) { return null; }
    if (!Array.isArray(arr)) return null;
    const plan = ctx.movable.map(item => {
      const entry = arr.find(x => x && (x.id === item.id || x.sessionId === item.sessionId));
      if (!entry || typeof entry.time !== 'string') return null;
      const m = entry.time.trim().match(/^(\d{1,2}):(\d{2})$/);
      if (!m) return null;
      const mins = Number(m[1]) * 60 + Number(m[2]);
      if (!Number.isFinite(mins) || mins < 0 || mins > 24 * 60) return null;
      return { id: item.id, newStart: mins };
    });
    if (plan.some(p => !p)) return null;
    return validate(plan.map((p, i) => Object.assign({}, p, { oldStart: ctx.movable[i].start })), ctx)
      ? plan.map((p, i) => Object.assign({}, p, { oldStart: ctx.movable[i].start })) : null;
  }

  function buildPrompt(ctx) {
    const fixedList = ctx.fixed.map(f =>
      `- ${f.label}: ${hhmmOf(f.start)}–${hhmmOf(f.end)} (fixed, must not move)`).join('\n');
    const moveList = ctx.movable.map(m =>
      `- {"id": "${m.id}", "title": "${m.title}", "currently": "${hhmmOf(m.start)}", "minutes": ${m.dur}}`).join('\n');
    return 'Here is a student\u2019s day that has scheduling conflicts.\n\n' +
      'FIXED COMMITMENTS (classes and events — these times can never change):\n' + (fixedList || '(none)') +
      '\n\nMOVABLE WORK ITEMS (study sessions and timed tasks):\n' + moveList +
      '\n\nRearrange only the movable work items so that:\n' +
      '1. They run in a sensible chronological order with no overlaps.\n' +
      '2. There is a short break of about 10–15 minutes between consecutive work blocks.\n' +
      `3. They work around the fixed commitments, finishing nothing after ${hhmmOf(DAY_END)}.\n` +
      '4. Every item keeps its exact duration (in minutes) from the list.\n' +
      '5. Long stretches of back-to-back work are avoided when there is room to breathe.\n\n' +
      'Reply with ONLY a JSON array, one entry per movable item, like:\n' +
      '[{"id": "<the id from the list>", "time": "HH:MM"}]';
  }

  /* ---- Ask Velocity; fall back to the built-in packer ---- */

  async function propose(state, dateStr, opts) {
    const ctx = collectDay(state, dateStr);
    const hasConflict = (typeof Planner !== 'undefined' ? Planner : global.Planner).conflictsOn(state, dateStr).length > 0;
    if (!ctx.movable.length || !hasConflict) return { plan: [], source: 'none', ctx };
    const local = proposeLocal(state, dateStr, ctx, opts && opts.gapMin);
    const assistant = global.Assistant || (typeof Assistant !== 'undefined' ? Assistant : null);
    if (!assistant || typeof assistant.raw !== 'function') {
      return { plan: local, source: 'local', ctx, note: 'The AI helper is not available right now — this plan came from the built-in fixer.' };
    }
    try {
      const reply = await assistant.raw([
        { role: 'system', content: 'You are Velocity, the careful scheduling assistant inside a school planner. You answer with JSON only, never prose.' },
        { role: 'user', content: buildPrompt(ctx) }
      ]);
      const aiPlan = parseAIPlan(reply, ctx);
      if (aiPlan) return { plan: aiPlan, source: 'ai', ctx };
      return { plan: local, source: 'local', ctx, note: 'Velocity\u2019s suggestion could not be used safely, so this plan came from the built-in fixer.' };
    } catch (e) {
      return { plan: local, source: 'local', ctx, note: 'Velocity could not be reached — this plan came from the built-in fixer and works offline.' };
    }
  }

  /* ---- Apply / undo (nothing runs until the user approves the diff) ---- */

  function applyPlan(plan, dateStr) {
    const undo = [];
    (plan || []).forEach(p => {
      if (!p || p.newStart === p.oldStart) return;
      const t = (global.Store || Store).getTask(p.taskId);
      if (!t) return;
      if (p.kind === 'session') {
        (global.Store || Store).moveSession(p.taskId, p.sessionId, dateStr, hhmmOf(p.newStart));
        undo.push({ kind: 'session', taskId: p.taskId, sessionId: p.sessionId, time: hhmmOf(p.oldStart) });
      } else {
        (global.Store || Store).saveTask(Object.assign({}, t, { time: hhmmOf(p.newStart) }));
        undo.push({ kind: 'task', taskId: p.taskId, time: hhmmOf(p.oldStart) });
      }
    });
    return undo;
  }

  function undoPlan(undoList, dateStr) {
    (undoList || []).forEach(u => {
      const t = (global.Store || Store).getTask(u.taskId);
      if (!t) return;
      if (u.kind === 'session') (global.Store || Store).moveSession(u.taskId, u.sessionId, dateStr, u.time);
      else (global.Store || Store).saveTask(Object.assign({}, t, { time: u.time }));
    });
  }

  const ConflictFix = {
    collectDay, proposeLocal, propose, parseAIPlan, validate, buildPrompt,
    applyPlan, undoPlan, GAP_MIN, DAY_END
  };

  global.ConflictFix = ConflictFix;
  if (typeof module !== 'undefined' && module.exports) module.exports = ConflictFix;
})(typeof window !== 'undefined' ? window : globalThis);
