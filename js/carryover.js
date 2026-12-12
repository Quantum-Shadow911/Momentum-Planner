/* Momentum — Daily carryover ("Needs attention").
   Yesterday's unfinished tasks and study sessions, surfaced once, decided once:
   keep today, pick another date, leave unscheduled, mark done, or remove.
   The original due date is always preserved, nothing is ever moved silently,
   and every decision is written to a history log. */
(function (global) {
  'use strict';

  function esc(s) { return Utils.H ? Utils.H(s) : String(s == null ? '' : s); }

  /*
   * An entry appears until it is decided. Sources for "was on yesterday's plate":
   *  - undone study sessions scheduled yesterday
   *  - undone tasks whose work date (startDate) was yesterday
   *  - undone tasks that were already due yesterday or earlier (overdue)
   * Tasks due today or later are NOT carryover — they are still on time.
   */
  function list(state, todayArg) {
    const today = todayArg || Utils.todayStr();
    const yesterday = Utils.addDays(today, -1);
    const decided = new Set((state.carryoverLog || [])
      .filter(c => c.for === yesterday)
      .map(c => (c.kind === 'session' ? 'session:' + c.sessionId : 'task:' + c.taskId)));
    const out = [];
    const seen = new Set();

    state.tasks.forEach(t => {
      if (t.status === 'completed') return;
      (t.sessions || []).forEach(ses => {
        if (ses.date !== yesterday || ses.done) return;
        const key = 'session:' + ses.id;
        if (decided.has(key) || seen.has(key)) return;
        seen.add(key);
        out.push({
          kind: 'session', for: yesterday, taskId: t.id, sessionId: ses.id,
          task: t, session: ses, title: t.title,
          className: (state.classes.find(c => c.id === t.classId) || {}).name || null,
          dueDate: t.dueDate, planned: ses.durationMin || 30,
          time: ses.time || null
        });
      });
    });

    state.tasks.forEach(t => {
      if (t.status === 'completed') return;
      const key = 'task:' + t.id;
      if (seen.has(key) || decided.has(key)) return;
      const over = t.dueDate && t.dueDate <= yesterday;
      const workedYesterday = t.startDate === yesterday;
      if (!over && !workedYesterday) return;
      seen.add(key);
      out.push({
        kind: 'task', for: yesterday, taskId: t.id, sessionId: null,
        task: t, title: t.title,
        className: (state.classes.find(c => c.id === t.classId) || {}).name || null,
        dueDate: t.dueDate,
        daysLate: t.dueDate ? Math.max(1, -Utils.daysUntil(t.dueDate, today)) : 0,
        planned: t.durationMin || t.estimateMin || 0,
        workedYesterday
      });
    });

    return out.sort((a, b) => (a.dueDate || '9999') < (b.dueDate || '9999') ? -1 : 1);
  }

  /* Apply a decision. Every action is explicit and logged. */
  function decide(entry, action, opts) {
    const today = Utils.todayStr();
    const arg = opts || {};
    const log = extra => Store.logCarryover(Object.assign({
      on: today, for: entry.for, kind: entry.kind, taskId: entry.taskId,
      sessionId: entry.sessionId, title: entry.title, action
    }, extra || {}));

    if (action === 'keep' || action === 'reschedule') {
      const target = action === 'keep' ? today : arg.date;
      if (!target) return null;
      if (entry.kind === 'session' && entry.sessionId) {
        Store.moveSession(entry.taskId, entry.sessionId, target, arg.time !== undefined ? arg.time : undefined);
      } else {
        Store.update(st => {
          const t = st.tasks.find(x => x.id === entry.taskId);
          if (!t) return;
          t.startDate = target;
          t.updatedAt = new Date().toISOString();
        }, { type: 'task-updated', id: entry.taskId });
      }
      return log({ targetDate: target });
    }
    if (action === 'unschedule') {
      /* Tasks: drop the work date, keep the deadline. Sessions: stay on their
         original day as a record and simply stop being suggested. */
      if (entry.kind === 'task') {
        Store.update(st => {
          const t = st.tasks.find(x => x.id === entry.taskId);
          if (!t) return;
          t.startDate = '';
          t.updatedAt = new Date().toISOString();
        }, { type: 'task-updated', id: entry.taskId });
      }
      return log({});
    }
    if (action === 'complete') {
      if (entry.kind === 'session' && entry.sessionId) Store.toggleSession(entry.taskId, entry.sessionId);
      else Store.setTaskStatus(entry.taskId, 'completed');
      return log({});
    }
    if (action === 'remove') {
      if (entry.kind === 'session' && entry.sessionId) Store.removeSession(entry.taskId, entry.sessionId);
      else Store.deleteTask(entry.taskId); /* goes to trash, restorable */
      return log({});
    }
    return null;
  }

  /* ---------- section rendering (My day) ---------- */

  function entryHtml(e, today) {
    const due = e.dueDate
      ? (e.dueDate < today ? '<span class="badge badge-overdue">' + (e.daysLate || Math.max(1, -Utils.daysUntil(e.dueDate, today))) + 'd late</span>' : '<span class="badge badge-cat">due ' + Utils.fmtDateSmart(e.dueDate) + '</span>')
      : '<span class="badge">no deadline</span>';
    const bits = [];
    if (e.className) bits.push(esc(e.className));
    bits.push(e.kind === 'session' ? 'study session' : 'task');
    if (e.time) bits.push(Utils.fmtTime(e.time));
    if (e.planned) bits.push(Utils.fmtDuration(e.planned) + ' planned');
    return '<div class="task-item co-item" data-kind="' + e.kind + '" data-task="' + e.taskId + '" data-session="' + (e.sessionId || '') + '">' +
      '<div class="task-main"><div class="task-title-line"><strong>' + esc(e.title) + '</strong> ' + due + '</div>' +
      '<div class="muted small">' + bits.join(' \u00B7 ') + '</div></div>' +
      '<div class="row co-actions">' +
      '<button class="btn btn-sm btn-primary" data-co="keep">Keep today</button>' +
      '<button class="btn btn-sm" data-co="reschedule">Pick date</button>' +
      '<button class="btn btn-sm btn-ghost" data-co="unschedule">Leave unscheduled</button>' +
      '<button class="btn btn-sm btn-ghost" data-co="complete"><span data-icon="check" data-size="13"></span> Done</button>' +
      '<button class="btn btn-sm btn-danger" data-co="remove"><span data-icon="x" data-size="13"></span> Remove</button>' +
      '</div></div>';
  }

  function render(host, todayArg, opts) {
    let box = host && host.querySelector ? host.querySelector('#carryoverSection') : null;
    if (!box && typeof document !== 'undefined') box = document.getElementById('carryoverSection');
    if (!box) return;
    const today = todayArg || Utils.todayStr();
    if (today !== Utils.todayStr()) { box.innerHTML = ''; return; }
    const entries = list(Store.get(), today);
    if (!entries.length) {
      /* Compact hosts (e.g. the dashboard) stay quiet when there is nothing to carry over. */
      if (opts && opts.hideEmpty) { box.innerHTML = ''; return; }
      box.innerHTML = '<div class="card co-card"><div class="co-empty muted small"><span data-icon="circle-check" data-size="14"></span> Nothing carried over \u2014 yesterday\u2019s plan was finished or already sorted.</div></div>';
      return;
    }
    box.innerHTML = '<div class="card co-card"><div class="card-title"><span><span data-icon="bell" data-size="14"></span> Needs attention \u2014 carried over from yesterday (' + entries.length + ')</span>' +
      '<button class="link-btn" id="coHistory">History \u2192</button></div>' +
      '<div class="task-list">' + entries.map(e => entryHtml(e, today)).join('') + '</div></div>';
    if (global.Icon) global.Icon.hydrate(box);

    box.querySelectorAll('[data-co]').forEach(btn => btn.addEventListener('click', async ev => {
      const item = ev.target.closest('.co-item');
      const entry = entries.find(x => x.taskId === item.dataset.task && (x.sessionId || '') === item.dataset.session);
      if (!entry) return;
      const act = btn.dataset.co;
      if (act === 'reschedule') {
        const date = await UI.promptDialog({
          title: 'Pick a new work date', message: 'The original due date stays where it is.',
          value: today, required: true
        });
        if (!date) return;
        decide(entry, 'reschedule', { date });
        UI.toast('success', 'Moved', entry.title + ' \u2192 ' + Utils.fmtDateSmart(date));
      } else if (act === 'keep') {
        decide(entry, 'keep');
        UI.toast('success', 'Kept for today', entry.title);
      } else if (act === 'unschedule') {
        decide(entry, 'unschedule');
        UI.toast('info', 'Left unscheduled', entry.title + (entry.kind === 'task' ? ' \u2014 due date kept, no work date.' : ''));
      } else if (act === 'complete') {
        decide(entry, 'complete');
        UI.toast('success', 'Done', entry.title);
      } else if (act === 'remove') {
        const ok = await UI.confirmDialog({
          title: 'Remove \u201C' + entry.title.slice(0, 60) + '\u201D?',
          message: entry.kind === 'task' ? 'The task moves to the trash, where it can be restored.' : 'The study session is removed from the task.',
          confirmLabel: 'Remove', danger: true
        });
        if (!ok) return;
        decide(entry, 'remove');
      }
    }));

    const hist = box.querySelector('#coHistory');
    if (hist) hist.addEventListener('click', () => openHistory());
  }

  function openHistory() {
    const log = (Store.get().carryoverLog || []).slice().reverse().slice(0, 60);
    const rows = log.length ? log.map(c =>
      '<div class="task-item"><div class="task-main"><div class="task-title-line"><strong>' + esc(c.title) + '</strong>' +
      ' <span class="badge">' + esc(c.action) + '</span></div>' +
      '<div class="muted small">' + esc(c.kind) + ' \u00B7 was for ' + Utils.fmtDateSmart(c.for) + ' \u00B7 decided ' + Utils.fmtDateSmart(c.on) + '</div></div></div>'
    ).join('') : '<div class="muted small">No carryover decisions yet.</div>';
    UI.openModal({ title: 'Carryover history', body: '<div class="task-list">' + rows + '</div>' });
  }

  global.Carryover = { list, decide, render, openHistory };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.Carryover;
})(typeof window !== 'undefined' ? window : globalThis);
