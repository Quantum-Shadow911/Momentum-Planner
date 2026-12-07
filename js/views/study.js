/* Momentum — Study Studio: active recall, spaced repetition and focused practice. */
(function (global) {
  'use strict';

  let tickWired = false;
  let reviewState = null;
  const ESSENTIALS = [
    { id: 'plan', icon: '🎯', label: 'I picked one thing to work on' },
    { id: 'phone', icon: '📵', label: 'My phone is quiet or away' },
    { id: 'water', icon: '💧', label: 'I have a drink nearby' },
    { id: 'materials', icon: '📚', label: 'I have the things I need' },
    { id: 'spot', icon: '🪑', label: 'I found a comfy place to sit' },
    { id: 'snack', icon: '🌿', label: 'I planned a short break' }
  ];
  const H = s => Utils.escapeHtml(s || '');

  function clockText(sec) {
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    const mm = String(m).padStart(2, '0'), ss = String(s).padStart(2, '0');
    return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function wireTick() {
    if (tickWired) return;
    tickWired = true;
    Timer.onTick(st => {
      const el = document.getElementById('studyClock');
      if (!el) return;
      el.textContent = clockText(st.elapsedSec);
      const btn = document.getElementById('studyToggle');
      if (btn && st.active) btn.textContent = st.running ? '⏸ Pause' : '▶ Resume';
    });
  }

  function cards() { return Store.get().settings.studyCards || []; }
  function today() { return Utils.todayStr(); }
  function dueCards() { return cards().filter(c => c.dueDate <= today() && c.lastReviewed !== today()); }
  function saveCards(next) { Store.updateSettings({ studyCards: next }); }

  function startReview(all) {
    const pool = all ? cards().filter(c => c.lastReviewed !== today()) : dueCards();
    if (!pool.length) {
      UI.toast('info', all ? 'You’re all caught up' : 'No cards due yet', all ? 'Come back later for another round.' : 'Add a recall card or check back when a review is ready.');
      return;
    }
    reviewState = { queue: pool.map(c => c.id), index: 0, revealed: false, total: pool.length };
    render(document.getElementById('viewHost'));
  }

  function rateCard(rating) {
    if (!reviewState) return;
    const id = reviewState.queue[reviewState.index];
    const now = today();
    const next = cards().map(c => {
      if (c.id !== id) return c;
      let interval = c.intervalDays || 0, ease = c.ease || 2.2, reps = c.repetitions || 0;
      if (rating === 'again') { interval = 1; ease = Math.max(1.3, ease - 0.2); reps = 0; }
      else if (rating === 'hard') { interval = Math.max(1, Math.round((interval || 1) * 1.2)); ease = Math.max(1.3, ease - 0.15); reps += 1; }
      else if (rating === 'good') { interval = reps === 0 ? 1 : reps === 1 ? 3 : Math.max(1, Math.round(interval * ease)); reps += 1; }
      else { interval = Math.max(2, Math.round((interval || 1) * (ease + 0.35))); ease = Math.min(3.5, ease + 0.15); reps += 1; }
      return { ...c, intervalDays: interval, ease, repetitions: reps, lastReviewed: now, dueDate: Utils.addDays(now, interval) };
    });
    reviewState.index += 1;
    reviewState.revealed = false;
    if (reviewState.index >= reviewState.queue.length) {
      const total = reviewState.total;
      reviewState = null;
      UI.toast('success', 'Practice round complete', 'You reviewed ' + total + ' card' + (total === 1 ? '' : 's') + '. Nice work!');
    }
    saveCards(next);
  }

  function renderReview() {
    if (!reviewState) return '';
    const id = reviewState.queue[reviewState.index];
    const card = cards().find(c => c.id === id);
    if (!card) { reviewState = null; return ''; }
    const cls = Store.get().classes.find(c => c.id === card.classId);
    return `<section class="card" id="reviewCard" style="margin-bottom:16px;border:2px solid var(--accent)">
      <div class="card-title"><span>🧠 Recall practice</span><span class="small muted">${reviewState.index + 1} of ${reviewState.total}</span></div>
      <div class="small muted">${cls ? `${H(cls.icon)} ${H(cls.name)} · ` : ''}${H(card.topic)}</div>
      <div style="font-size:22px;font-weight:700;line-height:1.4;margin:20px 0">${H(card.question)}</div>
      ${reviewState.revealed ? `<div class="review-sect" style="font-size:17px;line-height:1.55;white-space:pre-wrap">${H(card.answer)}</div>
        <p class="muted small">How did that feel to remember?</p>
        <div class="row-wrap"><button class="btn" type="button" data-rate="again">I forgot</button><button class="btn" type="button" data-rate="hard">A little tricky</button><button class="btn btn-primary" type="button" data-rate="good">Got it</button><button class="btn" type="button" data-rate="easy">Easy!</button></div>
        <div class="small muted" style="margin-top:8px">Your answer helps choose when to show this card again.</div>`
      : `<button class="btn btn-primary" id="showAnswer">Show answer</button>`}
      <button class="btn btn-ghost btn-sm" id="stopReview" style="float:right">End practice</button>
    </section>`;
  }

  function render(host) {
    if (!host) return;
    wireTick();
    const state = Store.get(), allCards = cards(), due = dueCards();
    const st = Timer.status();
    const tasks = state.tasks.filter(t => t.status !== 'completed');
    const essentials = state.settings.studyEssentials || {};
    const readyCount = ESSENTIALS.filter(item => essentials[item.id]).length;
    const sessions = Priority.sessionsOn(state, today());
    const subjects = state.classes;
    const topics = [...new Set(allCards.map(c => c.topic))];
    const recentReview = allCards.filter(c => c.lastReviewed === today()).length;
    const libraryAvailable = allCards.filter(c => c.lastReviewed !== today()).length;
    const taskOptions = ['<option value="">General focus (no assignment)</option>', ...tasks.map(t => {
      const cls = subjects.find(c => c.id === t.classId);
      return `<option value="${H(t.id)}" ${st.taskId === t.id ? 'selected' : ''}>${cls ? `${H(cls.icon)} ${H(cls.name)} — ` : ''}${H(t.title)}</option>`;
    })].join('');
    const kitTasks = tasks.filter(t => t.studyKit && t.studyKit.flashcards && t.studyKit.flashcards.length);

    host.innerHTML = `
      <section class="study-welcome">
        <div class="study-welcome-copy">
          <div class="study-welcome-mark" aria-hidden="true">🧠</div>
          <div>
            <div class="eyebrow">Your quiet place to focus</div>
            <h2>Welcome to Study Studio</h2>
            <p>Choose one thing, take a breath, and start small.</p>
          </div>
        </div>
        <div class="study-welcome-actions">
          <button class="btn btn-ghost" id="studyAskAI" type="button">✨ Ask what to study</button>
          <button class="btn btn-ghost" id="studyMusicToggle" data-music-label type="button">Play study music</button>
          <span class="small muted">Soft sounds, only when you choose.</span>
        </div>
      </section>
      <div class="grid grid-3" style="margin-bottom:16px">
        <div class="stat"><span class="stat-label">Ready to review</span><span class="stat-value tone-accent">${due.length}</span><span class="stat-sub">cards due today</span></div>
        <div class="stat"><span class="stat-label">In your library</span><span class="stat-value">${allCards.length}</span><span class="stat-sub">across ${topics.length} ${topics.length === 1 ? 'topic' : 'topics'}</span></div>
        <div class="stat"><span class="stat-label">Recalled today</span><span class="stat-value tone-green">${recentReview}</span><span class="stat-sub">cards reviewed</span></div>
      </div>
      ${renderReview()}
      <div class="grid grid-2" style="margin-bottom:16px">
        <div class="card" style="border-color:var(--accent)">
          <div class="card-title"><span>🎯 Your next study session</span></div>
          <p class="muted">${due.length ? `${due.length} card${due.length === 1 ? '' : 's'} are ready. Try to answer from memory before revealing each one.` : allCards.length ? 'You’re caught up on reviews. Keep the ideas fresh with a quick practice round.' : 'Add a few question and answer cards to start building recall practice.'}</p>
          <div class="row-wrap"><button class="btn btn-primary" id="reviewDue" ${due.length ? '' : 'disabled'}>🧠 Review due cards${due.length ? ` (${due.length})` : ''}</button><button class="btn" id="practiceAll" ${libraryAvailable ? '' : 'disabled'}>↻ Practice library</button></div>
          ${allCards.length && !libraryAvailable ? '<div class="small muted" style="margin-top:10px">You practiced every card today—nice work! New reviews will be ready when they are due.</div>' : ''}
          ${topics.length ? `<div class="small muted" style="margin-top:12px">Topics: ${topics.slice(0, 6).map(H).join(' · ')}</div>` : ''}
        </div>
        <div class="card">
          <div class="card-title"><span>⏱️ Focus timer</span></div>
          <label class="small muted" for="studyTask">Choose an assignment if you want to track time there, or use quiet focus.</label>
          <select class="select" id="studyTask" style="margin:6px 0 12px">${taskOptions}</select>
          <div id="studyClock" role="timer" aria-live="off" style="font-size:42px;font-weight:700;text-align:center;font-variant-numeric:tabular-nums;margin:8px 0">${clockText(st.active ? st.elapsedSec : 0)}</div>
          <div class="row-wrap" style="justify-content:center">${st.active ? `<button class="btn btn-primary" id="studyToggle">${st.running ? '⏸ Pause' : '▶ Resume'}</button><button class="btn" id="studyFinish">Finish &amp; save</button><button class="btn btn-ghost" id="studyCancel">Discard</button>` : `<button class="btn btn-primary" id="studyToggle">▶ Start focus block</button>`}</div>
        </div>
      </div>
      <div class="grid grid-2" style="margin-bottom:16px">
        <div class="card">
          <div class="card-title"><span>＋ Build your recall deck</span></div>
          <form id="cardForm" class="stack" style="gap:10px">
            <div class="grid grid-2" style="gap:10px"><div><label class="small muted" for="cardClass">Subject</label><select class="select" id="cardClass"><option value="">No subject</option>${subjects.map(c => `<option value="${H(c.id)}">${H(c.icon)} ${H(c.name)}</option>`).join('')}</select></div><div><label class="small muted" for="cardTopic">Topic</label><input class="input" id="cardTopic" placeholder="e.g. Cell division" maxlength="120"></div></div>
            <div><label class="small muted" for="cardQuestion">Question or prompt</label><textarea class="input" id="cardQuestion" rows="2" required placeholder="What should you be able to explain from memory?"></textarea></div>
            <div><label class="small muted" for="cardAnswer">Answer or explanation</label><textarea class="input" id="cardAnswer" rows="3" required placeholder="Write the answer in your own words"></textarea></div>
            <div class="row-wrap"><button class="btn btn-primary" type="submit">Add to study library</button>${kitTasks.length ? `<select class="select" id="kitImport" style="max-width:250px"><option value="">Import a task study kit…</option>${kitTasks.map(t => `<option value="${H(t.id)}">${H(t.title)}</option>`).join('')}</select><button class="btn" type="button" id="importKit">Import cards</button>` : ''}</div>
          </form>
        </div>
        <div class="card">
          <div class="card-title"><span>🗓️ Today’s planned sessions</span><span class="small muted">${sessions.filter(e => e.session.done).length}/${sessions.length} done</span></div>
          <div id="studySessions"></div>
        </div>
      </div>
      <div class="grid grid-2" style="margin-bottom:16px">
        <div class="card">
          <div class="card-title"><span>✅ Ready to start?</span><span class="small muted" id="essCount"></span></div>
          <div id="essList"></div>
          <button class="btn btn-sm btn-ghost" id="essReset" type="button">↩ Reset checklist</button>
        </div>
        <div class="card">
          <div class="card-title"><span>💡 Small study tips</span></div>
          <div class="study-tips">
            <div class="review-sect"><strong>Try to remember first</strong><div class="small muted">Close your notes and say what you know.</div></div>
            <div class="review-sect"><strong>Take a short break</strong><div class="small muted">Stand up, stretch, and rest your eyes.</div></div>
            <div class="review-sect"><strong>Write down questions</strong><div class="small muted">A question is a great next step when you feel stuck.</div></div>
          </div>
        </div>
      </div>
      <div class="card">
        <div class="card-title"><span>📚 Your study library</span><span class="small muted">${allCards.length} cards · schedules update after each review</span></div>
        <div id="cardLibrary"></div>
      </div>`;

    const reviewDue = host.querySelector('#reviewDue');
    if (reviewDue) reviewDue.addEventListener('click', () => startReview(false));
    const practiceAll = host.querySelector('#practiceAll');
    if (practiceAll) practiceAll.addEventListener('click', () => startReview(true));
    const musicToggle = host.querySelector('#studyMusicToggle');
    host.querySelector('#studyAskAI').addEventListener('click', () => { if (global.Assistant) Assistant.open('Help me choose a study topic'); });
    if (musicToggle) musicToggle.addEventListener('click', () => {
      if (global.Music) Music.toggle();
    });
    const show = host.querySelector('#showAnswer');
    if (show) show.addEventListener('click', () => { reviewState.revealed = true; if (global.Music) Music.sfx('tap'); render(host); });
    host.querySelectorAll('[data-rate]').forEach(btn => btn.addEventListener('click', () => {
      if (global.Music) Music.sfx(['good', 'easy'].includes(btn.dataset.rate) ? 'card-good' : 'card-try');
      rateCard(btn.dataset.rate);
    }));
    const stop = host.querySelector('#stopReview');
    if (stop) stop.addEventListener('click', () => { reviewState = null; render(host); });

    const form = host.querySelector('#cardForm');
    form.addEventListener('submit', e => {
      e.preventDefault();
      const question = host.querySelector('#cardQuestion').value.trim(), answer = host.querySelector('#cardAnswer').value.trim();
      if (!question || !answer) return;
      saveCards([...cards(), { id: Utils.uid('card'), classId: host.querySelector('#cardClass').value || null, topic: host.querySelector('#cardTopic').value.trim() || 'General', question, answer, intervalDays: 0, ease: 2.2, repetitions: 0, dueDate: today(), lastReviewed: null, createdAt: new Date().toISOString() }]);
      UI.toast('success', 'Added to your study library', 'This card is ready for active recall.');
    });
    const importBtn = host.querySelector('#importKit');
    if (importBtn) importBtn.addEventListener('click', () => {
      const task = Store.get().tasks.find(t => t.id === host.querySelector('#kitImport').value);
      if (!task || !task.studyKit) return;
      const cls = subjects.find(c => c.id === task.classId);
      const imported = task.studyKit.flashcards.map(x => ({ id: Utils.uid('card'), classId: task.classId || null, topic: task.title, question: x.front, answer: x.back, intervalDays: 0, ease: 2.2, repetitions: 0, dueDate: today(), lastReviewed: null, createdAt: new Date().toISOString() }));
      saveCards([...cards(), ...imported]);
      UI.toast('success', 'Study kit imported', `${imported.length} cards added${cls ? ` for ${cls.name}` : ''}.`);
    });

    const taskSel = host.querySelector('#studyTask'), toggle = host.querySelector('#studyToggle');
    if (toggle) toggle.addEventListener('click', () => {
      if (!st.active) {
        const result = Timer.start(taskSel && taskSel.value || null, 'Study focus');
        if (!result) { UI.toast('warning', 'Could not start timer', 'Try again in a moment.'); return; }
        if (global.Music) Music.sfx('study-start');
        render(host);
      } else { Timer.toggle(); if (global.Music) Music.sfx('tap'); }
    });
    const finish = host.querySelector('#studyFinish');
    if (finish) finish.addEventListener('click', () => { const res = Timer.finish(); if (res && res.committed) UI.toast('success', 'Focus time saved', `${Utils.fmtDuration(res.minutes)} added to “${res.title}”.`); else if (res) UI.toast('success', 'Focus block complete', `${Utils.fmtDuration(res.minutes)} of focused study.`); if (res && global.Music) Music.sfx('complete'); render(host); });
    const cancel = host.querySelector('#studyCancel');
    if (cancel) cancel.addEventListener('click', () => { Timer.cancel(); render(host); });

    const sesHost = host.querySelector('#studySessions');
    if (!sessions.length) sesHost.innerHTML = '<div class="empty"><span class="empty-icon">🌱</span>No sessions planned for today. You can start with a short review above.</div>';
    else sessions.forEach(({ session, task }) => {
      const row = document.createElement('div'); row.className = 'task-item';
      row.innerHTML = `<div class="task-main"><div class="task-title">${H(task.title)}</div><div class="task-meta"><span class="meta-txt">${H(session.objective || 'Study session')}</span><span class="meta-txt">${H(Utils.fmtDuration(session.durationMin || 30))}</span></div></div><div class="task-actions"><button class="btn btn-sm" data-done>${session.done ? 'Undo' : 'Done'}</button>${session.done ? '' : '<button class="btn btn-sm btn-primary" data-start>Study</button>'}</div>`;
      row.querySelector('[data-done]').addEventListener('click', () => Store.toggleSession(task.id, session.id));
      const start = row.querySelector('[data-start]'); if (start) start.addEventListener('click', () => { Timer.start(task.id); render(host); });
      sesHost.appendChild(row);
    });

    const essentialsHost = host.querySelector('#essList');
    host.querySelector('#essCount').textContent = readyCount + '/' + ESSENTIALS.length + ' ready';
    ESSENTIALS.forEach(item => {
      const row = document.createElement('label');
      row.className = 'check-row study-essential';
      row.innerHTML = '<input type="checkbox"' + (essentials[item.id] ? ' checked' : '') + '><span aria-hidden="true">' + H(item.icon) + '</span><span>' + H(item.label) + '</span>';
      row.querySelector('input').addEventListener('change', e => {
        const next = { ...(Store.get().settings.studyEssentials || {}), [item.id]: e.target.checked };
        Store.updateSettings({ studyEssentials: next });
      });
      essentialsHost.appendChild(row);
    });
    host.querySelector('#essReset').addEventListener('click', () => {
      Store.updateSettings({ studyEssentials: {} });
      UI.toast('info', 'Checklist reset', 'Your study space is ready to set up again.');
    });

    const lib = host.querySelector('#cardLibrary');
    if (!allCards.length) lib.innerHTML = '<div class="empty"><span class="empty-icon">🧠</span>Your library is empty. Add prompts for the ideas you want to remember, or import cards from a task study kit.</div>';
    else allCards.slice().sort((a, b) => a.dueDate.localeCompare(b.dueDate)).forEach(card => {
      const cls = subjects.find(c => c.id === card.classId);
      const row = document.createElement('div'); row.className = 'task-item';
      row.innerHTML = `<div class="task-main"><div class="task-title">${H(card.question)}</div><div class="task-meta"><span class="meta-txt">${cls ? `${H(cls.icon)} ${H(cls.name)} · ` : ''}${H(card.topic)}</span><span class="meta-txt">${card.dueDate <= today() ? 'Due now' : `Next review ${H(Utils.fmtDateSmart(card.dueDate))}`}</span></div></div><div class="task-actions"><button class="icon-btn" data-delete title="Delete card">🗑</button></div>`;
      row.querySelector('[data-delete]').addEventListener('click', () => { saveCards(cards().filter(c => c.id !== card.id)); UI.toast('info', 'Card removed', ''); });
      lib.appendChild(row);
    });
  }

  global.Views.study = { title: 'Study Studio', render };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.Views.study;
})(typeof window !== 'undefined' ? window : globalThis);
