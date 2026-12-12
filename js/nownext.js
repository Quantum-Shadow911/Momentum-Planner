/* Momentum — Live Now / Next card.
   Figures out what the student should be doing RIGHT NOW from the real clock:
   a running focus timer, a scheduled task or study session in progress, overdue
   work, the next scheduled item, or the best anytime task. Renders a live card
   into #nownextCard on the Dashboard and My day, and refreshes itself as time
   passes. The existing class "Up next" banner is separate and untouched. */
(function (global) {
  'use strict';

  function pad(n) { return String(n).padStart(2, '0'); }
  function minsOfDate(d) { return d.getHours() * 60 + d.getMinutes(); }
  function fmtClock(mins) {
    mins = ((Math.round(mins) % 1440) + 1440) % 1440;
    return Utils.fmtTime(pad(Math.floor(mins / 60)) + ':' + pad(Math.round(mins) % 60));
  }
  function esc(s) { return Utils.H ? Utils.H(s) : String(s == null ? '' : s); }

  /* ---------- scheduling model ---------- */

  function scheduledToday(state, today, nowMin) {
    const out = [];
    Priority.sessionsOn(state, today).forEach(({ task, session }) => {
      if (!session.time || task.status === 'completed') return;
      out.push({
        kind: 'session', refId: session.id, taskId: task.id, sessionId: session.id,
        title: task.title, className: (state.classes.find(c => c.id === task.classId) || {}).name || null,
        startMin: Utils.minutesOf(session.time), durMin: session.durationMin || 30,
        done: !!session.done, planned: session.durationMin || 30,
        actualMin: Math.round(((session.actualStart && session.actualEnd)
          ? (Date.parse(session.actualEnd) - Date.parse(session.actualStart)) / 60000 : 0)),
        dueDate: task.dueDate, task, session
      });
    });
    Priority.workOn(state, today).forEach(t => {
      const time = t.startTime || t.time;
      if (!time || t.status === 'completed') return;
      out.push({
        kind: 'task', refId: t.id, taskId: t.id, sessionId: null,
        title: t.title, className: (state.classes.find(c => c.id === t.classId) || {}).name || null,
        startMin: Utils.minutesOf(time), durMin: t.durationMin || 60,
        done: false, planned: t.durationMin || 60,
        actualMin: Math.round(t.actualMin || 0),
        dueDate: t.dueDate, task: t, session: null
      });
    });
    return out.sort((a, b) => a.startMin - b.startMin);
  }

  function nextScheduledDay(state, today, skipDays) {
    for (let i = skipDays || 1; i <= 14; i++) {
      const d = Utils.addDays(today, i);
      if (Planner.breakOn(state, d)) continue;
      const items = scheduledToday(state, d, 0);
      if (items.length) return { date: d, item: items[0], daysAhead: i };
    }
    return null;
  }

  /*
   * Status priority: a running focus timer is always NOW; then a scheduled
   * item whose window contains the current time; then overdue work; then the
   * next scheduled item today; then the recommended anytime task; then the
   * next scheduled day (UPCOMING).
   */
  function compute(state, nowArg) {
    const now = nowArg || new Date();
    const today = Utils.todayStr();
    const nowMin = minsOfDate(now);
    const sched = scheduledToday(state, today, nowMin);
    const timer = (global.Timer && Timer.status) ? Timer.status() : { active: false };

    const inProgress = sched.find(x => x.startMin <= nowMin && nowMin < x.startMin + x.durMin && !x.done) || null;
    const laterToday = sched.filter(x => x.startMin > nowMin && !x.done);

    let primary = null;
    if (timer.active && timer.taskId) {
      const t = state.tasks.find(x => x.id === timer.taskId) || null;
      primary = {
        status: 'NOW', reason: 'focus', kind: 'task', refId: timer.taskId,
        taskId: timer.taskId, sessionId: null, title: (t && t.title) || timer.title || 'Focus block',
        className: t ? ((state.classes.find(c => c.id === t.classId) || {}).name || null) : null,
        planned: t ? (t.durationMin || 60) : 60,
        actualMin: t ? Math.round(t.actualMin || 0) : 0,
        running: true, elapsedSec: timer.elapsedSec || 0,
        startMin: null, dueDate: t ? t.dueDate : null, task: t, session: null
      };
    } else if (inProgress) {
      primary = Object.assign({}, inProgress, {
        status: 'NOW', reason: 'scheduled', running: false,
        remainingMin: Math.max(1, inProgress.startMin + inProgress.durMin - nowMin)
      });
    }

    if (!primary) {
      const overdue = Priority.overdueTasks(state, today);
      if (overdue.length) {
        const t = overdue.slice().sort(Priority.byDue)[0];
        const days = Math.max(1, -Utils.daysUntil(t.dueDate, today));
        primary = {
          status: 'OVERDUE', kind: 'task', refId: t.id, taskId: t.id, sessionId: null,
          title: t.title, className: (state.classes.find(c => c.id === t.classId) || {}).name || null,
          planned: t.durationMin || 60, actualMin: Math.round(t.actualMin || 0),
          running: false, startMin: null, dueDate: t.dueDate, daysLate: days, task: t, session: null
        };
      }
    }

    if (!primary && laterToday.length) {
      const x = laterToday[0];
      primary = Object.assign({}, x, {
        status: 'NEXT', running: false,
        startsInMin: x.startMin - nowMin
      });
    }

    if (!primary) {
      const rec = Priority.recommended(state, {}) || null;
      if (rec) {
        const t = rec.task;
        primary = {
          status: 'ANYTIME', kind: 'task', refId: t.id, taskId: t.id, sessionId: null,
          why: rec.why || null,
          title: t.title, className: (state.classes.find(c => c.id === t.classId) || {}).name || null,
          planned: t.durationMin || 60, actualMin: Math.round(t.actualMin || 0),
          running: false, startMin: null, dueDate: t.dueDate, task: t, session: null
        };
      }
    }

    if (!primary) {
      const nx = nextScheduledDay(state, today, 1);
      if (nx) {
        primary = {
          status: 'UPCOMING', kind: nx.item.kind, refId: nx.item.refId, taskId: nx.item.taskId,
          sessionId: nx.item.sessionId, title: nx.item.title, className: nx.item.className,
          planned: nx.item.planned, actualMin: 0, running: false, startMin: null,
          dueDate: nx.item.dueDate, date: nx.date, daysAhead: nx.daysAhead,
          task: nx.item.task, session: nx.item.session
        };
      }
    }

    const nextRef = laterToday.find(x => !primary || x.refId !== primary.refId) ||
      (laterToday[0] && primary && laterToday[0].refId === primary.refId ? null : laterToday[0] || null);
    let upcoming = null;
    if (laterToday.length && (!primary || primary.status !== 'NOW' || laterToday[0].refId !== primary.refId)) {
      const x = laterToday.find(x => !primary || x.refId !== primary.refId) || null;
      if (x) upcoming = { title: x.title, startMin: x.startMin, kind: x.kind };
    }
    if (!upcoming) {
      const nx = nextScheduledDay(state, today, primary && primary.status === 'UPCOMING' ? (primary.daysAhead || 1) + 1 : 1);
      if (nx) upcoming = { title: nx.item.title, date: nx.date, kind: nx.item.kind, daysAhead: nx.daysAhead };
    }

    return { today, nowMin, primary, upcoming, scheduledCount: sched.length, overdueCount: Priority.overdueTasks(state, today).length };
  }

  /* ---------- card rendering ---------- */

  const CHIP = {
    NOW: { label: 'NOW', cls: 'nn-chip nn-now', icon: '<span data-icon="play" data-size="12"></span>' },
    NEXT: { label: 'NEXT', cls: 'nn-chip nn-next', icon: '<span data-icon="fast-forward" data-size="12"></span>' },
    UPCOMING: { label: 'UPCOMING', cls: 'nn-chip nn-upcoming', icon: '<span data-icon="calendar" data-size="12"></span>' },
    OVERDUE: { label: 'OVERDUE', cls: 'nn-chip nn-overdue', icon: '<span data-icon="triangle-alert" data-size="12"></span>' },
    ANYTIME: { label: 'ANYTIME', cls: 'nn-chip nn-anytime', icon: '<span data-icon="pin" data-size="12"></span>' }
  };

  function metaLine(p, upcoming) {
    const bits = [];
    if (p.className) bits.push(esc(p.className));
    if (p.status === 'NOW' && p.reason === 'scheduled') bits.push('until ' + fmtClock(p.startMin + p.durMin) + ' \u00B7 ' + p.remainingMin + ' min left');
    if (p.status === 'NEXT') bits.push('starts ' + fmtClock(p.startMin) + ' \u00B7 in ' + p.startsInMin + ' min');
    if (p.status === 'UPCOMING') bits.push(Utils.fmtDate(p.date, { long: false }) + (p.daysAhead ? ' \u00B7 in ' + p.daysAhead + ' day' + (p.daysAhead > 1 ? 's' : '') : ''));
    if (p.status === 'OVERDUE') bits.push('was due ' + Utils.fmtDateSmart(p.dueDate) + ' \u00B7 ' + p.daysLate + ' day' + (p.daysLate > 1 ? 's' : '') + ' late');
    if (p.dueDate && p.status !== 'OVERDUE' && p.status !== 'UPCOMING') bits.push('due ' + Utils.fmtDateSmart(p.dueDate));
    if (p.planned) bits.push('planned ' + Utils.fmtDuration(p.planned));
    if (p.actualMin > 0) bits.push('tracked ' + Utils.fmtDuration(p.actualMin));
    let html = bits.filter(Boolean).join(' \u00B7 ');
    if (upcoming) {
      const when = upcoming.startMin != null ? fmtClock(upcoming.startMin) : Utils.fmtDateSmart(upcoming.date);
      html += '<div class="muted small nn-then">Then: ' + esc(upcoming.title) + ' \u00B7 ' + when + '</div>';
    }
    return html;
  }

  function buttonsHtml(p) {
    const running = p.status === 'NOW' && p.reason === 'focus';
    const b = [];
    if (running) {
      b.push('<button class="btn btn-sm btn-primary" data-nn="pause">Pause</button>');
      b.push('<button class="btn btn-sm" data-nn="finish">Finish focus</button>');
    } else if (p.taskId && p.status !== 'UPCOMING') {
      b.push('<button class="btn btn-sm btn-primary" data-nn="start">' + (p.status === 'NOW' ? '<span data-icon="play" data-size="12"></span> Start focus' : 'Start focus') + '</button>');
    }
    if (p.kind === 'session' && p.sessionId) b.push('<button class="btn btn-sm" data-nn="doneSession"><span data-icon="check" data-size="12"></span> Done</button>');
    else if (p.taskId && p.status !== 'UPCOMING') b.push('<button class="btn btn-sm" data-nn="doneTask"><span data-icon="check" data-size="12"></span> Done</button>');
    if (p.taskId && p.status !== 'UPCOMING') b.push('<button class="btn btn-sm btn-ghost" data-nn="snooze">Snooze 30m</button>');
    if (p.taskId && (p.status === 'OVERDUE' || p.status === 'NEXT' || p.status === 'NOW')) b.push('<button class="btn btn-sm btn-ghost" data-nn="reschedule"><span data-icon="calendar" data-size="12"></span> Reschedule</button>');
    return b.join(' ');
  }

  function cardHtml(res) {
    const p = res.primary;
    if (!p) {
      return '<div class="card nn-card" id="nnCard"><div class="nn-head"><span class="nn-chip nn-anytime"><span data-icon="pin" data-size="12"></span> ANYTIME</span></div>' +
        '<div class="nn-title">Nothing scheduled yet</div>' +
        '<div class="muted small">Add a task or plan study sessions \u2014 this card will show you what to do next.</div></div>';
    }
    const c = CHIP[p.status] || CHIP.ANYTIME;
    let timerBit = '';
    if (p.status === 'NOW' && p.reason === 'focus') {
      const s = Math.floor((p.elapsedSec || 0) % 60), m = Math.floor((p.elapsedSec || 0) / 60);
      timerBit = '<span class="nn-live"><span data-icon="circle" data-size="12"></span> ' + m + ':' + pad(s) + ' focus running</span>';
    }
    return '<div class="card nn-card" id="nnCard">' +
      '<div class="nn-head"><span class="' + c.cls + '">' + c.icon + ' ' + c.label + '</span>' + timerBit +
      '<span class="nn-when muted small">' + Utils.fmtTime(pad(Math.floor(res.nowMin / 60)) + ':' + pad(res.nowMin % 60)) + '</span></div>' +
      '<div class="nn-title">' + esc(p.title) + '</div>' +
      (p.status === 'ANYTIME' && p.why ? '<div class="nn-meta small">' + esc(p.why) + '</div>' : '') +
      '<div class="nn-meta small">' + metaLine(p, res.upcoming) + '</div>' +
      '<div class="row nn-actions">' + buttonsHtml(p) + '</div></div>';
  }

  /* ---------- actions ---------- */

  function confirmMove(kind, ref, label) {
    return UI.confirmDialog({
      title: 'Reschedule ' + (kind === 'session' ? 'study session' : 'task') + '?',
      message: label, confirmLabel: 'Move it'
    });
  }

  async function reschedule(res) {
    const p = res.primary;
    if (!p || !p.taskId) return;
    const defDate = res.today;
    const defTime = p.startMin != null ? pad(Math.floor(p.startMin / 60)) + ':' + pad(p.startMin % 60) : '';
    const dateStr = await UI.promptDialog({
      title: 'Reschedule \u201C' + (p.title || '').slice(0, 60) + '\u201D',
      message: 'New work date (the original due date is kept).',
      value: defDate, required: true, type: 'text'
    });
    if (!dateStr) return;
    const timeStr = await UI.promptDialog({
      title: 'Start time', message: 'Time of day (leave empty for no time).', value: defTime, type: 'text'
    });
    if (timeStr === null) return;
    const label = p.kind === 'session'
      ? 'Move the study session from ' + Utils.fmtDateSmart(p.session.date) + (p.session.time ? ' ' + Utils.fmtTime(p.session.time) : '') + ' to ' + Utils.fmtDateSmart(dateStr) + (timeStr ? ' at ' + timeStr : '') + '?'
      : 'Move this task\u2019s work time to ' + Utils.fmtDateSmart(dateStr) + (timeStr ? ' at ' + timeStr : '') + '? The due date stays ' + (p.dueDate ? Utils.fmtDateSmart(p.dueDate) : 'unchanged') + '.';
    const ok = await confirmMove(p.kind, p, label);
    if (!ok) return;
    if (p.kind === 'session' && p.sessionId) Store.moveSession(p.taskId, p.sessionId, dateStr, timeStr || undefined);
    else Store.update(st => {
      const t = st.tasks.find(x => x.id === p.taskId);
      if (!t) return;
      t.startDate = dateStr;
      if (timeStr) { t.startTime = timeStr; t.time = ''; }
      else if (timeStr === '') { t.startTime = ''; }
      t.updatedAt = new Date().toISOString();
    }, { type: 'task-updated', id: p.taskId });
    UI.toast('success', 'Rescheduled', p.title + ' \u2192 ' + Utils.fmtDateSmart(dateStr) + (timeStr ? ' ' + timeStr : ''));
  }

  function snooze(res) {
    const p = res.primary;
    if (!p || !p.taskId) return;
    UI.toast('info', 'Snoozed 30 min', 'We\u2019ll nudge you about \u201C' + p.title + '\u201D in 30 minutes (this session).');
    setTimeout(() => {
      const t = Store.getTask(p.taskId);
      if (t && t.status !== 'completed') UI.toast('reminder', 'Snooze reminder', p.title + ' \u2014 still waiting for you.');
    }, 30 * 60 * 1000);
  }

  function wire(host, res) {
    const card = host.querySelector('#nnCard');
    if (!card) return;
    const p = res.primary;
    card.querySelectorAll('[data-nn]').forEach(btn => btn.addEventListener('click', async () => {
      const act = btn.dataset.nn;
      if (act === 'start' && p.taskId) { Timer.start(p.taskId, p.title); render(host); }
      else if (act === 'pause' && Timer.status().running) { Timer.pause(); render(host); }
      else if (act === 'finish') { const r = Timer.finish(); if (r) UI.toast('success', 'Focus finished', Utils.fmtDuration(r.minutes) + ' tracked on \u201C' + r.title + '\u201D'); render(host); }
      else if (act === 'doneTask' && p.taskId) { Store.setTaskStatus(p.taskId, 'completed'); }
      else if (act === 'doneSession' && p.taskId && p.sessionId) { Store.toggleSession(p.taskId, p.sessionId); }
      else if (act === 'snooze') snooze(res);
      else if (act === 'reschedule') await reschedule(res);
    }));
  }

  function render(host) {
    let box = host && host.querySelector ? host.querySelector('#nownextCard') : null;
    if (!box && typeof document !== 'undefined') box = document.getElementById('nownextCard');
    if (!box) return;
    try {
      const res = compute(Store.get());
      box.innerHTML = cardHtml(res);
      if (global.Icon) global.Icon.hydrate(box);
      wire(box, res);
    } catch (e) {
      box.innerHTML = '<div class="card nn-card"><div class="muted small">Could not load the Now / Next card.</div></div>';
    }
  }

  /* Self-refresh: every 30 s, plus on every focus-timer tick while running. */
  let ticker = null;
  let tickBound = false;
  function ensureTicker() {
    if (!ticker) ticker = setInterval(() => {
      render();
      if (global.Timeline && Timeline.refreshInline) Timeline.refreshInline();
    }, 30000);
    if (!tickBound && global.Timer && Timer.onTick) {
      tickBound = true;
      Timer.onTick(() => {
        render();
        if (global.Timeline && Timeline.refreshInline) Timeline.refreshInline();
      });
    }
  }

  global.NowNext = { compute, render, ensureTicker, scheduledToday, nextScheduledDay };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.NowNext;
})(typeof window !== 'undefined' ? window : globalThis);
