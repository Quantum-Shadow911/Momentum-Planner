/* Momentum — conflict fixer (v2.24.0).
   When a day has overlapping blocks, Velocity (the AI) proposes a calmer,
   chronological arrangement of the movable study sessions and timed tasks,
   working around fixed commitments (classes and events) and leaving short
   breaks between work blocks. A deterministic built-in packer produces the
   same kind of plan when the AI cannot be reached, and every plan — AI or
   local — passes the same strict validation before you are shown it.

   PRIVACY: the prompt sends only opaque work tokens (w1, w2, …), their
   current times and durations. Task titles, class names, event names and
   notes never leave the device; the tokens are mapped back to the real
   planner items locally.

   Nothing is ever moved without your explicit approval in the before/after
   dialog, and a toast undo restores the previous times. If the day simply
   cannot fit, the fixer says so instead of pretending a plan works. */
(function (global) {
  'use strict';

  const GAP_MIN = 10;          /* break (minutes) required between work blocks */
  const DAY_END = 22 * 60;     /* nothing is scheduled to finish after 22:00 */

  function hhmmOf(mins) { return Utils.hhmm(Math.max(0, Math.min(24 * 60 - 1, Math.round(mins)))); }

  function store() { return global.Store || (typeof Store !== 'undefined' ? Store : null); }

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
    /* Opaque wire tokens for the AI — assigned once, in this stable order. */
    movable.forEach((m, i) => { m.token = 'w' + (i + 1); });
    return { fixed, movable, dateStr };
  }

  /* ---- Shared validation: the ONLY gate for AI and local plans alike ---- */

  /* opts: { gapMin = GAP_MIN, dayEnd = DAY_END } */
  function validate(plan, ctx, opts) {
    const gap = Math.max(0, (opts && opts.gapMin) != null ? opts.gapMin : GAP_MIN);
    const dayEnd = (opts && opts.dayEnd) != null ? opts.dayEnd : DAY_END;
    if (!Array.isArray(plan) || plan.length !== ctx.movable.length) return false;
    /* Every expected item exactly once — no duplicates, no unknown ids. */
    const seen = new Set();
    for (const p of plan) {
      if (!p || typeof p.id !== 'string') return false;
      if (seen.has(p.id)) return false; /* duplicate id */
      seen.add(p.id);
    }
    for (const item of ctx.movable) {
      const p = plan.find(x => x.id === item.id);
      if (!p) return false; /* missing item */
      if (p.kind !== item.kind || p.taskId !== item.taskId) return false;
      if (item.kind === 'session' && p.sessionId !== item.sessionId) return false;
      if (p.dur !== item.dur) return false; /* durations are preserved exactly */
      if (!Number.isFinite(p.newStart) || p.newStart < 0 || p.newStart % 1 !== 0) return false;
      if (p.newStart + item.dur > dayEnd) return false; /* must finish before the cutoff */
    }
    /* No overlap with fixed commitments. */
    for (const p of plan) {
      const item = ctx.movable.find(m => m.id === p.id);
      for (const f of ctx.fixed) {
        if (p.newStart < f.end && p.newStart + item.dur > f.start) return false;
      }
    }
    /* No overlap between work items, with the minimum break in between. */
    const blocks = plan.map(p => {
      const item = ctx.movable.find(m => m.id === p.id);
      return { start: p.newStart, end: p.newStart + item.dur };
    }).sort((a, b) => a.start - b.start);
    for (let i = 1; i < blocks.length; i++) {
      if (blocks[i].start < blocks[i - 1].end + gap) return false;
    }
    return true;
  }

  /* ---- Deterministic packer: minimal disturbance, then earliest fit ---- */

  function pack(ctx, gap, dayEnd, mode) {
    const dayStart = Math.min(...ctx.fixed.map(b => b.start), ...ctx.movable.map(b => b.start), 480);
    let prevEnd = null;
    const out = [];
    for (const item of ctx.movable) {
      let t = mode === 'earliest' ? dayStart : item.start;
      if (prevEnd != null && t < prevEnd + gap) t = prevEnd + gap;
      let guard = 0;
      while (guard++ < 500) {
        const hit = ctx.fixed.find(f => t < f.end && t + item.dur > f.start);
        if (!hit) break;
        t = hit.end + gap; /* jump past the fixed commitment */
      }
      if (t + item.dur > dayEnd) return null; /* this packing mode cannot fit the day */
      out.push({ id: item.id, taskId: item.taskId, kind: item.kind, sessionId: item.sessionId,
                 title: item.title, dur: item.dur, oldStart: item.start, newStart: t });
      prevEnd = Math.max(prevEnd == null ? -Infinity : prevEnd, t + item.dur);
    }
    return out;
  }

  function freeMinutesBeforeDayEnd(ctx, dayEnd) {
    /* Free minutes between the first activity and the cutoff, excluding fixed blocks. */
    const dayStart = Math.min(...ctx.fixed.map(b => b.start), ...ctx.movable.map(b => b.start), 480);
    const spans = [];
    let cursor = dayStart;
    ctx.fixed.slice().sort((a, b) => a.start - b.start).forEach(f => {
      if (f.end <= dayStart || f.start >= dayEnd) return;
      const s = Math.max(f.start, dayStart), e = Math.min(f.end, dayEnd);
      if (s > cursor) spans.push([cursor, s]);
      cursor = Math.max(cursor, e);
    });
    if (cursor < dayEnd) spans.push([cursor, dayEnd]);
    return spans.reduce((sum, s) => sum + (s[1] - s[0]), 0);
  }

  function unschedulableReason(ctx, gap, dayEnd) {
    const need = ctx.movable.reduce((s, m) => s + m.dur, 0) + gap * Math.max(0, ctx.movable.length - 1);
    const free = freeMinutesBeforeDayEnd(ctx, dayEnd);
    return 'This day cannot be fixed automatically: the ' + ctx.movable.length +
      ' overlapping item(s) need about ' + Utils.fmtDuration(need) +
      ' including breaks, but only about ' + Utils.fmtDuration(Math.max(0, free)) +
      ' are free between your fixed commitments before ' + hhmmOf(dayEnd) +
      '. Try shortening a session, moving work to another day, or accepting the overlap.';
  }

  /* Returns { plan } or { unschedulable: true, reason }. */
  function proposeLocal(state, dateStr, ctx, opts) {
    const gap = Math.max(0, (opts && opts.gapMin) != null ? opts.gapMin : GAP_MIN);
    const dayEnd = (opts && opts.dayEnd) != null ? opts.dayEnd : DAY_END;
    for (const mode of ['minimal', 'earliest']) {
      const plan = pack(ctx, gap, dayEnd, mode);
      if (plan && validate(plan, ctx, { gapMin: gap, dayEnd })) return { plan };
    }
    return { unschedulable: true, reason: unschedulableReason(ctx, gap, dayEnd) };
  }

  /* ---- Parse a JSON plan out of the AI reply and rebuild complete entries ---- */

  function parseAIPlan(text, ctx, opts) {
    if (typeof text !== 'string') return null;
    const s = text.indexOf('['), e = text.lastIndexOf(']');
    if (s < 0 || e <= s) return null;
    let arr;
    try { arr = JSON.parse(text.slice(s, e + 1)); } catch (_) { return null; }
    if (!Array.isArray(arr)) return null;
    const tokens = ctx.movable.map(m => m.token);
    const seen = new Set();
    for (const entry of arr) {
      if (!entry || typeof entry !== 'object') return null;
      if (typeof entry.id !== 'string' || !tokens.includes(entry.id)) return null; /* unknown id */
      if (seen.has(entry.id)) return null; /* duplicate id */
      seen.add(entry.id);
      if (typeof entry.time !== 'string' || !/^\d{1,2}:\d{2}$/.test(entry.time.trim())) return null;
      const [h, min] = entry.time.trim().split(':').map(Number);
      const mins = h * 60 + min;
      if (mins < 0 || mins >= 24 * 60) return null;
      entry.newStart = mins;
    }
    if (seen.size !== ctx.movable.length) return null; /* a movable item is missing */
    /* Reconstruct COMPLETE plan entries from the real items (Phase 1 fix):
       id, taskId, kind, sessionId, title, dur, oldStart, newStart. */
    const plan = ctx.movable.map(item => {
      const entry = arr.find(x => x.id === item.token);
      return {
        id: item.id, taskId: item.taskId, kind: item.kind,
        sessionId: item.kind === 'session' ? item.sessionId : undefined,
        title: item.title, dur: item.dur,
        oldStart: item.start, newStart: entry.newStart
      };
    });
    return validate(plan, ctx, opts) ? plan : null;
  }

  function buildPrompt(ctx, opts) {
    const gap = Math.max(0, (opts && opts.gapMin) != null ? opts.gapMin : GAP_MIN);
    const dayEnd = (opts && opts.dayEnd) != null ? opts.dayEnd : DAY_END;
    /* PRIVACY: generic labels only — no titles, class or event names leave the device. */
    const fixedList = ctx.fixed.map((f, i) =>
      '- fixed-' + (i + 1) + ': ' + hhmmOf(f.start) + '\u2013' + hhmmOf(f.end) + ' (cannot move)').join('\n');
    const moveList = ctx.movable.map(m =>
      '{"id": "' + m.token + '", "currently": "' + hhmmOf(m.start) + '", "minutes": ' + m.dur + '}').join('\n');
    return 'Here is a student\u2019s day that has scheduling conflicts.\n\n' +
      'FIXED COMMITMENTS (these times can never change):\n' + (fixedList || '(none)') +
      '\n\nMOVABLE WORK ITEMS (opaque tokens; durations in minutes):\n' + moveList +
      '\n\nRearrange only the movable work items so that:\n' +
      '1. They run in a sensible chronological order with no overlaps.\n' +
      '2. There is a break of at least ' + gap + ' minutes between consecutive work blocks.\n' +
      '3. They work around the fixed commitments, and every item finishes before ' + hhmmOf(dayEnd) + '.\n' +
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
    const local = proposeLocal(state, dateStr, ctx, opts);
    const assistant = global.Assistant || (typeof Assistant !== 'undefined' ? Assistant : null);
    if (!assistant || typeof assistant.raw !== 'function') {
      if (local.unschedulable) return Object.assign({ source: 'local', ctx }, local);
      return { plan: local.plan, source: 'local', ctx, note: 'The AI helper is not available right now — this plan came from the built-in fixer.' };
    }
    try {
      const reply = await assistant.raw([
        { role: 'system', content: 'You are Velocity, the careful scheduling assistant inside a school planner. You answer with JSON only, never prose.' },
        { role: 'user', content: buildPrompt(ctx, opts) }
      ]);
      const aiPlan = parseAIPlan(reply, ctx, opts);
      if (aiPlan) return { plan: aiPlan, source: 'ai', ctx };
      if (local.unschedulable) return Object.assign({ source: 'local', ctx, note: 'Velocity\u2019s suggestion could not be used safely.' }, local);
      return { plan: local.plan, source: 'local', ctx, note: 'Velocity\u2019s suggestion could not be used safely, so this plan came from the built-in fixer.' };
    } catch (e) {
      if (local.unschedulable) return Object.assign({ source: 'local', ctx, note: 'Velocity could not be reached.' }, local);
      return { plan: local.plan, source: 'local', ctx, note: 'Velocity could not be reached — this plan came from the built-in fixer and works offline.' };
    }
  }

  /* ---- Apply / undo (nothing runs until the user approves the diff) ---- */

  function applyPlan(plan, dateStr) {
    const S = store();
    const undo = [];
    (plan || []).forEach(p => {
      if (!p || p.newStart === p.oldStart) return;
      const t = S.getTask(p.taskId);
      if (!t) return;
      if (p.kind === 'session') {
        S.moveSession(p.taskId, p.sessionId, dateStr, hhmmOf(p.newStart));
        undo.push({ kind: 'session', taskId: p.taskId, sessionId: p.sessionId, time: hhmmOf(p.oldStart) });
      } else {
        S.saveTask(Object.assign({}, t, { time: hhmmOf(p.newStart) }));
        undo.push({ kind: 'task', taskId: p.taskId, time: hhmmOf(p.oldStart) });
      }
    });
    return undo;
  }

  function undoPlan(undoList, dateStr) {
    const S = store();
    (undoList || []).forEach(u => {
      const t = S.getTask(u.taskId);
      if (!t) return;
      if (u.kind === 'session') S.moveSession(u.taskId, u.sessionId, dateStr, u.time);
      else S.saveTask(Object.assign({}, t, { time: u.time }));
    });
  }

  const ConflictFix = {
    collectDay, proposeLocal, propose, parseAIPlan, validate, buildPrompt,
    applyPlan, undoPlan, unschedulableReason, GAP_MIN, DAY_END
  };

  global.ConflictFix = ConflictFix;
  if (typeof module !== 'undefined' && module.exports) module.exports = ConflictFix;
})(typeof window !== 'undefined' ? window : globalThis);
