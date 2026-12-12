/* Momentum — Dashboard: school-portal home — schedule panel left, to-do top, exams, dates, calendar */
(function (global) {
  'use strict';

  let calYear = null;
  let calMonth = null;

  function periodNum(c) {
    const m = /^(\d+)/.exec(c.period || '');
    return m ? Number(m[1]) : 99;
  }

  function computeStreak() {
    const state = Store.get();
    const days = new Set();
    function dstr(d) {
      const p = (n) => String(n).padStart(2, '0');
      return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    }
    (state.tasks || []).forEach((t) => {
      if (t.status === 'completed' && t.completedAt) {
        const d = new Date(t.completedAt);
        if (!isNaN(d)) days.add(dstr(d));
      }
      (t.sessions || []).forEach((ses) => { if (ses.done && ses.date) days.add(String(ses.date)); });
    });
    if (!days.size) return 0;
    let streak = 0;
    const cursor = new Date();
    if (!days.has(dstr(cursor))) cursor.setDate(cursor.getDate() - 1);
    while (days.has(dstr(cursor))) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
  }

  function render(host) {
    const state = Store.get();
    const now = new Date();
    const streak = computeStreak();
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
    const q = Utils.quoteOfDay(today);
    const reviewDue = (state.settings.studyCards || []).filter(c => c.dueDate <= today && c.lastReviewed !== today).length;
    const eventsWeek = Priority.upcomingEvents(state, 7).filter(e => e.kind !== 'key-date');
    const keyDatesWeek = Priority.upcomingEvents(state, 7).filter(e => e.kind === 'key-date');

    host.innerHTML = `
      <section class="dash-welcome">
        <div class="dash-welcome-copy">
          <div class="eyebrow">A little planning goes a long way</div>
          <h1>${Utils.greeting(now.getHours())}${H(name)}</h1>
          <div class="date-line">${Utils.fmtDate(today, { long: true })} · <span id="dashQuote">${q.icon} ${H(q.text)}</span></div>
          <div class="dash-quick-links">
            <button class="btn btn-primary" data-go="study"><span data-icon="brain" data-size="15"></span> Study Studio</button>
            <button class="btn" data-go="daily"><span data-icon="calendar" data-size="15"></span> Plan my day</button>
            <button class="btn btn-ghost" id="dashBriefing"><span data-icon="bot" data-size="15"></span> Today's game plan</button>
            
            <button class="btn btn-ghost" id="dashReview"><span data-icon="clipboard-list" data-size="15"></span> Weekly check-in</button>
            <button class="btn btn-ghost" id="dashPlanWeek"><span data-icon="sparkles" data-size="15"></span> Plan my whole week</button>
            <button class="btn btn-ghost" id="dashTimeline"><span data-icon="timer" data-size="15"></span> Planned vs actual</button>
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
        <button class="btn btn-primary" id="dashQuickBtn"><span data-icon="plus" data-size="15"></span> Add task</button>
        <button class="btn btn-ghost quick-help" id="dashDescribe" title="Describe it and get help turning it into steps"><span data-icon="sparkles" data-size="15"></span> Help me plan</button>
      </section>


      <div id="nownextCard" aria-live="polite"></div>

      <div class="grid grid-4 dashboard-stats">
        <div class="stat"><span class="stat-label">Today</span><span class="stat-value tone-amber">${todays.length}</span><span class="stat-sub">${todays.filter(t => t.status === 'completed').length} of ${todays.length} done${todays.length ? ' (' + Math.round(todays.filter(t => t.status === 'completed').length / todays.length * 100) + '%)' : ''}</span></div>
        <div class="stat"><span class="stat-label">Coming up</span><span class="stat-value tone-accent">${sch.dueSoon}</span><span class="stat-sub">tasks due this week</span></div>
        <div class="stat"><span class="stat-label">Cards to review</span><span class="stat-value tone-accent">${reviewDue}</span><span class="stat-sub">${reviewDue ? 'ready in Study Studio' : 'you’re all caught up'}</span></div>
        <div class="stat"><span class="stat-label">Needs a new date</span><span class="stat-value ${st.overdue ? 'tone-red' : 'tone-green'}">${st.overdue}</span><span class="stat-sub">${st.overdue ? 'you can reschedule these' : 'nothing overdue'}</span></div>
      </div>

      <section class="card dashboard-day-summary" aria-labelledby="daySummaryTitle">
        <div class="dashboard-summary-icon" aria-hidden="true"><span data-icon="sparkles" data-size="18"></span></div>
        <div class="dashboard-summary-copy">
          <div class="eyebrow" id="daySummaryTitle">Your day at a glance</div>
          <p>${H(aiDay.summary)}</p>
        </div>
        <button class="btn btn-primary" id="dashAskAI" type="button">Ask Velocity to help me plan</button>
      </section>

      ${streak > 0 ? `<div class="streak-chip" title="Days in a row with finished work"><span data-icon="flame" data-size="14"></span> ${streak}-day streak — keep it going!</div>` : ''}
      <div class="reco-card">
        <div class="reco-label"><span data-icon="sparkles" data-size="13"></span> Your next step</div>
        ${reco ? `
          <div class="spread row-wrap">
            <div class="grow">
              <button class="reco-title reco-open" type="button" id="recoTitle">${H(reco.task.title)}</button>
              <div class="reco-why">${H(reco.why)}</div>
            </div>
            <div class="row">
              ${UI.prioBadge(reco.task)}
              <button class="btn btn-sm btn-primary" id="recoDone"><span data-icon="check" data-size="14"></span> I finished this</button>
            </div>
          </div>` : `
          <div class="reco-title">You’re all caught up</div>
          <div class="reco-why">Add a task, review a few cards, or enjoy a little free time.</div>`}
      </div>

      <div class="dash-grid">
        <div class="dash-main stack">
          <div id="dashCarryover" aria-live="polite"><div id="carryoverSection"></div></div>
          <div class="card">
            <div class="card-title"><span><span data-icon="circle-check" data-size="15"></span>Today’s to-do list</span><button class="link-btn" data-go="daily">Open my day →</button></div>
            <div class="today-col" id="dashToday"></div>
          </div>
          ${overdue.length ? `
          <div class="card" style="border-color:var(--red)">
            <div class="card-title"><span style="color:var(--red)"><span data-icon="clock" data-size="15"></span>Past due (${overdue.length})</span>
              <button class="link-btn" id="dashResched" title="Find lighter days for overdue work">Help me pick new dates</button></div>
            <div class="today-col" id="dashOverdue"></div>
          </div>` : ''}
          <div class="card">
            <div class="card-title"><span><span data-icon="brain" data-size="15"></span>Study sessions today</span><span class="small muted">${sch.sessionsTodayDone} of ${sessionsToday.length} done</span></div>
            <div id="dashSessions"></div>
          </div>
          <div class="card">
            <div class="card-title"><span><span data-icon="pencil" data-size="15"></span>Tests & quizzes coming up</span><button class="link-btn" data-go="exams">See test prep →</button></div>
            <div class="today-col" id="dashTests"></div>
          </div>
        </div>
        <div class="dash-side stack">
          <div class="card" id="dashWeekCard">
            <div class="card-title"><span id="dashWnTitle"><span data-icon="bar-chart-3" data-size="15"></span> Week in numbers</span></div>
            <div id="dashWeekNumbers"></div>
          </div>
          <div class="card" id="dashTimelineCard">
            <div class="card-title"><span id="dashTlTitle"><span data-icon="timer" data-size="15"></span> Today \u2014 plan vs actual</span></div>
            <div id="dashTimelineInline"></div>
          </div>
          <div class="card">
            <div class="card-title"><span><span data-icon="bar-chart-3" data-size="15"></span>Homework load — next 7 days</span></div>
            <div id="dashWorkload"></div>
          </div>
          <div class="card">
            <div class="card-title"><span><span data-icon="school" data-size="15"></span>My school day</span><button class="link-btn" data-go="classes">My classes →</button></div>
            <div id="dashPeriods"></div>
            <button class="link-btn" id="dashEditCls" style="margin-top:8px"><span data-icon="pencil" data-size="15"></span> Edit my schedule</button>
          </div>
          <div class="card">
            <div class="card-title"><span><span data-icon="pin" data-size="15"></span>Dates & events</span><button class="link-btn" data-go="agenda">See agenda →</button></div>
            <div class="today-col" id="dashUpcoming"></div>
            <div class="de-subhead" id="dashEventsHead"><span data-icon="star" data-size="13"></span> Clubs & appointments this week</div>
            <div class="today-col" id="dashEvents"></div>
          </div>
        </div>
      </div>

      <section class="card cal-center" style="margin-bottom:16px">
        <div class="card-title"><span><span data-icon="calendar-days" data-size="15"></span>Calendar</span>
            <span class="row" style="gap:6px">
              <button class="icon-btn" id="calPrev" aria-label="Previous month"><span data-icon="chevron-left" data-size="15"></span></button>
              <button class="icon-btn" id="calToday" aria-label="This month">•</button>
              <button class="icon-btn" id="calNext" aria-label="Next month"><span data-icon="chevron-right" data-size="14"></span></button>
            </span></div>
        <div class="mini-cal-label" id="miniCalLabel"></div>
        <div class="mini-cal" id="miniCal"></div>
      </section>

    `;

    /* quick add with clearable date */
    const qi = host.querySelector('#dashQuickTitle');
    const qd = host.querySelector('#dashQuickDate');
    const doQuick = () => {
      const v = qi.value.trim();
      if (!v) { qi.focus(); return; }
      /* v2.11.0: understand "math test friday !!", "read ch 4 tomorrow", "at 5pm" */
      const parsed = (Utils.parseQuickTask ? Utils.parseQuickTask(v, today) : { title: v, dueDate: null, time: null, priority: 'medium' });
      const dueDate = parsed.dueDate || qd.value || null;
      const saved = Store.saveTask({ title: parsed.title, dueDate, time: parsed.time || null, priority: parsed.priority || 'medium', reminders: [state.settings.reminderDefault] });
      UI.toast('success', 'Task added' + (parsed.priority === 'high' ? ' ⭐' : ''), saved.title + (saved.dueDate ? ` · due ${Utils.fmtDateSmart(saved.dueDate)}` : ' · unscheduled'));
      const nextTitle = host.querySelector('#dashQuickTitle');
      if (nextTitle) { nextTitle.value = ''; nextTitle.focus(); }
      const nextDate = host.querySelector('#dashQuickDate');
      if (nextDate && !nextDate.value) nextDate.value = today;
    };
    host.querySelector('#dashQuickBtn').addEventListener('click', doQuick);
    qi.addEventListener('keydown', e => { if (e.key === 'Enter') doQuick(); });
    host.querySelector('#dashBriefing').addEventListener('click', openBriefing);
    host.querySelector('#dashReview').addEventListener('click', openWeeklyReview);
    host.querySelector('#dashPlanWeek').addEventListener('click', openPlanWeek);
    host.querySelector('#dashDescribe').addEventListener('click', () => UI.openDescribeTask());

    if (reco) {
      host.querySelector('#recoTitle').addEventListener('click', () => UI.openTaskViewer(reco.task.id));
      host.querySelector('#recoDone').addEventListener('click', () => {
        Store.toggleTask(reco.task.id);
        UI.toast('success', 'Nice work! ✅', `“${reco.task.title}” completed.`);
      });
    }

    fillList(host.querySelector('#dashToday'), todays.length ? todays : null,
      'Nothing scheduled for today.<br>Use quick add above to plan your day.', 'cloud-sun');
    fillList(host.querySelector('#dashOverdue'), overdue.slice(0, 5), null, 'triangle-alert');
    const upEl = host.querySelector('#dashUpcoming');
    fillList(upEl, dueSoon.length ? dueSoon.slice(0, 8) : (keyDatesWeek.length ? [] : null),
      'No deadlines in the next 7 days.', 'pin');
    keyDatesWeek.slice(0, 4).forEach(e => {
      const row = document.createElement('div');
      row.className = 'task-item';
      row.style.borderLeft = `3px solid ${e.color}`;
      row.innerHTML = `
        <div style="font-size:18px">${H(e.icon)}</div>
        <div class="task-main">
          <div class="task-title">${H(e.title)}</div>
          <div class="task-meta">
            <span class="badge" style="background:var(--accent-soft,#eef2ff);color:var(--accent)"><span data-icon="pin" data-size="12"></span>Important date</span>
            <span class="meta-txt"><span data-icon="calendar" data-size="12"></span>${H(Utils.fmtDateSmart(e.date))}${e.time ? ' · ' + H(Utils.fmtTime(e.time)) : ''}</span>
            ${H(Priority.recurrenceLabel(e))}
          </div>
        </div>`;
      row.querySelector('.task-main').addEventListener('click', () => App.go('dates'));
      upEl.appendChild(row);
    });
    fillList(host.querySelector('#dashTests'), assessments.length ? assessments.slice(0, 5) : null,
      'No tests or quizzes in the next 14 days. 🎉', 'file-text');

    const reschedBtn = host.querySelector('#dashResched');
    if (reschedBtn) reschedBtn.addEventListener('click', () => {
      UI.openSuggestionModal({
        title: 'Smart reschedule',
        intro: 'Overdue assignments and missed study sessions get a realistic new day — the lightest of today and the next few days, skipping school breaks. Nothing changes until you apply.',
        suggestions: Planner.suggestReschedule(Store.get()),
        noneTitle: 'Nothing overdue',
        noneMsg: 'No overdue work to reschedule.',
        appliedTitle: 'Overdue work rescheduled'
      });
    });

    buildPeriods(host, state, now);
    buildWorkload(host, state);
    buildMiniCalendar(host, state);

    /* sessions today */
    const sesHost = host.querySelector('#dashSessions');
    if (!sessionsToday.length) {
      sesHost.innerHTML = `<div class="empty"><span class="empty-icon" data-icon="brain" data-size="22"></span>No study sessions planned for today.<br>Open an assignment and “Plan a session”.</div>`;
    } else {
      sessionsToday.forEach(({ session: s, task: t }) => {
        const cls = UI.classOf(t);
        const row = document.createElement('div');
        row.className = 'task-item' + (s.done ? ' done' : '');
        row.innerHTML = `
          <button class="task-check ${s.done ? 'checked' : ''}" aria-label="Toggle session"><span data-icon="check" data-size="14"></span></button>
          <div class="task-main">
            <div class="task-title" style="${s.done ? 'text-decoration:line-through;color:var(--text-3)' : ''}">${H(t.title)}</div>
            <div class="task-meta">
              ${s.time ? `<span class="meta-txt"><span data-icon="clock" data-size="12"></span>${H(Utils.fmtTime(s.time))}</span>` : ''}
              <span class="meta-txt"><span data-icon="timer" data-size="12"></span>${H(Utils.fmtDuration(s.durationMin))}</span>
              ${s.objective ? `<span class="meta-txt"><span data-icon="target" data-size="12"></span>${H(s.objective)}</span>` : ''}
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
    const evHead = host.querySelector('#dashEventsHead');
    if (!eventsWeek.length) {
      if (evHead) evHead.style.display = 'none';
      evHost.innerHTML = `<div class="empty"><span class="empty-icon" data-icon="star" data-size="22"></span>No activities or appointments this week.</div>`;
    } else {
      eventsWeek.slice(0, 6).forEach(e => {
        const row = document.createElement('div');
        row.className = 'task-item';
        row.style.borderLeft = `3px solid ${e.color}`;
        row.innerHTML = `
          <div class="task-main">
            <div class="task-title">${H(e.icon)} ${H(e.title)}</div>
            <div class="task-meta">
              <span class="meta-txt"><span data-icon="calendar" data-size="12"></span>${H(Utils.fmtDateSmart(e.date))}${e.time ? ' · ' + H(Utils.fmtTime(e.time)) : ''}</span>
              ${H(Priority.recurrenceLabel(e))}
              ${e.location ? `<span class="meta-txt"><span data-icon="pin" data-size="12"></span>${H(e.location)}</span>` : ''}
            </div>
          </div>`;
        row.querySelector('.task-main').addEventListener('click', () => App.go('activities'));
        evHost.appendChild(row);
      });
    }

    host.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => App.go(b.dataset.go)));
    host.querySelector('#dashAskAI').addEventListener('click', () => { if (global.Assistant) Assistant.open('Help me plan today'); });
    host.querySelector('#dashTimeline').addEventListener('click', () => { if (global.Timeline) Timeline.open(Utils.todayStr()); });
    if (global.Timeline) Timeline.renderInline(host.querySelector('#dashTimelineInline'), today);
    if (global.Timeline) weekNumbers(host.querySelector('#dashWeekNumbers'), state);
    if (global.Carryover) Carryover.render(host.querySelector('#dashCarryover'), today, { hideEmpty: true });
    if (global.NowNext) { NowNext.render(host); NowNext.ensureTicker(); }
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
        return bannerEl('bell', 'In class: ' + periodLabel(c), 'ends in ' + left + ' min');
      }
    }
    const later = [];
    classes.forEach(c => (c.slots || []).forEach(s => {
      if (s.day === dow && Utils.minutesOf(s.start) > mins) later.push({ c, s });
    }));
    later.sort((a, b) => Utils.minutesOf(a.s.start) - Utils.minutesOf(b.s.start));
    if (later.length) {
      const f = later[0];
      return bannerEl('fast-forward', 'Up next: ' + periodLabel(f.c),
        'starts in ' + (Utils.minutesOf(f.s.start) - mins) + ' min at ' + Utils.fmtTime(f.s.start));
    }
    for (let i = 1; i <= 7; i++) {
      const d = (dow + i) % 7;
      const daySlots = [];
      classes.forEach(c => (c.slots || []).forEach(s => { if (s.day === d) daySlots.push({ c, s }); }));
      if (daySlots.length) {
        daySlots.sort((a, b) => Utils.minutesOf(a.s.start) - Utils.minutesOf(b.s.start));
        const f = daySlots[0];
        return bannerEl('fast-forward', 'Next: ' + DOW_LONG[d] + ' \u00b7 ' + periodLabel(f.c),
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
    div.innerHTML = '<span class="un-icon"><span data-icon="' + H(icon) + '" data-size="16"></span></span>'
      + '<span class="un-main"><span class="un-strong">' + H(strong) + '</span>'
      + '<span class="un-sub">' + H(sub) + '</span></span>';
    return div;
  }

  /* Workload meter: estimated minutes per day for the next 7 days vs daily limit */
  /* v2.19.1: always-visible numbers — completion percentages, focus time vs
     plan, and a 7-day planned-vs-actual bar chart. Pure HTML/CSS so it stays
     calm, works offline and is readable by screen readers. */
  function weekNumbers(host, state) {
    if (!host) return;
    const today = Utils.todayStr();
    const days = [];
    for (let i = 6; i >= 0; i--) days.push(Utils.addDays(today, -i));
    const rows = days.map(d => {
      let planned = 0;
      Timeline.plannedFor(state, d).forEach(p => { if (p.startMin != null) planned += p.plannedMin || 0; });
      let actual = 0;
      Timeline.actualFor(state, d).forEach(a => { actual += a.minutes; });
      return { date: d, planned, actual };
    });
    const maxVal = Math.max(30, ...rows.map(r => Math.max(r.planned, r.actual)));
    const t = rows[rows.length - 1];
    const focusPct = t.planned ? Math.min(999, Math.round(t.actual / t.planned * 100)) : null;
    const weekTasks = (state.tasks || []).filter(x => x.dueDate && x.dueDate >= days[0] && x.dueDate <= today);
    const weekDone = weekTasks.filter(x => x.status === 'completed').length;
    const weekPct = weekTasks.length ? Math.round(weekDone / weekTasks.length * 100) : null;
    const todaysTasks = Priority.allOn(state, today);
    const todayPct = todaysTasks.length ? Math.round(todaysTasks.filter(x => x.status === 'completed').length / todaysTasks.length * 100) : null;
    const dayName = d => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][Utils.parseDate(d).getDay()];
    host.innerHTML = `
      <div class="wn-summary">
        <div class="wn-kpi"><span class="wn-num">${todayPct == null ? '\u2014' : todayPct + '%'}</span><span class="wn-label">of today done</span></div>
        <div class="wn-kpi"><span class="wn-num">${weekPct == null ? '\u2014' : weekPct + '%'}</span><span class="wn-label">of this week's deadlines done</span></div>
        <div class="wn-kpi"><span class="wn-num">${focusPct == null ? '\u2014' : focusPct + '%'}</span><span class="wn-label">focus time vs plan today (${Utils.fmtDuration(t.actual)} of ${Utils.fmtDuration(t.planned)})</span></div>
        <div class="wn-kpi"><span class="wn-num">${Utils.fmtDuration(rows.reduce((s, r) => s + r.actual, 0))}</span><span class="wn-label">real focus time in the last 7 days</span></div>
      </div>
      <div class="wn-chart">
        ${rows.map(r => {
          const pct = r.planned ? Math.round(r.actual / r.planned * 100) : null;
          return `<div class="wn-day">
            <span class="wn-day-label">${dayName(r.date)} ${r.date === today ? '\u00B7 today' : ''}</span>
            <div class="wn-bars">
              <div class="wn-bar wn-planned" style="width:${Math.round(r.planned / maxVal * 100)}%" title="Planned: ${Utils.fmtDuration(r.planned)}"></div>
              <div class="wn-bar wn-actual" style="width:${Math.round(r.actual / maxVal * 100)}%" title="Actual: ${Utils.fmtDuration(r.actual)}"></div>
            </div>
            <span class="wn-pct">${pct == null ? '\u2014' : pct + '%'}</span>
          </div>`;
        }).join('')}
      </div>
      <div class="wn-legend"><span><span class="wn-swatch wn-planned"></span>planned time</span><span><span class="wn-swatch wn-actual"></span>actually worked</span><span class="muted">right column: actual as % of plan</span></div>
      <div class="muted small" style="margin-top:6px">Actual time is real recorded time from the focus timer and manual entries \u2014 never guesses.</div>`;
  }

  function buildWorkload(host, state) {
    const el = host.querySelector('#dashWorkload');
    if (!el) return;
    const limit = state.settings.dailyLoadLimit || 180;
    const today2 = Utils.todayStr();
    const rows = [];
    let peak = 0;
    for (let i = 0; i < 7; i++) {
      const d = Utils.addDays(today2, i);
      const mins = Priority.workloadOn(state, d).total;
      peak = Math.max(peak, mins);
      rows.push({ d, mins, isToday: i === 0 });
    }
    const todayLoad = rows[0].mins;
    const mood = todayLoad === 0 ? ['smile', 'Free day — enjoy it!', 'var(--green)']
      : todayLoad <= limit * 0.5 ? ['smile', 'Light day', 'var(--green)']
      : todayLoad <= limit ? ['meh', 'Busy day', 'var(--amber, #f59e0b)']
      : ['flame', 'Heavy day — do the top things first', 'var(--red)'];
    el.innerHTML = `
      <div class="spread small" style="margin-bottom:8px">
        <span><span data-icon="${mood[0]}" data-size="18" style="color:${mood[2]};vertical-align:-3px"></span> <span style="color:${mood[2]}">${mood[1]}</span></span>
        <span class="muted">~${Utils.fmtDuration(todayLoad)} today</span>
      </div>
      ${rows.map(r => {
        const pct = Math.min(100, Math.round((r.mins / limit) * 100));
        const color = r.mins === 0 ? 'var(--border)' : r.mins <= limit * 0.5 ? 'var(--green)' : r.mins <= limit ? 'var(--accent)' : 'var(--red)';
        return `<div class="spread small" style="gap:8px;margin-bottom:4px">
          <span class="muted" style="flex:0 0 34px">${r.isToday ? 'Today' : Utils.DOW_SHORT[Utils.parseDate(r.d).getDay()]}</span>
          <div class="progress slim" style="flex:1"><div style="width:${pct}%;background:${color}"></div></div>
          <span class="muted" style="flex:0 0 52px;text-align:right">${r.mins ? Utils.fmtDuration(r.mins) : '—'}</span>
        </div>`;
      }).join('')}
      <div class="small muted" style="margin-top:6px">Bars turn red past your daily limit (${Utils.fmtDuration(limit)}). Use “Plan my whole week” to spread work out.</div>`;
  }

  /* Plan my whole week: turn AI.suggestPlan into real study sessions */
  /* ---------- v2.11.0: AI daily briefing ---------- */
  function briefingContext(state, todayStr) {
    const classes = state.classes.slice().sort((a, b) => String(a.period).localeCompare(String(b.period)));
    const dueToday = state.tasks.filter(t => t.dueDate === todayStr && t.status !== 'completed');
    const overdue = state.tasks.filter(t => t.dueDate && t.dueDate < todayStr && t.status !== 'completed');
    const soon = state.tasks.filter(t => t.dueDate > todayStr && t.dueDate <= Utils.addDays(todayStr, 3) && t.status !== 'completed');
    const examsSoon = (state.exams || []).filter(e => e.date >= todayStr && e.date <= Utils.addDays(todayStr, 7));
    const cardsDue = (state.settings.studyCards || []).filter(c => c.dueDate <= todayStr).length;
    return { classes, dueToday, overdue, soon, examsSoon, cardsDue };
  }

  function briefingFallbackText(ctx, todayStr) {
    const lines = [];
    if (ctx.classes.length) {
      lines.push('Classes today: ' + ctx.classes.map(c => 'P' + c.period + ' ' + c.name).join(', ') + '.');
    }
    if (ctx.overdue.length) lines.push('⚠️ Overdue (' + ctx.overdue.length + '): ' + ctx.overdue.slice(0, 4).map(t => t.title).join(', ') + ' — handle these first or move the dates.');
    if (ctx.dueToday.length) lines.push('📌 Due today (' + ctx.dueToday.length + '): ' + ctx.dueToday.slice(0, 5).map(t => t.title).join(', ') + '.');
    if (ctx.examsSoon.length) lines.push('📝 Coming up: ' + ctx.examsSoon.slice(0, 3).map(e => e.title + ' (' + Utils.fmtDateSmart(e.date) + ')').join(', ') + '.');
    if (ctx.soon.length) lines.push('⏳ Next 3 days: ' + ctx.soon.slice(0, 4).map(t => t.title + ' (' + Utils.fmtDateSmart(t.dueDate) + ')').join(', ') + '.');
    if (ctx.cardsDue) lines.push('🧠 ' + ctx.cardsDue + ' flashcard' + (ctx.cardsDue === 1 ? '' : 's') + ' ready for review — 5 minutes in Study Studio.');
    if (!lines.length) return 'Nothing is due right now — great moment to get ahead: review flashcards, tidy your notes, or start the next thing early.';
    lines.push('Suggested order: overdue → due today → hardest thing while you are freshest → flashcards last.');
    return lines.join('\n\n');
  }

  async function openBriefing() {
    const state = Store.get();
    const today = Utils.todayStr();
    const ctx = briefingContext(state, today);
    const fallback = briefingFallbackText(ctx, today);

    const body = document.createElement('div');
    body.innerHTML = '<p class="muted small" style="margin:0 0 8px"><span data-icon="hourglass" data-size="13"></span> Putting your game plan together…</p>';
    UI.openModal({
      title: "Today's game plan",
      large: true,
      body,
      buttons: [{ label: 'OK', class: 'btn-primary', onClick: () => UI.closeModal() }]
    });

    let text = fallback;
    if (global.Assistant && Assistant.raw) {
      try {
        const prompt = [
          'You are the planning helper inside Momentum, a school planner for a 6th grader.',
          'Write a short, encouraging game plan for today (' + today + '). Keep it under 140 words.',
          'Structure: 1) what to do first and why, 2) what is due today, 3) quick wins, 4) one sentence of encouragement.',
          'Be concrete and use the real task names below. Plain text, no markdown headers.',
          '',
          'Classes today: ' + (ctx.classes.map(c => 'P' + c.period + ' ' + c.name).join(', ') || 'none listed'),
          'Overdue: ' + (ctx.overdue.map(t => t.title).join('; ') || 'none'),
          'Due today: ' + (ctx.dueToday.map(t => t.title).join('; ') || 'none'),
          'Due in next 3 days: ' + (ctx.soon.map(t => t.title + ' (' + t.dueDate + ')').join('; ') || 'none'),
          'Exams within a week: ' + (ctx.examsSoon.map(e => e.title + ' (' + e.date + ')').join('; ') || 'none'),
          'Flashcards due for review: ' + ctx.cardsDue
        ].join('\n');
        const reply = await Assistant.raw(prompt);
        if (reply && String(reply).trim()) text = String(reply).trim();
      } catch (e) { /* keep the local fallback */ }
    }

    const done = document.createElement('div');
    done.innerHTML = `<div style="white-space:pre-wrap; line-height:1.6">${H(text)}</div>`;
    body.innerHTML = '';
    body.appendChild(done);
    UI.closeModal();
    UI.openModal({
      title: "Today's game plan",
      large: true,
      body: done,
      buttons: [
        { label: 'Copy plan', class: 'btn-ghost', onClick: () => {
          const t = text;
          if (navigator.clipboard) navigator.clipboard.writeText(t).catch(() => {});
          UI.toast('success', 'Plan copied', '');
          return false;
        } },
        { label: 'OK', class: 'btn-primary', onClick: () => UI.closeModal() }
      ]
    });
  }

  function openPlanWeek() {
    const state = Store.get();
    const plans = (global.AI ? AI.suggestPlan(state) : []);
    const body = document.createElement('div');
    if (!plans.length) {
      body.innerHTML = `<p style="margin:0 0 8px">There's nothing to spread out right now! 🎉</p><p class="muted small" style="margin:0">Add homework with due dates in the next two weeks, then come back — I'll schedule study sessions around your classes and daily limit.</p>`;
      UI.openModal({ title: 'Plan my whole week', body, buttons: [{ label: 'OK', class: 'btn-primary', onClick: () => UI.closeModal() }] });
      return;
    }
    const byDay = {};
    plans.forEach(p => { (byDay[p.date] = byDay[p.date] || []).push(p); });
    const days = Object.keys(byDay).sort();
    body.innerHTML = `<p class="muted small" style="margin:0 0 10px">Here's your week — ${plans.length} study session${plans.length === 1 ? '' : 's'}, fitted around your classes and daily limit. Nothing gets scheduled on the day something is due.</p>
      ${days.map(d => `
        <div class="review-sect" style="margin-bottom:8px">
          <strong>${H(Utils.fmtDateSmart(d))}</strong>
          ${byDay[d].map(p => {
            const cls = state.classes.find(c => c.id === p.classId);
            return `<div class="task-meta" style="margin-top:3px"><span class="meta-txt"><span data-icon="clock" data-size="12"></span>${H(Utils.fmtTime(p.time))} · ${H(Utils.fmtDuration(p.durationMin))}</span><span class="meta-txt">${cls ? H(cls.icon + ' ' + cls.name) + ' · ' : ''}${H(p.objective)}</span></div>`;
          }).join('')}
        </div>`).join('')}`;
    UI.openModal({
      title: 'Plan my whole week',
      large: true,
      body,
      buttons: [
        { label: 'Cancel', class: 'btn-ghost', onClick: () => UI.closeModal() },
        {
          label: `Add ${plans.length} sessions to my planner`, class: 'btn-primary',
          onClick: () => {
            let added = 0;
            plans.forEach(p => {
              const t = Store.getTask(p.taskId);
              if (!t) return;
              Store.addSession(p.taskId, { date: p.date, time: p.time, durationMin: p.durationMin, objective: p.objective, done: false });
              added++;
            });
            UI.closeModal();
            UI.toast('success', 'Week planned! 🪄', added + ' study session' + (added === 1 ? '' : 's') + ' added. Check My day or the calendar.');
          }
        }
      ]
    });
  }

  /* Left panel: periods with classes; the current period is highlighted live */
  function buildPeriods(host, state, now) {
    const el = host.querySelector('#dashPeriods');
    const classes = [...state.classes].sort((a, b) => periodNum(a) - periodNum(b));
    const banner = upNextBanner(classes, now);
    if (banner) el.appendChild(banner);
    if (!classes.length) {
      el.innerHTML = `<div class="empty"><span class="empty-icon" data-icon="school" data-size="22"></span>No classes yet.<br>Add your periods in My classes.</div>`;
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
      <div id="wInsights" class="review-sect" style="margin-bottom:10px"><div class="review-sect-title"><span data-icon="bar-chart-3" data-size="13"></span> This week in data</div><div class="muted small"><span data-icon="hourglass" data-size="12"></span> Crunching your real numbers…</div></div>
      <div class="review-grid">
        ${sect(`<span data-icon="triangle-alert" data-size="13"></span> Overdue (${overdue.length})`, overdue.slice(0, 6).map(taskLine).join(''), 'Nothing overdue \u2014 great position for the week.' + (overdue.length > 6 ? `<div class="muted small">\u2026and ${overdue.length - 6} more in Assignments.</div>` : ''))}
        ${sect(`<span data-icon="calendar" data-size="13"></span> Due in the next 7 days (${week.length})`, week.slice(0, 8).map(taskLine).join(''), 'No deadlines in the next week.')}
        ${sect(`<span data-icon="file-text" data-size="13"></span> Upcoming tests & quizzes \u00b7 14 days (${tests.length})`, tests.slice(0, 6).map(taskLine).join(''), 'No tests scheduled.')}
        ${sect('<span data-icon="star" data-size="13"></span> Activities & appointments \u00b7 7 days', evts.slice(0, 8).map(e => `<div class="task-item"><div class="task-main"><div class="task-title">${esc(e.icon)} ${esc(e.title)}</div><div class="task-meta"><span class="meta-txt"><span data-icon="calendar" data-size="12"></span>${esc(Utils.fmtDateSmart(e.date))}${e.time ? ' \u00b7 ' + esc(Utils.fmtTime(e.time)) : ''}</span>${esc(Priority.recurrenceLabel(e))}</div></div></div>`).join(''), 'Nothing scheduled this week.')}
        ${sect('<span data-icon="scale" data-size="13"></span> Daily workload \u2014 next 7 days (limit ' + esc(Utils.fmtDuration(limit)) + ')', loadRows.join(''), '')}
        ${sect('<span data-icon="circle-check" data-size="13"></span> Completed this week', `<div class="muted small">${doneWeek.length} task${doneWeek.length === 1 ? '' : 's'} completed since ${esc(Utils.fmtDateSmart(Utils.startOfWeek(today, state.settings.weekStartsOn)))}.</div>`, '<div class="muted small">Nothing completed yet this week.</div>')}
      </div>
      ${overdue.length ? '<div class="review-note"><span data-icon="lightbulb" data-size="12"></span> Tip: use <b>Smart reschedule</b> on the dashboard to move overdue work to realistic days.</div>' : ''}
    `;

    UI.openModal({ title: 'Weekly academic review', body: html, large: true, buttons: [{ label: 'Close' }] });
    Array.from(document.querySelectorAll('.modal-backdrop .task-item[data-open]')).forEach(el => {
      el.addEventListener('click', () => { UI.closeModal(); UI.openTaskViewer(el.dataset.open); });
    });
    AI.weeklyInsights(state).then(ins => {
      const el = document.getElementById('wInsights');
      if (!el) return;
      el.innerHTML = `
        <div class="review-sect-title"><span data-icon="bar-chart-3" data-size="13"></span> This week in data <span class="badge"><span data-icon="sparkles" data-size="12"></span>built-in AI</span></div>
        <div class="row-wrap" style="margin-bottom:6px">
          <span class="badge badge-done"><span data-icon="circle-check" data-size="12"></span>${ins.completed} completed</span>
          <span class="badge ${ins.overdue ? 'badge-overdue' : ''}"><span data-icon="alarm-clock" data-size="12"></span>${ins.overdue} overdue</span>
          <span class="badge"><span data-icon="calendar" data-size="12"></span>${ins.dueSoon} due in 7 days</span>
          ${ins.onTimeRate !== null ? '<span class="badge"><span data-icon="timer" data-size="12"></span>' + ins.onTimeRate + '% on time</span>' : ''}
        </div>
        <div class="small" style="margin-bottom:3px"><strong>Went well:</strong> ${H(ins.wentWell.join(' '))}</div>
        <div class="small" style="margin-bottom:3px"><strong>To improve:</strong> ${H(ins.improve.join(' '))}</div>
        <div class="small"><strong>Suggestion:</strong> ${H(ins.suggestion)}</div>`;
    });
  }

  function fillList(el, items, emptyHtml, emptyIcon) {
    if (!el) return;
    if (!items) { el.innerHTML = `<div class="empty"><span class="empty-icon" data-icon="${H(emptyIcon || 'calendar-days')}" data-size="22"></span>${emptyHtml || 'Nothing here.'}</div>`; return; }
    items.forEach(t => el.appendChild(UI.taskItem(t)));
  }

  global.Views = global.Views || {};
  global.Views.dashboard = { title: 'Dashboard', render };
})(typeof window !== 'undefined' ? window : globalThis);
