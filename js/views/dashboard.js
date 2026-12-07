/* Momentum — Dashboard: school-portal home — schedule panel left, to-do top, exams, dates, calendar */
(function (global) {
  'use strict';

  let calYear = null;
  let calMonth = null;

  function periodNum(c) {
    const m = /^(\d+)/.exec(c.period || '');
    return m ? Number(m[1]) : 99;
  }

  function render(host) {
    const state = Store.get();
    const now = new Date();
    const today = Utils.todayStr();
    const st = Priority.stats(state);
    const sch = Priority.schoolStats(state);
    const aiDay = global.Assistant ? Assistant.dayInfo() : { summary: 'Pick one small task to start with today.' };
    const name = state.settings.userName ? ', ' + state.settings.userName : '';

    const reco = Priority.recommended(state);
    const todays = Priority.allOn(state, today);
    const overdue = Priority.overdueTasks(state);
    const dueSoon = Priority.upcoming(state, 7).filter(t => t.dueDate !== today);
    const assessments = Priority.upcomingAssessments(state, 14);
    const sessionsToday = Priority.sessionsOn(state, today);
    const reviewDue = (state.settings.studyCards || []).filter(c => c.dueDate <= today && c.lastReviewed !== today).length;
    const eventsWeek = Priority.upcomingEvents(state, 7).filter(e => e.kind !== 'key-date');
    const keyDatesWeek = Priority.upcomingEvents(state, 7).filter(e => e.kind === 'key-date');
    const recentlyDone = state.tasks.filter(t => t.status === 'completed' && t.completedAt)
      .sort((a, b) => b.completedAt.localeCompare(a.completedAt)).slice(0, 5);

    host.innerHTML = `
      <section class="dash-welcome">
        <div class="dash-welcome-copy">
          <div class="eyebrow">A little planning goes a long way</div>
          <h1>${Utils.greeting(now.getHours())}${H(name)} 👋</h1>
          <div class="date-line">${Utils.fmtDate(today, { long: true })} · Pick one small step and start there.</div>
          <div class="dash-quick-links">
            <button class="btn btn-primary" data-go="study">🧠 Study Studio</button>
            <button class="btn" data-go="daily">📅 Plan my day</button>
            <button class="btn btn-ghost" id="dashReview">📋 Weekly check-in</button>
          </div>
        </div>
        <div class="dash-welcome-art" aria-hidden="true">🌱</div>
      </section>

      <section class="card quick-capture" aria-label="Quick add a task">
        <div class="quick-capture-title"><strong>Quick add</strong><span>School, home, clubs—anything you want to remember.</span></div>
        <label class="sr-only" for="dashQuickTitle">What do you need to do?</label>
        <input class="input" id="dashQuickTitle" placeholder="What do you need to do?" maxlength="300">
        <label class="sr-only" for="dashQuickDate">Due date</label>
        <input class="input" id="dashQuickDate" type="date" value="${today}" aria-label="Due date" title="Optional due date — clear it if this task has no deadline">
        <button class="btn btn-primary" id="dashQuickBtn">＋ Add task</button>
        <button class="btn btn-ghost quick-help" id="dashDescribe" title="Describe it and get help turning it into steps">✨ Help me plan</button>
      </section>

      <div class="grid grid-4 dashboard-stats">
        <div class="stat"><span class="stat-label">Today</span><span class="stat-value tone-amber">${todays.length}</span><span class="stat-sub">${todays.filter(t => t.status === 'completed').length} of ${todays.length} done</span></div>
        <div class="stat"><span class="stat-label">Coming up</span><span class="stat-value tone-accent">${sch.dueSoon}</span><span class="stat-sub">tasks due this week</span></div>
        <div class="stat"><span class="stat-label">Cards to review</span><span class="stat-value tone-accent">${reviewDue}</span><span class="stat-sub">${reviewDue ? 'ready in Study Studio' : 'you’re all caught up'}</span></div>
        <div class="stat"><span class="stat-label">Needs a new date</span><span class="stat-value ${st.overdue ? 'tone-red' : 'tone-green'}">${st.overdue}</span><span class="stat-sub">${st.overdue ? 'you can reschedule these' : 'nothing overdue'}</span></div>
      </div>

      <section class="card dashboard-day-summary" aria-labelledby="daySummaryTitle">
        <div class="dashboard-summary-icon" aria-hidden="true">✨</div>
        <div class="dashboard-summary-copy">
          <div class="eyebrow" id="daySummaryTitle">Your day at a glance</div>
          <p>${H(aiDay.summary)}</p>
        </div>
        <button class="btn btn-primary" id="dashAskAI" type="button">Ask AI to help me plan</button>
      </section>

      <div class="reco-card">
        <div class="reco-label">✨ Your next step</div>
        ${reco ? `
          <div class="spread row-wrap">
            <div class="grow">
              <button class="reco-title reco-open" type="button" id="recoTitle">${H(reco.task.title)}</button>
              <div class="reco-why">${H(reco.why)}</div>
            </div>
            <div class="row">
              ${UI.prioBadge(reco.task)}
              <button class="btn btn-sm btn-primary" id="recoDone">✓ I finished this</button>
            </div>
          </div>` : `
          <div class="reco-title">You’re all caught up 🎉</div>
          <div class="reco-why">Add a task, review a few cards, or enjoy a little free time.</div>`}
      </div>

      <div class="dash-grid">
        <div class="dash-main stack">
          <div class="card">
            <div class="card-title"><span>✅ Today’s to-do list</span><button class="link-btn" data-go="daily">Open my day →</button></div>
            <div class="today-col" id="dashToday"></div>
          </div>
          ${overdue.length ? `
          <div class="card" style="border-color:var(--red)">
            <div class="card-title"><span style="color:var(--red)">🕒 Past due (${overdue.length})</span>
              <button class="link-btn" id="dashResched" title="Find lighter days for overdue work">Help me pick new dates</button></div>
            <div class="today-col" id="dashOverdue"></div>
          </div>` : ''}
          <div class="card">
            <div class="card-title"><span>🧠 Study sessions today</span><span class="small muted">${sch.sessionsTodayDone} of ${sessionsToday.length} done</span></div>
            <div id="dashSessions"></div>
          </div>
          <div class="card">
            <div class="card-title"><span>📝 Tests & quizzes coming up</span><button class="link-btn" data-go="exams">See test prep →</button></div>
            <div class="today-col" id="dashTests"></div>
          </div>
        </div>
        <div class="dash-side stack">
          <div class="card">
            <div class="card-title"><span>🏫 My school day</span><button class="link-btn" data-go="classes">My classes →</button></div>
            <div id="dashPeriods"></div>
            <button class="link-btn" id="dashEditCls" style="margin-top:8px">✏️ Edit my schedule</button>
          </div>
          <div class="card">
            <div class="card-title"><span>📌 Important dates</span><button class="link-btn" data-go="agenda">See agenda →</button></div>
            <div class="today-col" id="dashUpcoming"></div>
          </div>
          <div class="card">
            <div class="card-title"><span>⭐ Clubs & events</span><button class="link-btn" data-go="activities">All events →</button></div>
            <div class="today-col" id="dashEvents"></div>
          </div>
        </div>
      </div>

      <div class="grid grid-2" style="margin-bottom:16px">
        <div class="card">
          <div class="card-title"><span>🗓 Calendar</span>
            <span class="row" style="gap:6px">
              <button class="icon-btn" id="calPrev" aria-label="Previous month">←</button>
              <button class="icon-btn" id="calToday" aria-label="This month">•</button>
              <button class="icon-btn" id="calNext" aria-label="Next month">→</button>
            </span></div>
          <div class="mini-cal-label" id="miniCalLabel"></div>
          <div class="mini-cal" id="miniCal"></div>
        </div>
        <div class="card">
          <div class="card-title"><span>🧭 The next few days</span><button class="link-btn" data-go="dates">Full calendar →</button></div>
          <div class="grid grid-2" id="dashNextDays"></div>
        </div>
      </div>

      ${recentlyDone.length ? `
      <details class="card completed-history">
        <summary class="card-title"><span>🌟 Things you finished recently</span><span class="small muted">${recentlyDone.length} items</span></summary>
        <div class="today-col" id="dashDone"></div>
      </details>` : ''}
    `;

    /* quick add with clearable date */
    const qi = host.querySelector('#dashQuickTitle');
    const qd = host.querySelector('#dashQuickDate');
    const doQuick = () => {
      const v = qi.value.trim();
      if (!v) { qi.focus(); return; }
      const saved = Store.saveTask({ title: v, dueDate: qd.value || null, reminders: [state.settings.reminderDefault] });
      UI.toast('success', 'Task added', saved.title + (saved.dueDate ? ` · due ${Utils.fmtDateSmart(saved.dueDate)}` : ' · unscheduled'));
      const nextTitle = host.querySelector('#dashQuickTitle');
      if (nextTitle) { nextTitle.value = ''; nextTitle.focus(); }
      const nextDate = host.querySelector('#dashQuickDate');
      if (nextDate && !nextDate.value) nextDate.value = today;
    };
    host.querySelector('#dashQuickBtn').addEventListener('click', doQuick);
    qi.addEventListener('keydown', e => { if (e.key === 'Enter') doQuick(); });
    host.querySelector('#dashReview').addEventListener('click', openWeeklyReview);
    host.querySelector('#dashDescribe').addEventListener('click', () => UI.openDescribeTask());

    if (reco) {
      host.querySelector('#recoTitle').addEventListener('click', () => UI.openTaskViewer(reco.task.id));
      host.querySelector('#recoDone').addEventListener('click', () => {
        Store.toggleTask(reco.task.id);
        UI.toast('success', 'Nice work! ✅', `“${reco.task.title}” completed.`);
      });
    }

    fillList(host.querySelector('#dashToday'), todays.length ? todays : null,
      'Nothing scheduled for today.<br>Use quick add above to plan your day.', '🌤️');
    fillList(host.querySelector('#dashOverdue'), overdue.slice(0, 5), null, '⚠️');
    const upEl = host.querySelector('#dashUpcoming');
    fillList(upEl, dueSoon.length ? dueSoon.slice(0, 8) : (keyDatesWeek.length ? [] : null),
      'No deadlines in the next 7 days.', '📌');
    keyDatesWeek.slice(0, 4).forEach(e => {
      const row = document.createElement('div');
      row.className = 'task-item';
      row.style.borderLeft = `3px solid ${e.color}`;
      row.innerHTML = `
        <div style="font-size:18px">${H(e.icon)}</div>
        <div class="task-main">
          <div class="task-title">${H(e.title)}</div>
          <div class="task-meta">
            <span class="badge" style="background:var(--accent-soft,#eef2ff);color:var(--accent)">📌 Important date</span>
            <span class="meta-txt">📅 ${H(Utils.fmtDateSmart(e.date))}${e.time ? ' · ' + H(Utils.fmtTime(e.time)) : ''}</span>
            ${H(Priority.recurrenceLabel(e))}
          </div>
        </div>`;
      row.querySelector('.task-main').addEventListener('click', () => App.go('dates'));
      upEl.appendChild(row);
    });
    fillList(host.querySelector('#dashTests'), assessments.length ? assessments.slice(0, 5) : null,
      'No tests or quizzes in the next 14 days. 🎉', '📝');
    fillList(host.querySelector('#dashDone'), recentlyDone, null, '✅');

    const reschedBtn = host.querySelector('#dashResched');
    if (reschedBtn) reschedBtn.addEventListener('click', () => {
      UI.openSuggestionModal({
        title: '⚖ Smart reschedule',
        intro: 'Overdue assignments and missed study sessions get a realistic new day — the lightest of today and the next few days, skipping school breaks. Nothing changes until you apply.',
        suggestions: Planner.suggestReschedule(Store.get()),
        noneTitle: 'Nothing overdue',
        noneMsg: 'No overdue work to reschedule.',
        appliedTitle: 'Overdue work rescheduled'
      });
    });

    buildPeriods(host, state, now);
    buildMiniCalendar(host, state);

    /* sessions today */
    const sesHost = host.querySelector('#dashSessions');
    if (!sessionsToday.length) {
      sesHost.innerHTML = `<div class="empty"><span class="empty-icon">🧠</span>No study sessions planned for today.<br>Open an assignment and “Plan a session”.</div>`;
    } else {
      sessionsToday.forEach(({ session: s, task: t }) => {
        const cls = UI.classOf(t);
        const row = document.createElement('div');
        row.className = 'task-item' + (s.done ? ' done' : '');
        row.innerHTML = `
          <button class="task-check ${s.done ? 'checked' : ''}" aria-label="Toggle session">✓</button>
          <div class="task-main">
            <div class="task-title" style="${s.done ? 'text-decoration:line-through;color:var(--text-3)' : ''}">${H(t.title)}</div>
            <div class="task-meta">
              ${s.time ? `<span class="meta-txt">🕐 ${H(Utils.fmtTime(s.time))}</span>` : ''}
              <span class="meta-txt">⏱ ${H(Utils.fmtDuration(s.durationMin))}</span>
              ${s.objective ? `<span class="meta-txt">🎯 ${H(s.objective)}</span>` : ''}
              ${cls ? `<span class="badge badge-cat"><span class="dot" style="background:${H(cls.color)}"></span>${H(cls.icon)} ${H(cls.name)}</span>` : ''}
              ${t.dueDate ? `<span class="meta-txt">due ${H(Utils.fmtDateSmart(t.dueDate))}</span>` : ''}
            </div>
          </div>`;
        row.querySelector('.task-check').addEventListener('click', () => Store.toggleSession(t.id, s.id));
        row.querySelector('.task-main').addEventListener('click', () => UI.openTaskViewer(t.id));
        sesHost.appendChild(row);
      });
    }

    /* events this week */
    const evHost = host.querySelector('#dashEvents');
    if (!eventsWeek.length) {
      evHost.innerHTML = `<div class="empty"><span class="empty-icon">⭐</span>No activities or appointments this week.</div>`;
    } else {
      eventsWeek.slice(0, 6).forEach(e => {
        const row = document.createElement('div');
        row.className = 'task-item';
        row.style.borderLeft = `3px solid ${e.color}`;
        row.innerHTML = `
          <div class="task-main">
            <div class="task-title">${H(e.icon)} ${H(e.title)}</div>
            <div class="task-meta">
              <span class="meta-txt">📅 ${H(Utils.fmtDateSmart(e.date))}${e.time ? ' · ' + H(Utils.fmtTime(e.time)) : ''}</span>
              ${H(Priority.recurrenceLabel(e))}
              ${e.location ? `<span class="meta-txt">📍 ${H(e.location)}</span>` : ''}
            </div>
          </div>`;
        row.querySelector('.task-main').addEventListener('click', () => App.go('activities'));
        evHost.appendChild(row);
      });
    }

    /* next 4 days with workload warnings */
    const nextHost = host.querySelector('#dashNextDays');
    const limit = state.settings.dailyLoadLimit || 180;
    for (let i = 1; i <= 4; i++) {
      const d = Utils.addDays(today, i);
      const items = Priority.allOn(state, d);
      const evts = Priority.eventsOn(state, d);
      const load = Priority.workloadOn(state, d);
      const col = document.createElement('div');
      col.className = 'week-col';
      col.innerHTML = `
        <div class="week-col-head">
          <span class="dow">${Utils.DOW_SHORT[Utils.parseDate(d).getDay()]}${i === 1 ? ' · tomorrow' : ''}</span>
          <span class="dnum">${Utils.fmtDate(d).replace(', ' + Utils.parseDate(d).getFullYear(), '')}</span>
          ${load.total >= limit ? `<span class="badge badge-overdue" title="Heavy day: ${Utils.fmtDuration(load.total)} planned">⚖ ${Utils.fmtDuration(load.total)} — heavy</span>` : load.total ? `<span class="badge badge-cat">⚖ ${Utils.fmtDuration(load.total)}</span>` : ''}
        </div>
        <div class="week-col-body"></div>`;
      const bodyEl = col.querySelector('.week-col-body');
      if (!items.length && !evts.length) bodyEl.innerHTML = `<div class="muted small" style="text-align:center;padding:8px 0">—</div>`;
      evts.slice(0, 2).forEach(e => {
        const mini = document.createElement('div');
        mini.className = 'mini-task';
        mini.style.borderLeftColor = e.color;
        mini.innerHTML = `<div class="mt-title">${H(e.icon)} ${H(e.title)}</div><div class="mt-meta">${e.time ? H(Utils.fmtTime(e.time)) : 'event'}</div>`;
        mini.addEventListener('click', () => App.go('activities'));
        bodyEl.appendChild(mini);
      });
      items.slice(0, 3).forEach(t => {
        const mini = document.createElement('div');
        mini.className = 'mini-task' + (t.status === 'completed' ? ' done' : '');
        const cat = UI.catOf(t) || UI.classOf(t);
        mini.style.borderLeftColor = cat ? cat.color : 'var(--accent)';
        mini.innerHTML = `<div class="mt-title">${t.time ? H(Utils.fmtTime(t.time)) + ' · ' : ''}${H(t.title)}</div>`;
        mini.addEventListener('click', () => UI.openTaskViewer(t.id));
        bodyEl.appendChild(mini);
      });
      const extra = evts.length + items.length - 5;
      if (extra > 0) {
        const more = document.createElement('div');
        more.className = 'muted small';
        more.style.padding = '2px 4px';
        more.textContent = `+${extra} more`;
        bodyEl.appendChild(more);
      }
      nextHost.appendChild(col);
    }

    host.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => App.go(b.dataset.go)));
    host.querySelector('#dashAskAI').addEventListener('click', () => { if (global.Assistant) Assistant.open('Help me plan today'); });
  }

  /* 'Up next' banner: live countdown to the current or next period */
  const DOW_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function upNextBanner(classes, now) {
    const dow = now.getDay();
    const mins = now.getHours() * 60 + now.getMinutes();
    for (const c of classes) {
      const slot = (c.slots || []).find(s => s.day === dow);
      if (slot && Utils.minutesOf(slot.start) <= mins && mins < Utils.minutesOf(slot.end)) {
        const left = Utils.minutesOf(slot.end) - mins;
        return bannerEl('🔔', 'In class: ' + periodLabel(c), 'ends in ' + left + ' min');
      }
    }
    const later = [];
    classes.forEach(c => (c.slots || []).forEach(s => {
      if (s.day === dow && Utils.minutesOf(s.start) > mins) later.push({ c, s });
    }));
    later.sort((a, b) => Utils.minutesOf(a.s.start) - Utils.minutesOf(b.s.start));
    if (later.length) {
      const f = later[0];
      return bannerEl('⏭️', 'Up next: ' + periodLabel(f.c),
        'starts in ' + (Utils.minutesOf(f.s.start) - mins) + ' min at ' + Utils.fmtTime(f.s.start));
    }
    for (let i = 1; i <= 7; i++) {
      const d = (dow + i) % 7;
      const daySlots = [];
      classes.forEach(c => (c.slots || []).forEach(s => { if (s.day === d) daySlots.push({ c, s }); }));
      if (daySlots.length) {
        daySlots.sort((a, b) => Utils.minutesOf(a.s.start) - Utils.minutesOf(b.s.start));
        const f = daySlots[0];
        return bannerEl('⏭️', 'Next: ' + DOW_LONG[d] + ' \u00b7 ' + periodLabel(f.c),
          Utils.fmtTime(f.s.start) + ' \u00b7 in ' + i + ' day' + (i > 1 ? 's' : ''));
      }
    }
    return null;
  }
  function periodLabel(c) {
    return (c.period ? c.period + ' ' : '') + c.name;
  }
  function bannerEl(icon, strong, sub) {
    const div = document.createElement('div');
    div.className = 'upnext';
    div.innerHTML = '<span class="un-icon">' + H(icon) + '</span>'
      + '<span class="un-main"><span class="un-strong">' + H(strong) + '</span>'
      + '<span class="un-sub">' + H(sub) + '</span></span>';
    return div;
  }

  /* Left panel: periods with classes; the current period is highlighted live */
  function buildPeriods(host, state, now) {
    const el = host.querySelector('#dashPeriods');
    const classes = [...state.classes].sort((a, b) => periodNum(a) - periodNum(b));
    const banner = upNextBanner(classes, now);
    if (banner) el.appendChild(banner);
    if (!classes.length) {
      el.innerHTML = `<div class="empty"><span class="empty-icon">🏫</span>No classes yet.<br>Add your periods in My classes.</div>`;
    } else {
      const dow = now.getDay();
      const mins = now.getHours() * 60 + now.getMinutes();
      classes.forEach(c => {
        const slot = (c.slots || []).find(s => s.day === dow);
        const isNow = slot && Utils.minutesOf(slot.start) <= mins && mins < Utils.minutesOf(slot.end);
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'period-row' + (isNow ? ' now' : '');
        row.innerHTML = `
          <span class="p-badge">${c.period ? (/\d/.test(c.period) ? 'P' + H(c.period) : H(c.period)) : '·'}</span>
          <span class="p-icon">${H(c.icon)}</span>
          <span class="p-main">
            <span class="p-name">${H(c.name)}${isNow ? ' <span class="badge badge-today">now</span>' : ''}</span>
            <span class="p-teacher">${H(c.teacher || '')}${c.room ? ' · ' + H(c.room) : ''}</span>
          </span>
          ${slot ? `<span class="p-time">${H(Utils.fmtTime(slot.start))}–${H(Utils.fmtTime(slot.end))}</span>` : ''}`;
        row.addEventListener('click', () => { Views.classes.selectClass(c.id); App.go('classes'); });
        el.appendChild(row);
      });
    }
    host.querySelector('#dashEditCls').addEventListener('click', () => App.go('classes'));
  }

  /* Mini month calendar: dots on days with tasks/events, click a day to open it */
  function buildMiniCalendar(host, state) {
    const now = new Date();
    if (calYear === null) { calYear = now.getFullYear(); calMonth = now.getMonth(); }
    const today = Utils.todayStr();
    const counts = {};
    state.tasks.forEach(t => { if (t.status !== 'completed' && t.dueDate) counts[t.dueDate] = (counts[t.dueDate] || 0) + 1; });
    state.events.forEach(e => { if (e.date) counts[e.date] = (counts[e.date] || 0) + 1; });

    const label = host.querySelector('#miniCalLabel');
    const grid = host.querySelector('#miniCal');
    label.textContent = `${Utils.MONTHS[calMonth]} ${calYear}`;

    const first = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-01`;
    const gridStart = Utils.startOfWeek(first, state.settings.weekStartsOn);
    grid.innerHTML = Utils.DOW_SHORT.map(d => `<div class="mini-cal-head">${d}</div>`).join('');
    for (let i = 0; i < 42; i++) {
      const d = Utils.addDays(gridStart, i);
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'mini-cell'
        + (d.slice(0, 7) === first.slice(0, 7) ? '' : ' other')
        + (d === today ? ' today' : '');
      cell.innerHTML = `${Number(d.slice(8, 10))}${counts[d] ? '<span class="dot"></span>' : ''}`;
      cell.title = counts[d] ? `${counts[d]} item${counts[d] > 1 ? 's' : ''}` : 'Open day';
      cell.addEventListener('click', () => { Views.daily.setDate(d); App.go('daily'); });
      grid.appendChild(cell);
    }

    const monthShift = n => {
      calMonth += n;
      if (calMonth < 0) { calMonth = 11; calYear--; }
      if (calMonth > 11) { calMonth = 0; calYear++; }
      buildMiniCalendar(host, state);
    };
    host.querySelector('#calPrev').addEventListener('click', () => monthShift(-1));
    host.querySelector('#calNext').addEventListener('click', () => monthShift(1));
    host.querySelector('#calToday').addEventListener('click', () => {
      calYear = now.getFullYear(); calMonth = now.getMonth();
      buildMiniCalendar(host, state);
    });
  }

  function openWeeklyReview() {
    const state = Store.get();
    const today = Utils.todayStr();
    const limit = state.settings.dailyLoadLimit || 180;
    const open = state.tasks.filter(t => t.status !== 'completed');
    const overdue = open.filter(t => Priority.isOverdue(t, today)).sort(Priority.byDue);
    const week = Priority.upcoming(state, 7, today).filter(t => t.dueDate !== today);
    const tests = Priority.upcomingAssessments(state, 14, today);
    const evts = Priority.upcomingEvents(state, 7, today);
    const doneWeek = state.tasks.filter(t => t.status === 'completed' && t.completedAt && t.completedAt.slice(0, 10) >= Utils.startOfWeek(today, state.settings.weekStartsOn));

    const esc = H;
    const taskLine = t => {
      const cls = UI.classOf(t);
      return `<div class="task-item" data-open="${esc(t.id)}">
        <div class="task-main">
          <div class="task-title">${esc(t.title)}</div>
          <div class="task-meta">
            ${cls ? `<span class="badge badge-cat"><span class="dot" style="background:${esc(cls.color)}"></span>${esc(cls.icon)} ${esc(cls.name)}</span>` : ''}
            ${t.dueDate ? `<span class="meta-txt">due ${esc(Utils.fmtDateSmart(t.dueDate))}</span>` : '<span class="meta-txt">no deadline</span>'}
            ${UI.prioBadge(t)}
          </div>
        </div>
      </div>`;
    };

    const loadRows = [];
    for (let i = 0; i < 7; i++) {
      const d = Utils.addDays(today, i);
      const load = Priority.workloadOn(state, d);
      const evMin = Priority.eventsOn(state, d).reduce((sum, e) => {
        const dur = e.endTime ? Utils.minutesOf(e.endTime) - Utils.minutesOf(e.time || e.endTime) : 60;
        return sum + Math.max(0, dur);
      }, 0);
      const total = load.total + evMin;
      const pct = Math.min(100, Math.round((total / limit) * 100));
      const heavy = total > limit;
      loadRows.push(`<div class="review-load-row">
        <span class="review-load-day">${Utils.DOW_SHORT[Utils.parseDate(d).getDay()]} ${esc(Utils.fmtDateSmart(d))}${i === 0 ? ' (today)' : ''}</span>
        <span class="bar"><span class="bar-fill ${heavy ? 'bar-red' : 'bar-green'}" style="width:${pct}%"></span></span>
        <span class="review-load-val ${heavy ? 'tone-red' : ''}">${total ? esc(Utils.fmtDuration(total)) : '\u2014'}${heavy ? ' \u26a0 heavy' : ''}</span>
      </div>`);
    }

    const sect = (title, inner, empty) => `<div class="review-sect"><div class="review-sect-title">${title}</div>${inner || `<div class="muted small">${empty}</div>`}</div>`;

    const html = `
      <div id="wInsights" class="review-sect" style="margin-bottom:10px"><div class="review-sect-title">🧪 This week in data</div><div class="muted small">⏳ Crunching your real numbers…</div></div>
      <div class="review-grid">
        ${sect(`\u26a0 Overdue (${overdue.length})`, overdue.slice(0, 6).map(taskLine).join(''), 'Nothing overdue \u2014 great position for the week.' + (overdue.length > 6 ? `<div class="muted small">\u2026and ${overdue.length - 6} more in Assignments.</div>` : ''))}
        ${sect(`📅 Due in the next 7 days (${week.length})`, week.slice(0, 8).map(taskLine).join(''), 'No deadlines in the next week.')}
        ${sect(`📝 Upcoming tests & quizzes \u00b7 14 days (${tests.length})`, tests.slice(0, 6).map(taskLine).join(''), 'No tests scheduled.')}
        ${sect('\u2b50 Activities & appointments \u00b7 7 days', evts.slice(0, 8).map(e => `<div class="task-item"><div class="task-main"><div class="task-title">${esc(e.icon)} ${esc(e.title)}</div><div class="task-meta"><span class="meta-txt">📅 ${esc(Utils.fmtDateSmart(e.date))}${e.time ? ' \u00b7 ' + esc(Utils.fmtTime(e.time)) : ''}</span>${esc(Priority.recurrenceLabel(e))}</div></div></div>`).join(''), 'Nothing scheduled this week.')}
        ${sect('\u2696 Daily workload \u2014 next 7 days (limit ' + esc(Utils.fmtDuration(limit)) + ')', loadRows.join(''), '')}
        ${sect('\u2705 Completed this week', `<div class="muted small">${doneWeek.length} task${doneWeek.length === 1 ? '' : 's'} completed since ${esc(Utils.fmtDateSmart(Utils.startOfWeek(today, state.settings.weekStartsOn)))}.</div>`, '<div class="muted small">Nothing completed yet this week.</div>')}
      </div>
      ${overdue.length ? '<div class="review-note">💡 Tip: use <b>\u2696 Smart reschedule</b> on the dashboard to move overdue work to realistic days.</div>' : ''}
    `;

    UI.openModal({ title: '📋 Weekly academic review', body: html, large: true, buttons: [{ label: 'Close' }] });
    Array.from(document.querySelectorAll('.modal-backdrop .task-item[data-open]')).forEach(el => {
      el.addEventListener('click', () => { UI.closeModal(); UI.openTaskViewer(el.dataset.open); });
    });
    AI.weeklyInsights(state).then(ins => {
      const el = document.getElementById('wInsights');
      if (!el) return;
      el.innerHTML = `
        <div class="review-sect-title">🧪 This week in data <span class="badge">✨ built-in AI</span></div>
        <div class="row-wrap" style="margin-bottom:6px">
          <span class="badge badge-done">✅ ${ins.completed} completed</span>
          <span class="badge ${ins.overdue ? 'badge-overdue' : ''}">⏰ ${ins.overdue} overdue</span>
          <span class="badge">📅 ${ins.dueSoon} due in 7 days</span>
          ${ins.onTimeRate !== null ? '<span class="badge">⏱ ' + ins.onTimeRate + '% on time</span>' : ''}
        </div>
        <div class="small" style="margin-bottom:3px"><strong>Went well:</strong> ${H(ins.wentWell.join(' '))}</div>
        <div class="small" style="margin-bottom:3px"><strong>To improve:</strong> ${H(ins.improve.join(' '))}</div>
        <div class="small"><strong>Suggestion:</strong> ${H(ins.suggestion)}</div>`;
    });
  }

  function fillList(el, items, emptyHtml, emptyIcon) {
    if (!el) return;
    if (!items) { el.innerHTML = `<div class="empty"><span class="empty-icon">${emptyIcon || '🌤️'}</span>${emptyHtml || 'Nothing here.'}</div>`; return; }
    items.forEach(t => el.appendChild(UI.taskItem(t)));
  }

  global.Views = global.Views || {};
  global.Views.dashboard = { title: 'Dashboard', render };
})(typeof window !== 'undefined' ? window : globalThis);
