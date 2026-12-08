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

  /* ---------- AI flashcards ---------- */
  function groqFlashcards(source, count) {
    const sys = 'You make study flashcards for a middle school student. Reply with ONLY a JSON array like [{"q":"question","a":"short answer"}] and nothing else. Questions should be specific and worth remembering. Answers 1-2 sentences.';
    const user = 'Make ' + count + ' flashcards from these notes:\n\n' + source.slice(0, 6000);
    return (global.Assistant && Assistant.raw ? Assistant.raw([{ role: 'system', content: sys }, { role: 'user', content: user }]) : Promise.reject(new Error('no assistant')))
      .then(reply => {
        const m = String(reply).match(/\[[\s\S]*\]/);
        if (!m) throw new Error('no json');
        const arr = JSON.parse(m[0]);
        const out = (Array.isArray(arr) ? arr : [])
          .filter(x => x && typeof x.q === 'string' && typeof x.a === 'string' && x.q.trim() && x.a.trim())
          .slice(0, count)
          .map(x => ({ q: x.q.trim().slice(0, 500), a: x.a.trim().slice(0, 1500) }));
        if (!out.length) throw new Error('empty');
        return out;
      });
  }

  function sourceForTask(t) {
    return [t.title, t.description, t.notes].filter(Boolean).join('\n');
  }

  function openAIFlashcards(host) {
    const state = Store.get();
    const body = document.createElement('div');
    const options = ['<option value="paste">✍️ My own notes (paste below)</option>']
      .concat(state.classes.map(c => {
        const src = state.tasks.filter(t => t.classId === c.id).map(sourceForTask).join('\n');
        return src.trim() ? `<option value="class:${H(c.id)}">${H(c.icon)} ${H(c.name)} — from my assignments</option>` : '';
      }))
      .concat(state.tasks.filter(t => t.status !== 'completed' && sourceForTask(t).trim().length > 40)
        .slice(0, 30).map(t => `<option value="task:${H(t.id)}">📄 ${H(t.title)}</option>`));
    body.innerHTML = `
      <div class="field"><label>Make flashcards from</label><select class="select" id="fcSource">${options.join('')}</select></div>
      <div class="field" id="fcPasteWrap" style="display:none"><label>Paste your notes</label><textarea class="input" id="fcPaste" rows="6" placeholder="Paste textbook notes, a summary, anything you need to learn…"></textarea></div>
      <div class="field-row">
        <div class="field"><label>How many cards?</label><select class="select" id="fcCount"><option>5</option><option selected>10</option><option>15</option></select></div>
        <div class="field"><label>Topic label</label><input class="input" id="fcTopic" placeholder="e.g. Photosynthesis" maxlength="120"></div>
      </div>
      <div id="fcResult"></div>
      <div class="small muted" style="margin-top:8px">Cards land in your study library, where spaced repetition schedules reviews for you. If the AI helper is asleep, Momentum still makes cards from your notes locally.</div>`;

    const sel = body.querySelector('#fcSource');
    const pasteWrap = body.querySelector('#fcPasteWrap');
    sel.addEventListener('change', () => { pasteWrap.style.display = sel.value === 'paste' ? '' : 'none'; });

    /* Add-to-library mode: one handler branches on previewPairs, so clicking the
       primary button can never re-run generation and wipe the checkboxes (the
       old version stacked a second onclick on top of the original listener).
       */
    let previewPairs = null;
    let previewClassId = null;

    const backdrop = UI.openModal({
      title: '✨ Make flashcards with AI',
      large: true,
      body,
      buttons: [
        { label: 'Cancel', class: 'btn-ghost', onClick: () => UI.closeModal() },
        {
          label: 'Generate', class: 'btn-primary',
          onClick: () => {
            /* Add-to-library mode: save the checked preview cards. */
            const topic = body.querySelector('#fcTopic').value.trim();
            if (previewPairs) {
              const chosen = [...(body.querySelector('#fcResult') || { querySelectorAll: () => [] }).querySelectorAll('.fc-pair input:checked')]
                .map(x => previewPairs[Number(x.dataset.i)]).filter(Boolean);
              if (!chosen.length) { UI.toast('info', 'Nothing selected', 'Check at least one card first.'); return false; }
              saveCards([...cards(), ...chosen.map(p => ({
                id: Utils.uid('card'), classId: previewClassId, topic: topic || (previewClassId ? (state.classes.find(c => c.id === previewClassId) || {}).name || 'General' : 'General'),
                question: p.q, answer: p.a, intervalDays: 0, ease: 2.2, repetitions: 0, dueDate: today(), lastReviewed: null, createdAt: new Date().toISOString()
              }))]);
              UI.toast('success', chosen.length + ' flashcards added', 'They\u2019re ready to review in Study Studio.');
              UI.closeModal();
              render(host);
              return false;
            }
            const count = Number(body.querySelector('#fcCount').value) || 10;
            let source = '';
            let classId = null;
            if (sel.value === 'paste') {
              source = body.querySelector('#fcPaste').value.trim();
              if (source.length < 40) { body.querySelector('#fcResult').innerHTML = '<div class="form-error">Paste a little more text first (a few sentences).</div>'; return false; }
            } else if (sel.value.startsWith('class:')) {
              classId = sel.value.slice(6);
              source = state.tasks.filter(t => t.classId === classId).map(sourceForTask).join('\n');
            } else {
              const t = state.tasks.find(x => x.id === sel.value.slice(5));
              if (!t) return false;
              classId = t.classId || null;
              source = sourceForTask(t);
            }
            const result = body.querySelector('#fcResult');
            result.innerHTML = '<div class="muted">🧠 Thinking…</div>';
            const finishWith = (pairs, how) => {
              previewPairs = pairs;
              previewClassId = classId;
              result.innerHTML = `<p class="muted small" style="margin:0 0 6px">Made ${pairs.length} cards (${how}). Uncheck any you don't want:</p><div class="fc-preview">${pairs.map((p, i) => `<label class="check-row fc-pair"><input type="checkbox" checked data-i="${i}"><span><strong>${H(p.q)}</strong><br><span class="muted small">${H(p.a)}</span></span></label>`).join('')}</div><div class="small muted" style="margin-top:6px">Now press the green button below to add them.</div>`;
              const genBtn = [...backdrop.querySelectorAll('.modal-foot .btn')].find(b => b.textContent === 'Generate');
              if (genBtn) genBtn.textContent = '✅ Add ' + pairs.length + ' cards to my library';
            };
            groqFlashcards(source, count)
              .then(pairs => finishWith(pairs, 'with Groq AI'))
              .catch(() => {
                const local = (global.AI ? AI.flashcardsFromText(source, count) : []);
                if (local.length) finishWith(local.map(p => ({ q: p.front, a: p.back })), 'built-in from your notes');
                else result.innerHTML = '<div class="form-error">I couldn\u2019t make cards from that. Try pasting richer notes (definitions and facts work best).</div>';
              });
            return false; /* keep modal open while generating */
          }
        }
      ]
    });
  }

  /* ---------- Quick quiz (multiple choice from your library) ---------- */
  function openQuiz(host) {
    const pool = cards().slice();
    if (pool.length < 3) { UI.toast('info', 'Add a few more cards first', 'The quiz needs at least 3 cards.'); return; }
    const qs = pool.slice().sort(() => Math.random() - 0.5).slice(0, 6).map(card => {
      const wrong = pool.filter(c => c.id !== card.id).map(c => c.answer).filter(a => a !== card.answer);
      const choices = [card.answer];
      wrong.sort(() => Math.random() - 0.5).forEach(a => { if (choices.length < 4 && a.length < 200) choices.push(a); });
      while (choices.length < 4 && wrong.length) choices.push(wrong[0]);
      const shuffled = choices.slice().sort(() => Math.random() - 0.5);
      return { q: card.question, choices: shuffled.slice(0, 4), answer: card.answer };
    }).filter(x => x.choices.length >= 3);
    if (!qs.length) { UI.toast('info', 'Not enough variety yet', 'Add cards with shorter answers for quiz mode.'); return; }

    let idx = 0, correct = 0;
    const body = document.createElement('div');
    body.innerHTML = `<div class="small muted" id="quizProg"></div><div style="font-size:19px;font-weight:700;margin:10px 0" id="quizQ"></div><div class="stack" id="quizChoices" style="gap:8px"></div><div id="quizFeedback" class="small" style="margin-top:10px"></div>`;

    function draw() {
      if (idx >= qs.length) {
        body.querySelector('#quizProg').textContent = 'Done!';
        body.querySelector('#quizQ').textContent = `You got ${correct} of ${qs.length} right! 🎉`;
        body.querySelector('#quizChoices').innerHTML = '';
        body.querySelector('#quizFeedback').innerHTML = correct === qs.length ? 'Perfect score — you know this cold. ✨' : 'Review the ones you missed and try again.';
        return;
      }
      const cur = qs[idx];
      body.querySelector('#quizProg').textContent = `Question ${idx + 1} of ${qs.length} · ${correct} correct`;
      body.querySelector('#quizQ').textContent = cur.q;
      body.querySelector('#quizFeedback').textContent = '';
      const host2 = body.querySelector('#quizChoices');
      host2.innerHTML = '';
      cur.choices.forEach(choice => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn quiz-choice';
        b.textContent = choice.length > 90 ? choice.slice(0, 90) + '…' : choice;
        b.addEventListener('click', () => {
          const right = choice === cur.answer;
          if (right) correct++;
          b.style.borderColor = right ? 'var(--green)' : 'var(--red)';
          body.querySelector('#quizFeedback').textContent = right ? '✅ Correct!' : '❌ It was: ' + cur.answer;
          host2.querySelectorAll('button').forEach(x => { x.disabled = true; });
          setTimeout(() => { idx++; draw(); }, right ? 700 : 1600);
        });
        host2.appendChild(b);
      });
    }
    draw();
    UI.openModal({ title: '🎯 Quick quiz', large: true, body, buttons: [{ label: 'Close', class: 'btn-primary', onClick: () => { UI.closeModal(); render(host); } }] });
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
    const shield = (global.Blocker ? Blocker.status() : { active: false, sites: [], timedLeft: 0, schedule: null, siteCount: 0 });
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
            <div class="row-wrap"><button class="btn btn-primary" type="submit">Add to study library</button><button class="btn" type="button" id="aiFlashcards">✨ Make flashcards with AI</button><button class="btn" type="button" id="quickQuiz" ${allCards.length >= 3 ? '' : 'disabled'} title="Quiz yourself on your library">🎯 Quick quiz</button>${kitTasks.length ? `<select class="select" id="kitImport" style="max-width:250px"><option value="">Import a task study kit…</option>${kitTasks.map(t => `<option value="${H(t.id)}">${H(t.title)}</option>`).join('')}</select><button class="btn" type="button" id="importKit">Import cards</button>` : ''}</div>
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
      <div class="card" style="margin-bottom:16px" id="blockerCard">
        <div class="card-title"><span>🛡️ Website blocker (Focus Shield)</span><span class="small muted" id="blockerStatus"></span></div>
        <div class="grid grid-2" style="gap:14px">
          <div>
            <label class="small muted" for="blockerSite">Sites to block while you study</label>
            <div class="row" style="margin:6px 0"><input class="input" id="blockerSite" placeholder="e.g. tiktok.com" maxlength="200" style="flex:1"><button class="btn btn-primary btn-sm" id="blockerAdd">Block</button></div>
            <div id="blockerSites" class="row-wrap" style="gap:6px"></div>
            <div class="review-sect" style="margin-top:12px">
              <strong>⚡ One-tap example packs</strong>
              <div class="row-wrap" style="margin-top:6px">
                <button class="btn btn-sm" data-pack="social" type="button">😂 Social</button>
                <button class="btn btn-sm" data-pack="video" type="button">📺 Video</button>
                <button class="btn btn-sm" data-pack="games" type="button">🎮 Games</button>
                <button class="btn btn-sm" data-pack="everything" type="button">🔥 The works</button>
              </div>
              <div class="small muted" style="margin-top:4px">Instantly fills the list with the usual suspects — click any chip above to remove it.</div>
            </div>
            <div class="row-wrap" style="margin-top:12px">
              <button class="btn btn-primary" id="lockIn" type="button">🚀 Lock in 25 min</button>
              <span class="small muted">adds the full list + starts the shield + opens Screen Time for you</span>
            </div>
            <div class="row-wrap" style="margin-top:10px">
              <span class="small muted">Or shield for:</span>
              <button class="btn btn-sm" data-block="15">15 min</button>
              <button class="btn btn-sm" data-block="30">30 min</button>
              <button class="btn btn-sm" data-block="45">45 min</button>
              <button class="btn btn-sm btn-primary" data-block="60">1 hour</button>
              ${shield.active ? '<button class="btn btn-sm btn-ghost" id="blockerStop">Turn off</button>' : ''}
            </div>
            <div class="review-sect" style="margin-top:12px">
              <strong>What the shield does 🛡️</strong>
              <div class="small muted" style="margin-top:4px">When it's on, Momentum goes full-screen with a countdown and nags you when you come back after sneaking off. It can't reach into other apps though — no website can. To block TikTok &amp; co. on your whole device, use <strong>Screen Time</strong> on your device (Mac: System Settings → Screen Time → Content &amp; Privacy → Web Content → Limit Adult Websites · iPhone: Settings → Screen Time → Content Restrictions → Web Content → Limit Adult Websites). The 🚀 Lock in button below copies the list and opens System Settings for you — one-time setup, then it blocks for real forever.</div>
              <button class="btn btn-sm" id="blockerCopy" type="button" style="margin-top:8px">📋 Copy my blocked sites</button>
            </div>
            <div class="review-sect" style="margin-top:12px">
              <strong>🖥️ Want the real thing?</strong>
              <div class="small muted" style="margin-top:4px">Our free <strong>Momentum Blocker</strong> browser extension shows a full-screen animated "🚫 Blocked by Momentum" page whenever you open a blocked site in Chrome or Edge — you type the URL and it's just blocked. It comes with the starter list pre-loaded.</div>
              <a class="btn btn-sm btn-primary" style="margin-top:8px; text-decoration:none; display:inline-block" href="https://github.com/Quantum-Shadow911/Momentum-Planner/releases/latest" target="_blank" rel="noopener">Get the Momentum Blocker extension →</a>
              <div class="small muted" style="margin-top:6px">Install: download <strong>Momentum-Blocker-Extension.zip</strong> → double-click to unzip → <code>chrome://extensions</code> → turn on Developer mode → <strong>Load unpacked</strong> → pick the unzipped folder. One-time, then it works on every new tab.</div>
            </div>
          </div>
          <div>
            <label class="small muted">Repeating schedule (auto-shield)</label>
            <div class="row-wrap" style="margin:6px 0" id="blockerDow">${Utils.DOW_SHORT.map((d, i) => `<label class="check-row" style="margin:0"><input type="checkbox" data-dow="${i}"><span>${H(d)}</span></label>`).join('')}</div>
            <div class="row" style="margin-bottom:8px">
              <input class="input" type="time" id="blockerStart" style="flex:0 0 110px" value="19:00">
              <span class="muted">to</span>
              <input class="input" type="time" id="blockerEnd" style="flex:0 0 110px" value="21:00">
              <button class="btn btn-sm btn-primary" id="blockerAddSched">Add</button>
            </div>
            <div id="blockerScheds"></div>
            <div class="small muted" style="margin-top:10px">While the shield is on, Momentum covers itself with a full-screen reminder, and your sites are listed so you can add them to Screen Time for blocking in other apps too.</div>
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

    /* ---------- Focus Shield wiring ---------- */
    if (global.Blocker) {
      const statusEl = host.querySelector('#blockerStatus');
      if (statusEl) {
        if (shield.timedLeft > 0) statusEl.textContent = '🛡️ ON — ' + shield.timedLeft + ' min left';
        else if (shield.schedule) statusEl.textContent = '🛡️ ON until ' + shield.schedule.end;
        else statusEl.textContent = shield.siteCount ? shield.siteCount + ' site' + (shield.siteCount === 1 ? '' : 's') + ' ready' : 'off';
      }
      const sitesHost = host.querySelector('#blockerSites');
      if (sitesHost) {
        if (!shield.sites.length) sitesHost.innerHTML = '<span class="muted small">No sites yet — add the ones that steal your focus.</span>';
        else shield.sites.forEach(site => {
          const chip = document.createElement('span');
          chip.className = 'badge badge-overdue';
          chip.style.cursor = 'pointer';
          chip.title = 'Click to remove';
          chip.textContent = '🚫 ' + site + ' ✕';
          chip.addEventListener('click', () => { Blocker.removeSite(site); render(host); });
          sitesHost.appendChild(chip);
        });
      }
      const addBtn = host.querySelector('#blockerAdd');
      if (addBtn) addBtn.addEventListener('click', () => {
        const inp = host.querySelector('#blockerSite');
        const site = Blocker.addSite(inp.value);
        if (!site) { UI.toast('warning', 'Couldn\u2019t add that', 'Type a website like tiktok.com'); return; }
        UI.toast('success', 'Added to shield', site);
        render(host);
      });
      host.querySelectorAll('[data-block]').forEach(btn => btn.addEventListener('click', () => {
        if (!shield.sites.length) { UI.toast('warning', 'Add at least one site first', 'Which site steals your focus?'); return; }
        const mins = Blocker.blockFor(Number(btn.dataset.block));
        UI.toast('success', '🛡️ Shield on for ' + mins + ' minutes', 'Momentum stays covered. For TikTok itself, paste your list into Screen Time.');
        render(host);
      }));
      host.querySelectorAll('[data-pack]').forEach(btn => btn.addEventListener('click', () => {
        const n = Blocker.addPack(btn.dataset.pack);
        UI.toast(n ? 'success' : 'info', n ? n + ' sites added 🚫' : 'Already on your list', n ? 'Click any chip to remove a site you still need.' : 'These sites are already blocked.');
        render(host);
      }));
      const lockIn = host.querySelector('#lockIn');
      if (lockIn) lockIn.addEventListener('click', async () => {
        if (!shield.sites.length) Blocker.addPack('everything');
        Blocker.blockFor(25);
        const copied = await Blocker.copySites();
        Blocker.openSystemSettings();
        UI.toast('success', '🚀 Locked in for 25 minutes', (copied ? 'List copied — ' : '') + 'System Settings opened: Screen Time → Content &amp; Privacy → Web Content → Limit Adult Websites, then paste. One-time setup!');
        render(host);
      });
      const copyBtn = host.querySelector('#blockerCopy');
      if (copyBtn) copyBtn.addEventListener('click', async () => {
        if (!shield.sites.length) { UI.toast('info', 'No sites to copy yet', 'Add the sites that steal your focus first.'); return; }
        const ok = await Blocker.copySites();
        UI.toast(ok ? 'success' : 'info', ok ? 'List copied 📋' : 'Copy it manually', ok ? 'Now paste it into Screen Time → Limit Adult Websites.' : 'Your sites are listed above — select and copy them.');
      });
      const stopBtn = host.querySelector('#blockerStop');
      if (stopBtn) stopBtn.addEventListener('click', () => { Blocker.stop(); UI.toast('info', 'Shield off', ''); render(host); });
      const addSched = host.querySelector('#blockerAddSched');
      if (addSched) addSched.addEventListener('click', () => {
        const days = [...host.querySelectorAll('#blockerDow input:checked')].map(x => Number(x.dataset.dow));
        const start = host.querySelector('#blockerStart').value;
        const end = host.querySelector('#blockerEnd').value;
        const created = Blocker.addSchedule(days, start, end);
        if (!created) { UI.toast('warning', 'Almost!', 'Pick at least one day and two different times.'); return; }
        UI.toast('success', 'Schedule added', 'The shield turns on automatically.');
        render(host);
      });
      const schedsHost = host.querySelector('#blockerScheds');
      if (schedsHost) {
        const scheds = ((Store.get().settings.blocker || {}).schedules) || [];
        if (!scheds.length) schedsHost.innerHTML = '<span class="muted small">No repeating schedules yet.</span>';
        else scheds.forEach(s => {
          const row = document.createElement('div');
          row.className = 'task-item';
          row.innerHTML = `<div class="task-main"><div class="task-meta"><span class="meta-txt">🗓️ ${H(s.days.map(d => Utils.DOW_SHORT[d]).join(', '))}</span><span class="meta-txt">${H(Utils.fmtTime(s.start))}–${H(Utils.fmtTime(s.end))}</span></div></div><div class="task-actions"><button class="icon-btn" title="Remove">✕</button></div>`;
          row.querySelector('button').addEventListener('click', () => { Blocker.removeSchedule(s.id); render(host); });
          schedsHost.appendChild(row);
        });
      }
    }

    /* ---------- AI flashcards ---------- */
    const aiBtn = host.querySelector('#aiFlashcards');
    if (aiBtn) aiBtn.addEventListener('click', () => openAIFlashcards(host));

    /* ---------- Quick quiz ---------- */
    const quizBtn = host.querySelector('#quickQuiz');
    if (quizBtn) quizBtn.addEventListener('click', () => openQuiz(host));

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

  global.Views.study = { title: 'Study Studio', render, openAIFlashcards };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.Views.study;
})(typeof window !== 'undefined' ? window : globalThis);
