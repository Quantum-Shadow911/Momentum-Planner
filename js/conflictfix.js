/* Momentum — conflict fixer (v2.24.1).
   When a day has overlapping blocks, Velocity (the AI) proposes a calmer,
   chronological arrangement of the movable study sessions and timed tasks,
   working around fixed commitments (classes and events) and leaving short
   breaks between work blocks. A deterministic built-in packer produces the
   same kind of plan when the AI cannot be reached, and every plan — AI or
   local — passes the same strict validation before you are shown it.

   The AI is asked to THINK: it sees each item's relative due date and priority
   (still no titles or names) and orders the day chronologically with real
   breaks. If its first suggestion fails validation it is told exactly what
   was wrong — in opaque tokens — and gets one chance to correct itself
   before the built-in fixer takes over.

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

  /* Privacy-safe urgency hint: a RELATIVE due date and a generic priority
     word. The AI can reason about urgency without ever seeing a title,
     class name or event name. */
  function dueHint(dueDate, dateStr) {
    if (!dueDate) return 'no deadline';
    const n = Utils.diffDays(dueDate, dateStr);
    if (n == null || !isFinite(n)) return 'no deadline';
    if (n < 0) return 'overdue by ' + (-n) + (-n === 1 ? ' day' : ' days');
    if (n === 0) return 'today';
    if (n === 1) return 'tomorrow';
    return 'in ' + n + ' days';
  }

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
        start: Utils.minutesOf(sess.time), dur: Math.max(5, sess.durationMin || 30),
        due: dueHint(t.dueDate, dateStr), priority: t.priority || 'medium'
      });
    });
    (state.tasks || []).forEach(t => {
      if (t.status === 'completed' || t.dueDate !== dateStr || !t.time) return;
      movable.push({
        kind: 'task', id: t.id, taskId: t.id,
        title: t.title, start: Utils.minutesOf(t.time),
        dur: Math.max(5, t.estimateMin || t.durationMin || 60),
        due: 'today', priority: t.priority || 'medium'
      });
    });
    fixed.sort((a, b) => a.start - b.start || a.end - b.end);
    movable.sort((a, b) => a.start - b.start || String(a.id).localeCompare(String(b.id)));
    /* Opaque wire tokens for the AI — assigned once, in this stable order. */
    movable.forEach((m, i) => { m.token = 'w' + (i + 1); });
    return { fixed, movable, dateStr };
  }

  /* ---- Shared validation: the ONLY gate for AI and local plans alike ---- */

  /* opts: { gapMin = GAP_MIN, dayEnd = DAY_END }
     Returns { ok, errors[] } where errors refer to items by their OPAQUE
     tokens — safe to send back to the AI as corrective feedback. */
  function validateDetailed(plan, ctx, opts) {
    const gap = Math.max(0, (opts && opts.gapMin) != null ? opts.gapMin : GAP_MIN);
    const dayEnd = (opts && opts.dayEnd) != null ? opts.dayEnd : DAY_END;
    if (!Array.isArray(plan) || plan.length !== ctx.movable.length) {
      return { ok: false, errors: ['the plan must contain exactly one entry for each of the ' +
        ctx.movable.length + ' work item(s)'] };
    }
    const tokenOf = {};
    ctx.movable.forEach(m => { tokenOf[m.id] = m.token; });
    const T = id => tokenOf[id] || String(id);
    const errors = [];
    /* Every expected item exactly once — no duplicates, no unknown ids. */
    const seen = new Set();
    for (const p of plan) {
      if (!p || typeof p.id !== 'string') { errors.push('every entry needs an id'); continue; }
      if (seen.has(p.id)) errors.push(T(p.id) + ' appears more than once');
      seen.add(p.id);
    }
    for (const p of plan) {
      if (!p || typeof p.id !== 'string') continue;
      if (!tokenOf[p.id]) { errors.push(T(p.id) + ' is not one of the work items'); continue; }
    }
    for (const item of ctx.movable) {
      const p = plan.find(x => x.id === item.id);
      if (!p) { errors.push(item.token + ' is missing from the plan'); continue; }
      if (p.kind !== item.kind || p.taskId !== item.taskId ||
          (item.kind === 'session' && p.sessionId !== item.sessionId)) {
        errors.push(item.token + ' was matched to the wrong planner item');
        continue;
      }
      if (p.dur !== item.dur) errors.push(item.token + ' must keep its exact duration of ' + item.dur + ' minutes');
      if (!Number.isFinite(p.newStart) || p.newStart < 0 || p.newStart % 1 !== 0) {
        errors.push(item.token + ' needs a valid whole-minute start time');
        continue;
      }
      if (p.newStart + item.dur > dayEnd) errors.push(item.token + ' would finish after ' + hhmmOf(dayEnd));
    }
    if (errors.length) return { ok: false, errors };
    /* No overlap with fixed commitments. */
    for (const p of plan) {
      const item = ctx.movable.find(m => m.id === p.id);
      for (let fi = 0; fi < ctx.fixed.length; fi++) {
        const f = ctx.fixed[fi];
        if (p.newStart < f.end && p.newStart + item.dur > f.start) {
          errors.push(item.token + ' would overlap fixed-' + (fi + 1) + ' (' + hhmmOf(f.start) + '–' + hhmmOf(f.end) + ')');
        }
      }
    }
    /* No overlap between work items, with the minimum break in between
       (this is what keeps the day strictly CHRONOLOGICAL with pauses). */
    const blocks = plan.map(p => {
      const item = ctx.movable.find(m => m.id === p.id);
      return { id: item.id, start: p.newStart, end: p.newStart + item.dur };
    }).sort((a, b) => a.start - b.start);
    for (let i = 1; i < blocks.length; i++) {
      if (blocks[i].start < blocks[i - 1].end + gap) {
        errors.push(T(blocks[i].id) + ' and ' + T(blocks[i - 1].id) +
          ' need a break of at least ' + gap + ' minutes between them');
      }
    }
    return errors.length ? { ok: false, errors } : { ok: true, errors: [] };
  }

  function validate(plan, ctx, opts) {
    return validateDetailed(plan, ctx, opts).ok;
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

  /* The AI may reason briefly before answering, and its reasoning can contain
     brackets of its own. Scan every '[' and keep the LAST array that parses
     as valid JSON — the final answer wins, not a stray bracket in the
     thinking. Returns the parsed array or null. */
  function extractJsonArray(text) {
    if (typeof text !== 'string') return null;
    let best = null;
    for (let i = text.indexOf('['); i >= 0; i = text.indexOf('[', i + 1)) {
      let depth = 0, inStr = false, esc = false, done = false;
      for (let j = i; j < text.length && !done; j++) {
        const ch = text[j];
        if (inStr) {
          if (esc) esc = false;
          else if (ch === '\\') esc = true;
          else if (ch === '"') inStr = false;
          continue;
        }
        if (ch === '"') inStr = true;
        else if (ch === '[' || ch === '{') depth++;
        else if (ch === ']' || ch === '}') {
          depth--;
          if (depth === 0) {
            try {
              const cand = JSON.parse(text.slice(i, j + 1));
              if (Array.isArray(cand)) best = cand;
            } catch (_) { /* a bracket in the reasoning; keep scanning */ }
            done = true;
          }
        }
      }
    }
    return best;
  }

  /* Parse + validate with EXPLAINABLE errors instead of a silent null, so the
     AI can be told exactly what to fix. Returns { plan } or { errors[] }.
     Errors use opaque tokens only — safe to send back to the provider. */
  function parseAIEntries(text, ctx, opts) {
    const arr = extractJsonArray(text);
    if (!arr) return { errors: ['the reply must end with one JSON array, one entry per work item, like [{"id":"w1","time":"16:30"}]'] };
    const tokens = ctx.movable.map(m => m.token);
    const seen = new Set();
    const errors = [];
    const times = {};
    for (const entry of arr) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) { errors.push('every entry must be an object'); continue; }
      const id = entry.id;
      if (typeof id !== 'string' || !tokens.includes(id)) { errors.push('"' + (id == null ? '?' : String(id)) + '" is not a known work item id'); continue; }
      if (seen.has(id)) { errors.push(id + ' appears more than once'); continue; }
      seen.add(id);
      if (typeof entry.time !== 'string' || !/^\d{1,2}:\d{2}$/.test(entry.time.trim())) { errors.push(id + ' needs a "time" like "16:30"'); continue; }
      const [h, min] = entry.time.trim().split(':').map(Number);
      const mins = h * 60 + min;
      if (!(mins >= 0) || mins >= 24 * 60 || min > 59) { errors.push(id + ' has a time outside the day'); continue; }
      times[id] = mins;
    }
    for (const m of ctx.movable) {
      if (!(m.token in times) && !errors.some(e => e.indexOf(m.token) >= 0)) errors.push(m.token + ' is missing from the plan');
    }
    if (errors.length) return { errors };
    /* Reconstruct COMPLETE plan entries from the real items (Phase 1 fix):
       id, taskId, kind, sessionId, title, dur, oldStart, newStart. */
    const plan = ctx.movable.map(item => ({
      id: item.id, taskId: item.taskId, kind: item.kind,
      sessionId: item.kind === 'session' ? item.sessionId : undefined,
      title: item.title, dur: item.dur,
      oldStart: item.start, newStart: times[item.token]
    }));
    const check = validateDetailed(plan, ctx, opts);
    return check.ok ? { plan } : { errors: check.errors };
  }

  /* Backwards-compatible entry point: plan or null. */
  function parseAIPlan(text, ctx, opts) {
    const r = parseAIEntries(text, ctx, opts);
    return r.plan || null;
  }

  function buildPrompt(ctx, opts) {
    const gap = Math.max(0, (opts && opts.gapMin) != null ? opts.gapMin : GAP_MIN);
    const dayEnd = (opts && opts.dayEnd) != null ? opts.dayEnd : DAY_END;
    /* PRIVACY: generic labels only — no titles, class or event names leave the device. */
    const fixedList = ctx.fixed.map((f, i) =>
      '- fixed-' + (i + 1) + ': ' + hhmmOf(f.start) + '\u2013' + hhmmOf(f.end) + ' (cannot move)').join('\n');
    /* PRIVACY: opaque tokens, relative due dates and generic priority words
       only — no titles, class or event names leave the device. */
    const moveList = ctx.movable.map(m =>
      '{"id": "' + m.token + '", "currently": "' + hhmmOf(m.start) + '", "minutes": ' + m.dur +
      ', "due": "' + (m.due || 'today') + '", "priority": "' + (m.priority || 'medium') + '"}').join('\n');
    return 'Here is a student\u2019s day that has scheduling conflicts.\n\n' +
      'FIXED COMMITMENTS (these times can never change):\n' + (fixedList || '(none)') +
      '\n\nMOVABLE WORK ITEMS (opaque tokens; durations in minutes):\n' + moveList +
      '\n\nRearrange ONLY the movable work items. Think about which items are most\n' +
      'urgent (soonest "due", highest "priority"), then produce a day where:\n' +
      '1. The work blocks run in clean CHRONOLOGICAL order with no overlaps, and\n' +
      '   nothing urgent happens after its deadline.\n' +
      '2. There is a break of at least ' + gap + ' minutes (15 when there is room) between\n' +
      '   consecutive work blocks \u2014 no back-to-back marathons.\n' +
      '3. The fixed commitments are worked around, and every item finishes before ' + hhmmOf(dayEnd) + '.\n' +
      '4. Every item keeps its exact duration (in minutes) from the list.\n' +
      '5. The day still flows naturally \u2014 do not push everything to the end when\n' +
      '   earlier room exists.\n\n' +
      'You may think briefly, but FINISH your reply with ONLY the JSON array, one\n' +
      'entry per movable item, like:\n' +
      '[{"id": "<the id from the list>", "time": "HH:MM"}]';
  }

  /* ---- Ask Velocity (with one self-correction round); fall back to the packer ---- */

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
    const sysMsg = { role: 'system', content: 'You are Velocity, the careful scheduling assistant inside a school planner. You may reason briefly about the day, but you finish with a single JSON array and nothing after it.' };
    let lastReply = null, lastErrors = null, unreachable = false;
    for (let attempt = 1; attempt <= 2; attempt++) {
      const msgs = [sysMsg, { role: 'user', content: buildPrompt(ctx, opts) }];
      if (attempt === 2 && lastReply != null && lastErrors) {
        /* Self-correction: show the AI its own rejected answer plus the exact
           validator complaints (opaque tokens only) and let it fix itself. */
        msgs.push({ role: 'assistant', content: String(lastReply).slice(0, 2000) });
        msgs.push({ role: 'user', content: 'Your suggestion was rejected: ' + lastErrors.join('; ') +
          '. Fix every problem and reply again, finishing with ONLY the corrected JSON array.' });
      }
      try {
        const reply = await assistant.raw(msgs);
        lastReply = reply;
        const parsed = parseAIEntries(reply, ctx, opts);
        if (parsed.plan) return { plan: parsed.plan, source: 'ai', ctx, attempts: attempt };
        lastErrors = parsed.errors || ['the reply could not be used'];
      } catch (e) {
        unreachable = true; /* provider unreachable — go straight to the offline packer */
        break;
      }
    }
    if (local.unschedulable) return Object.assign({ source: 'local', ctx, note: unreachable ? 'Velocity could not be reached.' : 'Velocity\u2019s suggestion could not be used safely.' }, local);
    return { plan: local.plan, source: 'local', ctx, note: unreachable
      ? 'Velocity could not be reached — this plan came from the built-in fixer and works offline.'
      : 'Velocity\u2019s suggestion could not be used safely, so this plan came from the built-in fixer.' };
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
    collectDay, dueHint, proposeLocal, propose, parseAIPlan, parseAIEntries,
    extractJsonArray, validate, validateDetailed, buildPrompt,
    applyPlan, undoPlan, unschedulableReason, GAP_MIN, DAY_END
  };

  global.ConflictFix = ConflictFix;
  if (typeof module !== 'undefined' && module.exports) module.exports = ConflictFix;
})(typeof window !== 'undefined' ? window : globalThis);
