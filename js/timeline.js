/* Momentum — Planned vs actual daily timeline.
   Two lanes for one day: what was planned (scheduled tasks + study sessions)
   and what actually happened (real focus-timer intervals + manual logs, with
   corrections supported). Completed, missed, delayed and longer-than-estimated
   items are highlighted; overlapping actual time is merged so nothing is
   double-counted; a completed task is never assumed to have taken its
   estimated duration. History is preserved per day. */
(function (global) {
  'use strict';

  function pad(n) { return String(n).padStart(2, '0'); }
  function esc(s) { return Utils.H ? Utils.H(s) : String(s == null ? '' : s); }

  /* Merge overlapping/adjacent minute intervals so actual time is counted once. */
  function mergeIntervals(list) {
    const items = list.slice().sort((a, b) => a[0] - b[0]);
    const out = [];
    items.forEach(iv => {
      const last = out[out.length - 1];
      if (last && iv[0] <= last[1]) last[1] = Math.max(last[1], iv[1]);
      else out.push([iv[0], iv[1]]);
    });
    return out;
  }

  function minsSinceEpoch(iso) { return Math.round(Date.parse(iso) / 60000); }
  function dayMin(dateStr, iso) { return minsSinceEpoch(iso) - Math.floor(Utils.parseDate(dateStr).getTime() / 60000); }
  function fmtRange(a, b) { return Utils.fmtTime(pad(Math.floor(a / 60)) + ':' + pad(Math.round(a) % 60)) + '–' + Utils.fmtTime(pad(Math.floor(b / 60)) + ':' + pad(Math.round(b) % 60)); }

  /* Planned items for the day: timed study sessions + timed tasks. */
  function plannedFor(state, dateStr) {
    const out = [];
    Priority.sessionsOn(state, dateStr).forEach(({ task, session }) => {
      out.push({
        key: 'session:' + session.id, kind: 'session', taskId: task.id, sessionId: session.id,
        title: task.title, className: (state.classes.find(c => c.id === task.classId) || {}).name || null,
        startMin: session.time ? Utils.minutesOf(session.time) : null,
        plannedMin: session.durationMin || 30,
        done: !!session.done,
        actualStart: session.actualStart || null,
        actualEnd: session.actualEnd || null
      });
    });
    const items = Priority.allOn(state, dateStr);
    const work = Priority.workOn(state, dateStr);
    items.filter(t => t.time && t.status !== 'completed').forEach(t => {
      out.push({
        key: 'task:' + t.id, kind: 'task', taskId: t.id, sessionId: null,
        title: t.title, className: (state.classes.find(c => c.id === t.classId) || {}).name || null,
        startMin: Utils.minutesOf(t.time), plannedMin: t.durationMin || 60,
        done: false, actualStart: null, actualEnd: null
      });
    });
    work.filter(t => t.startTime && t.status !== 'completed').forEach(t => {
      if (out.some(x => x.key === 'task:' + t.id)) return;
      out.push({
        key: 'task:' + t.id, kind: 'task', taskId: t.id, sessionId: null,
        title: t.title, className: (state.classes.find(c => c.id === t.classId) || {}).name || null,
        startMin: Utils.minutesOf(t.startTime), plannedMin: t.durationMin || 60,
        done: false, actualStart: null, actualEnd: null
      });
    });
    /* Completed work scheduled on this day still belongs on the timeline. */
    state.tasks.filter(t => t.status === 'completed' && t.startDate === dateStr && t.dueDate !== dateStr && t.startTime)
      .forEach(t => {
        if (out.some(x => x.key === 'task:' + t.id)) return;
        out.push({
          key: 'task:' + t.id, kind: 'task', taskId: t.id, sessionId: null,
          title: t.title, className: (state.classes.find(c => c.id === t.classId) || {}).name || null,
          startMin: Utils.minutesOf(t.startTime), plannedMin: t.durationMin || 60,
          done: true, actualStart: null, actualEnd: null
        });
      });
    /* Completed timed work still belongs on the timeline. */
    items.filter(t => (t.time || t.startTime) && t.status === 'completed').forEach(t => {
      out.push({
        key: 'task:' + t.id, kind: 'task', taskId: t.id, sessionId: null,
        title: t.title, className: (state.classes.find(c => c.id === t.classId) || {}).name || null,
        startMin: Utils.minutesOf(t.time || t.startTime), plannedMin: t.durationMin || 60,
        done: true, actualStart: null, actualEnd: null
      });
    });
    return out.sort((a, b) => (a.startMin == null ? 9999 : a.startMin) - (b.startMin == null ? 9999 : b.startMin));
  }

  /* Actual intervals for the day, grouped by task (and session where known),
     merged so overlapping recordings never double-count. */
  function actualFor(state, dateStr) {
    const logs = (state.dayLogs && state.dayLogs[dateStr]) || [];
    const byTask = new Map();
    logs.forEach(l => {
      const key = l.taskId || '_unlinked';
      if (!byTask.has(key)) byTask.set(key, { intervals: [], kinds: new Set(), notes: [] });
      const g = byTask.get(key);
      g.intervals.push([dayMin(dateStr, l.start), dayMin(dateStr, l.end)]);
      g.kinds.add(l.kind);
      if (l.note) g.notes.push(l.note);
    });
    /* Sessions carry their own first-start/last-end record — include it so a
       day viewed later still shows real times even if logs were trimmed. */
    state.tasks.forEach(t => (t.sessions || []).forEach(ses => {
      if (ses.date !== dateStr || !ses.actualStart || !ses.actualEnd) return;
      const key = t.id;
      if (!byTask.has(key)) byTask.set(key, { intervals: [], kinds: new Set(), notes: [] });
      byTask.get(key).intervals.push([dayMin(dateStr, ses.actualStart), dayMin(dateStr, ses.actualEnd)]);
    }));
    const out = new Map();
    byTask.forEach((g, key) => {
      const merged = mergeIntervals(g.intervals);
      out.set(key, {
        intervals: merged,
        minutes: merged.reduce((sum, iv) => sum + (iv[1] - iv[0]), 0),
        firstStart: merged.length ? merged[0][0] : null,
        lastEnd: merged.length ? merged[merged.length - 1][1] : null,
        manual: g.kinds.has('manual'),
        focus: g.kinds.has('focus'),
        notes: g.notes
      });
    });
    return out;
  }

  /* Status per planned item, judged only on real evidence. */
  function statusOf(item, actual, dayStatus, nowMin) {
    if (item.done) return 'completed';
    if (actual && actual.minutes) {
      /* Evidence-based labels apply on any day: a late start or a longer run
         is visible in history too, not just live. */
      if (actual.firstStart != null && item.startMin != null && actual.firstStart > item.startMin + 10) return 'delayed';
      if (item.plannedMin && actual.minutes > item.plannedMin * 1.25) return 'longer';
      return dayStatus === 'today' ? 'working' : 'worked';
    }
    if (dayStatus === 'past') return 'missed';
    if (dayStatus === 'today' && item.startMin != null && nowMin > item.startMin + item.plannedMin) return 'missed';
    return 'upcoming';
  }

  const STATUS_LABEL = {
    completed: ['<span data-icon="check" data-size="12"></span> Completed', 'tl-completed'],
    worked: ['\u2022 Worked (unscheduled finish)', 'tl-worked'],
    missed: ['<span data-icon="triangle-alert" data-size="12"></span> Missed', 'tl-missed'],
    delayed: ['<span data-icon="clock" data-size="12"></span> Started late', 'tl-delayed'],
    longer: ['<span data-icon="trending-up" data-size="12"></span> Longer than planned', 'tl-longer'],
    working: ['<span data-icon="circle" data-size="12"></span> In progress / worked', 'tl-working'],
    upcoming: ['\u00B7 Ahead', 'tl-upcoming']
  };

  function buildDay(state, dateStr) {
    const today = Utils.todayStr();
    const dayStatus = dateStr < today ? 'past' : (dateStr === today ? 'today' : 'future');
    const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
    const actualMap = actualFor(state, dateStr);
    const planned = plannedFor(state, dateStr);
    const items = planned.map(p => {
      const actual = actualMap.get(p.taskId) || null;
      return Object.assign({}, p, {
        actual,
        status: statusOf(p, actual, dayStatus, nowMin)
      });
    });
    const linkedKeys = new Set(items.map(i => i.taskId));
    const extraActual = [];
    actualMap.forEach((a, key) => {
      if (linkedKeys.has(key) || key === '_unlinked') return;
      const t = state.tasks.find(x => x.id === key);
      extraActual.push({ title: t ? t.title : 'Other work', taskId: key, actual: a, status: 'worked' });
    });
    const unlinked = actualMap.get('_unlinked');
    if (unlinked) extraActual.push({ title: 'Untracked work', taskId: null, actual: unlinked, status: 'worked' });
    return { date: dateStr, dayStatus, nowMin, items, extraActual, hasData: items.length > 0 || extraActual.length > 0 };
  }

  /* ---------- modal ---------- */

  function laneRow(item, dateStr, allowLog) {
    const [label, cls] = STATUS_LABEL[item.status] || STATUS_LABEL.upcoming;
    const planWhen = item.startMin != null
      ? fmtRange(item.startMin, item.startMin + item.plannedMin)
      : (item.kind === 'session' ? 'no time set' : 'anytime');
    const actual = item.actual;
    const actualWhen = actual && actual.firstStart != null
      ? fmtRange(Math.max(0, actual.firstStart), Math.min(1439, actual.lastEnd))
      : '—';
    const actualMin = actual ? actual.minutes : 0;
    const diff = actualMin && item.plannedMin ? (actualMin - item.plannedMin) : null;
    const diffTxt = diff == null ? '' : ' (' + (diff > 0 ? '+' : '') + diff + ' min vs plan)';
    return '<div class="tl-row ' + cls + '">' +
      '<div class="tl-plan"><span class="tl-when">' + planWhen + '</span>' +
      '<div><strong>' + esc(item.title) + '</strong>' +
      (item.className ? ' <span class="muted small">' + esc(item.className) + '</span>' : '') +
      '<div class="muted small">' + (item.kind === 'session' ? 'Study session' : 'Task') + ' \u00B7 ' + Utils.fmtDuration(item.plannedMin) + ' planned' +
      (actual && actual.manual ? ' \u00B7 includes manual entries' : '') +
      (actual && actual.notes.length ? ' \u00B7 ' + esc(actual.notes.join('; ')) : '') + '</div></div>' +
      '<span class="badge tl-badge">' + label + '</span></div>' +
      '<div class="tl-actual"><span class="tl-when">' + actualWhen + '</span>' +
      '<div>' + (actualMin ? '<strong>' + Utils.fmtDuration(actualMin) + '</strong> actual' + diffTxt : '<span class="muted">No actual time recorded</span>') +
      (item.taskId && allowLog ? ' <button class="link-btn tl-log" data-task="' + item.taskId + '" data-session="' + (item.sessionId || '') + '" data-title="' + esc(item.title).slice(0, 80) + '">Log actual time</button>' : '') +
      '</div></div></div>';
  }

  function open(dateStr) {
    const state = Store.get();
    const day = buildDay(state, dateStr);
    const wrap = document.createElement('div');
    const today = Utils.todayStr();
    const nowLine = day.dayStatus === 'today'
      ? '<div class="tl-now"><span>Current time \u00B7 ' + Utils.fmtTime(pad(Math.floor(day.nowMin / 60)) + ':' + pad(day.nowMin % 60)) + '</span></div>' : '';

    wrap.innerHTML = nowLine +
      (day.hasData
        ? '<div class="tl-heads"><div><strong><span data-icon="clipboard-list" data-size="13"></span> Planned</strong></div><div><strong><span data-icon="timer" data-size="13"></span> What actually happened</strong></div></div>' +
          '<div class="tl-rows">' + day.items.map(i => laneRow(i, dateStr, true)).join('') +
          (day.extraActual.length ? '<div class="tl-extra"><div class="muted small" style="margin:8px 0 4px">Actual time without a planned slot that day:</div>' +
            day.extraActual.map(x => '<div class="tl-row tl-worked"><div class="tl-plan"><span class="tl-when"></span><div><strong>' + esc(x.title) + '</strong></div></div>' +
              '<div class="tl-actual"><span class="tl-when">' + x.actual.intervals.map(iv => fmtRange(Math.max(0, iv[0]), Math.min(1439, iv[1]))).join(', ') + '</span><div><strong>' + Utils.fmtDuration(x.actual.minutes) + '</strong> actual</div></div></div>').join('') + '</div>' : '') +
          '</div>'
        : '<div class="muted" style="padding:18px 0"><span data-icon="calendar" data-size="14"></span> Nothing was planned for ' + Utils.fmtDateSmart(dateStr) + '. Plan study sessions or set a time on a task and it will appear here.</div>') +
      '<div class="muted small" style="margin-top:10px">Actual time comes only from the focus timer and manual entries \u2014 finishing a task never invents time. Historical days stay saved here.</div>';

    wrap.querySelectorAll('.tl-log').forEach(btn => btn.addEventListener('click', async () => {
      const start = await UI.promptDialog({
        title: 'Actual start time', message: 'When did work on \u201C' + btn.dataset.title + '\u201D start? (HH:MM, 24h)',
        value: '15:00', required: true
      });
      if (!start) return;
      const end = await UI.promptDialog({
        title: 'Actual end time', message: 'When did it end? (HH:MM, 24h)', value: '16:00', required: true
      });
      if (!end) return;
      const mk = hm => {
        const m = /^(\d{1,2}):(\d{2})$/.exec(String(hm).trim());
        if (!m) return null;
        const d = Utils.parseDate(dateStr);
        d.setHours(Math.min(23, Number(m[1])), Math.min(59, Number(m[2])), 0, 0);
        return d.toISOString();
      };
      const s = mk(start), e = mk(end);
      if (!s || !e || Date.parse(e) <= Date.parse(s)) { UI.toast('error', 'Invalid time', 'End must be after start.'); return; }
      Store.logManualTime(dateStr, { taskId: btn.dataset.task || null, sessionId: btn.dataset.session || null, start: s, end: e, note: 'manually logged' });
      UI.toast('success', 'Actual time saved', Utils.fmtDateSmart(dateStr));
      open(dateStr); /* refresh with the new evidence */
    }));

    UI.openModal({
      title: 'Planned vs actual \u2014 ' + Utils.fmtDate(dateStr, { long: true }),
      large: true, footer: false, body: wrap
    });
  }

  /* ---------- inline dashboard card (always visible, no click needed) ---------- */

  let inlineHost = null;
  function renderInline(host, dateStr) {
    const state = Store.get();
    const day = buildDay(state, dateStr);
    const nowLine = day.dayStatus === 'today'
      ? '<div class="tl-now"><span>Current time \u00B7 ' + Utils.fmtTime(pad(Math.floor(day.nowMin / 60)) + ':' + pad(day.nowMin % 60)) + '</span></div>' : '';
    host.innerHTML =
      '<div class="tl-heads"><div><strong><span data-icon="clipboard-list" data-size="13"></span> Planned</strong></div><div><strong><span data-icon="timer" data-size="13"></span> What actually happened</strong></div></div>' + nowLine +
      (day.hasData
        ? '<div class="tl-rows">' + day.items.map(i => laneRow(i, dateStr, false)).join('') + '</div>'
        : '<div class="muted" style="padding:10px 0"><span data-icon="calendar" data-size="14"></span> Nothing planned for ' + esc(Utils.fmtDateSmart(dateStr)) + ' yet. Give a task a time or plan a study session and it shows up here.</div>') +
      '<div class="spread" style="margin-top:10px"><span class="muted small">Real time from the focus timer \u2014 finishing a task never invents time.</span>' +
      '<button class="link-btn" data-tl-full>Open full timeline \u2192</button></div>';
    if (global.Icon) global.Icon.hydrate(host);
    const full = host.querySelector('[data-tl-full]');
    if (full) full.addEventListener('click', () => open(dateStr));
    inlineHost = { host, dateStr };
    return day;
  }
  function refreshInline() {
    if (!inlineHost || !inlineHost.host || !inlineHost.host.isConnected) { inlineHost = null; return; }
    renderInline(inlineHost.host, inlineHost.dateStr);
  }

  global.Timeline = { buildDay, open, mergeIntervals, plannedFor, actualFor, renderInline, refreshInline };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.Timeline;
})(typeof window !== 'undefined' ? window : globalThis);
