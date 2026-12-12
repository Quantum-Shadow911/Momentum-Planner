/* Momentum — Assignment board: drag assignments between To sort / Scheduled /
   In progress / Done, pick the day you want to do each one, or let the AI
   schedule them all at once. */
(function (global) {
  'use strict';

  const COLUMNS = [
    { id: 'sort', icon: 'inbox', label: 'To sort', hint: 'Drop here to clear the plan and decide later.' },
    { id: 'scheduled', icon: 'calendar-days', label: 'Scheduled', hint: 'Drop here to pick the day you\u2019ll do it.' },
    { id: 'doing', icon: 'timer', label: 'In progress', hint: 'Drop here when you\u2019ve started.' },
    { id: 'done', icon: 'circle-check', label: 'Done', hint: '' }
  ];

  function columnOf(t, today) {
    if (t.status === 'completed') return 'done';
    if (t.status === 'in-progress') return 'doing';
    if (t.startDate || (t.sessions || []).some(s => !s.done && s.date >= today)) return 'scheduled';
    return 'sort';
  }

  function taskClassOf(t) {
    return (Store.get().classes || []).find(c => c.id === t.classId) || null;
  }

  function dueChip(t, today) {
    if (!t.dueDate) return '';
    const n = Utils.daysUntil(t.dueDate, today);
    if (t.status === 'completed') return `<span class="meta-txt"><span data-icon="calendar" data-size="12"></span>${H(Utils.fmtDateSmart(t.dueDate))}</span>`;
    if (n < 0) return `<span class="badge badge-overdue"><span data-icon="triangle-alert" data-size="12"></span>${Math.abs(n)}d overdue</span>`;
    if (n === 0) return '<span class="badge badge-today">Due today</span>';
    if (n === 1) return '<span class="badge badge-soon"><span data-icon="hourglass" data-size="12"></span>Due tomorrow</span>';
    return `<span class="meta-txt"><span data-icon="calendar" data-size="12"></span>${H(Utils.fmtDateSmart(t.dueDate))}</span>`;
  }

  function planChip(t, today) {
    const day = t.startDate || ((t.sessions || []).filter(s => !s.done && s.date >= today).map(s => s.date).sort()[0] || null);
    if (!day) return `<span class="meta-txt" style="opacity:.75"><span data-icon="clock" data-size="12"></span> no day picked</span>`;
    const rel = day === today ? 'today' : Utils.fmtDateSmart(day);
    return `<span class="badge" style="background:var(--accent-soft);color:var(--accent)">${day === today ? 'Do today' : 'Do ' + H(rel)}</span>`;
  }

  function card(t, today) {
    const el = document.createElement('div');
    el.className = 'kanban-card';
    el.draggable = t.status !== 'completed';
    el.dataset.taskId = t.id;
    const cls = taskClassOf(t);
    if (cls) el.style.boxShadow = 'inset 3px 0 0 ' + cls.color;
    el.innerHTML = `
      <div class="k-title">${t.status === 'completed' ? '<span data-icon="check" data-size="12"></span> ' : ''}${H(t.title)}</div>
      <div class="k-meta">
        ${dueChip(t, today)}
        ${t.status !== 'completed' ? planChip(t, today) : ''}
        ${cls ? `<span class="badge badge-cat"><span class="dot" style="background:${H(cls.color)}"></span>${H(cls.icon)} ${H(cls.name)}</span>` : ''}
        ${t.estimateMin ? `<span class="meta-txt"><span data-icon="clock" data-size="12"></span>~${H(Utils.fmtDuration(t.estimateMin))}</span>` : ''}
      </div>
      <div class="k-actions">
        ${t.status !== 'completed' ? '<button class="icon-btn" data-act="plan" title="Pick a day"><span data-icon="calendar" data-size="14"></span></button>' : ''}
        <button class="icon-btn" data-act="edit" title="Edit assignment"><span data-icon="pencil" data-size="14"></span></button>
      </div>`;
    el.addEventListener('click', e => {
      if (e.target.closest('[data-act="plan"]')) { openScheduler(t.id); return; }
      if (e.target.closest('[data-act]')) return;
      UI.openTaskEditor(t.id);
    });
    el.addEventListener('dragstart', e => {
      e.dataTransfer.setData('text/plain', t.id);
      e.dataTransfer.effectAllowed = 'move';
      el.classList.add('dragging');
    });
    el.addEventListener('dragend', () => el.classList.remove('dragging'));
    return el;
  }

  function render(host) {
    const state = Store.get();
    const today = Utils.todayStr();
    const open = state.tasks.filter(t => t.status !== 'completed');
    const doneAll = state.tasks
      .filter(t => t.status === 'completed')
      .sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || '')));
    const done = doneAll.slice(0, 12);
    const byCol = { sort: [], scheduled: [], doing: [], done };
    open.forEach(t => byCol[columnOf(t, today)].push(t));
    byCol.scheduled.sort((a, b) => String(a.startDate || '9999').localeCompare(String(b.startDate || '9999')));
    byCol.sort.sort((a, b) => String(a.dueDate || '9999').localeCompare(String(b.dueDate || '9999')));

    const unscheduled = byCol.sort.length;
    host.innerHTML = `
      <div class="page-head">
        <div><h2>Assignment board</h2><div class="sub">Drag an assignment to the day you want to do it \u2014 or tap Magic schedule and let the AI spread them out for you.</div></div>
        <div class="row">
          <button class="btn" id="magicBtn" ${open.length ? '' : 'disabled'}><span data-icon="sparkles" data-size="14"></span> Magic schedule</button>
          <button class="btn btn-primary" id="newTaskBtn"><span data-icon="plus" data-size="14"></span> New assignment</button>
        </div>
      </div>
      ${unscheduled && !byCol.scheduled.length ? '<p class="muted small" style="margin:0 0 12px">Tip: put assignments in <strong>Scheduled</strong> to give each one a day \u2014 that\u2019s when it shows up in My day and the agenda.</p>' : ''}
      <div class="kanban">
        ${COLUMNS.map(col => `
          <div class="kanban-col">
            <div class="kanban-col-head"><span>${col.icon} ${col.label}</span><span class="count">${byCol[col.id].length}</span></div>
            ${col.hint ? `<div class="muted small" style="margin:-6px 3px 8px">${col.hint}</div>` : ''}
            <div class="kanban-col-body" data-col="${col.id}"></div>
          </div>`).join('')}
      </div>`;

    COLUMNS.forEach(col => {
      const body = host.querySelector(`[data-col="${col.id}"]`);
      if (!byCol[col.id].length) {
        body.innerHTML = `<div class="empty" style="padding:18px 8px"><span class="empty-icon" data-icon="${col.icon}" data-size="22"></span>${col.id === 'sort' ? 'Nothing waiting \u2014 nice!' : col.id === 'scheduled' ? 'Drop an assignment here to plan its day.' : col.id === 'doing' ? 'Start something and drop it here.' : 'Finished work lands here.'}</div>`;
      } else {
        byCol[col.id].forEach(t => body.appendChild(card(t, today)));
      }
      if (col.id !== 'done') {
        body.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; body.classList.add('drag-over'); });
        body.addEventListener('dragleave', () => body.classList.remove('drag-over'));
        body.addEventListener('drop', e => {
          e.preventDefault();
          body.classList.remove('drag-over');
          const id = e.dataTransfer.getData('text/plain');
          if (id) dropOn(id, col.id);
        });
      }
    });

    host.querySelector('#newTaskBtn').addEventListener('click', () => UI.openTaskEditor());
    const magicBtn = host.querySelector('#magicBtn');
    if (magicBtn && !magicBtn.disabled) magicBtn.addEventListener('click', magicSchedule);
  }

  function dropOn(taskId, col) {
    const t = Store.getTask(taskId);
    if (!t) return;
    if (col === 'doing') {
      Store.setTaskStatus(taskId, 'in-progress');
      UI.toast('info', 'In progress', `\u201c${t.title}\u201d moved to In progress.`);
    } else if (col === 'scheduled') {
      openScheduler(taskId);
    } else if (col === 'sort') {
      Store.saveTask(Object.assign({}, t, { startDate: null }));
      UI.toast('info', 'Moved to To sort', `\u201c${t.title}\u201d has no planned day now.`);
    }
  }

  function openScheduler(taskId) {
    const t = Store.getTask(taskId);
    if (!t) return;
    const today = Utils.todayStr();
    const current = t.startDate || (t.sessions || []).filter(s => !s.done && s.date >= today).map(s => s.date).sort()[0] || '';
    UI.openModal({
      title: 'When do you want to do it?',
      body: `
        <p class="muted small" style="margin:0 0 10px">\u201c${H(t.title)}\u201d${t.dueDate ? ` is due ${H(Utils.fmtDateSmart(t.dueDate))}` : ' has no due date yet'}. Pick the day you\u2019ll actually work on it${t.dueDate ? ' \u2014 before the deadline is usually best' : ''}.</p>
        <div class="field"><label>Day to work on it</label><input class="input" type="date" id="planDate" value="${H(current || (t.dueDate && t.dueDate > today ? Utils.addDays(t.dueDate, -1) : today))}"></div>
        <div class="field"><label>Start time <span class="muted small">(optional)</span></label><input class="input" type="time" id="planTime" value="${H(t.startTime || '')}"></div>
        <div class="form-error" id="planError"></div>`,
      buttons: [
        { label: 'Cancel', class: 'btn-ghost', onClick: () => UI.closeModal() },
        {
          label: 'Save day', class: 'btn-primary',
          onClick: () => {
            const date = document.getElementById('planDate').value;
            if (!date) { document.getElementById('planError').textContent = 'Please pick a day.'; return false; }
            Store.saveTask(Object.assign({}, t, { startDate: date, startTime: document.getElementById('planTime').value || null }));
            UI.toast('success', 'Day saved', `\u201c${t.title}\u201d \u2192 ${Utils.fmtDateSmart(date)}.`);
            UI.closeModal();
          }
        }
      ]
    });
  }

  /* ================= Magic schedule (AI from the chat API, offline fallback) ================= */

  const PLAN_BUDGET = 1700;

  function buildPlanPrompt(tasks, today) {
    const preamble = 'You are the scheduling helper in Momentum, a school planner. Decide the best day for the student to actually DO each assignment (a work day, not the due date). Keep the most urgent work earliest, spread tasks so no single day is overloaded, and never pick a day after the assignment\u2019s due date. Reply with ONLY a JSON array, no other text, in the form [{"title":"exact task title","date":"YYYY-MM-DD"}]. Today is ' + today + '.\n\nAssignments:\n';
    const lines = [];
    let size = preamble.length;
    for (const t of tasks) {
      const line = '- ' + t.title.slice(0, 60) + ' (due ' + (t.dueDate || 'none') + ', ' + (t.estimateMin || 30) + 'min)\n';
      if (size + line.length > PLAN_BUDGET || lines.length >= 22) break;
      lines.push(line);
      size += line.length;
    }
    return preamble + lines.join('');
  }

  function parseMagicPlan(reply, tasks, today) {
    const text = String(reply || '');
    const m = /\[[\s\S]*\]/.exec(text);
    if (!m) return [];
    let items;
    try { items = JSON.parse(m[0]); } catch (e) { return []; }
    if (!Array.isArray(items)) return [];
    const norm = s => String(s || '').trim().toLowerCase();
    const plans = [];
    const used = new Set();
    items.forEach(item => {
      if (!item || typeof item !== 'object') return;
      const date = String(item.date || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today) return;
      const wanted = norm(item.title);
      if (!wanted) return;
      let task = tasks.find(t => norm(t.title) === wanted && !used.has(t.id));
      if (!task) task = tasks.find(t => (norm(t.title).includes(wanted) || wanted.includes(norm(t.title))) && norm(t.title).length > 3 && !used.has(t.id));
      if (!task) return;
      used.add(task.id);
      plans.push({ taskId: task.id, title: task.title, date });
    });
    return plans;
  }

  function fallbackPlan(tasks, today) {
    return tasks.map((t, i) => {
      const due = t.dueDate && t.dueDate >= today ? t.dueDate : Utils.addDays(today, 2);
      const latest = due > today ? Utils.addDays(due, -1) : due;
      const days = [];
      for (let d = latest; d >= today && days.length < 7; d = Utils.addDays(d, -1)) days.push(d);
      return { taskId: t.id, title: t.title, date: days.length ? days[i % days.length] : today };
    });
  }

  function magicSchedule() {
    const state = Store.get();
    const today = Utils.todayStr();
    const open = state.tasks
      .filter(t => t.status !== 'completed')
      .sort((a, b) => {
        const ad = a.dueDate || '9999-12-31', bd = b.dueDate || '9999-12-31';
        return ad.localeCompare(bd) || (a.priority === 'urgent' ? -1 : 1) - (b.priority === 'urgent' ? -1 : 1);
      });
    if (!open.length) {
      UI.toast('info', 'Nothing to schedule', 'Add an assignment first, then try Magic schedule.');
      return;
    }

    const spinner = document.createElement('div');
    spinner.innerHTML = '<p class="muted small" style="margin:0 0 8px"><span data-icon="hourglass" data-size="13"></span> Asking the AI when to do each assignment\u2026</p>';
    UI.openModal({
      title: 'Magic schedule',
      body: spinner,
      buttons: [{ label: 'Cancel', class: 'btn-ghost', onClick: () => UI.closeModal() }]
    });

    const applyPlans = (plans, source) => {
      if (!plans.length) {
        UI.closeModal();
        UI.toast('error', 'Couldn\u2019t build a schedule', 'Try picking days yourself \u2014 drag each card into Scheduled.');
        return;
      }
      const body = document.createElement('div');
      body.innerHTML = `
        <p class="muted small" style="margin:0 0 10px">${source === 'ai' ? 'Here\u2019s the AI\u2019s plan \u2014 the day each assignment gets done:' : 'The AI isn\u2019t reachable right now, so here\u2019s an offline plan instead:'}</p>
        ${plans.map(p => `
          <div class="task-item" style="padding:7px 10px">
            <div class="task-main">
              <div class="task-title" style="font-size:13.5px">${H(p.title)}</div>
              <div class="task-meta"><span class="badge" style="background:var(--accent-soft);color:var(--accent)">${p.date === today ? 'Today' : H(Utils.fmtDateSmart(p.date))}</span></div>
            </div>
          </div>`).join('')}`;
      UI.openModal({
        title: 'Magic schedule',
        large: true,
        body,
        buttons: [
          { label: 'Cancel', class: 'btn-ghost', onClick: () => UI.closeModal() },
          {
            label: `Schedule ${plans.length} assignment${plans.length === 1 ? '' : 's'}`, class: 'btn-primary',
            onClick: () => {
              let n = 0;
              plans.forEach(p => {
                const t = Store.getTask(p.taskId);
                if (!t) return;
                Store.saveTask(Object.assign({}, t, { startDate: p.date }));
                n++;
              });
              UI.closeModal();
              UI.toast('success', 'Scheduled! \u2728', n + ' assignment' + (n === 1 ? '' : 's') + ' now have a day. Check My day or the calendar.');
            }
          }
        ]
      });
    };

    const run = async () => {
      if (global.Assistant && Assistant.raw) {
        try {
          const reply = await Assistant.raw(buildPlanPrompt(open, today));
          const plans = parseMagicPlan(reply, open, today);
          if (plans.length) { applyPlans(plans, 'ai'); return; }
        } catch (e) { /* fall through to offline plan */ }
      }
      applyPlans(fallbackPlan(open, today), 'offline');
    };
    run();
  }

  global.Views = global.Views || {};
  global.Views.board = { title: 'Assignment board', render, columnOf, parseMagicPlan, fallbackPlan, buildPlanPrompt, openScheduler };
})(typeof window !== 'undefined' ? window : globalThis);
