/* Momentum — Study Studio: active recall, spaced repetition and focused practice. */
(function (global) {
  'use strict';

  let tickWired = false;
  let reviewState = null;
  let reviewKeys = null;
  let roundSummary = null;
  const ESSENTIALS = [
    { id: 'plan', icon: 'target', label: 'I picked one thing to work on' },
    { id: 'phone', icon: 'smartphone', label: 'My phone is quiet or away' },
    { id: 'water', icon: 'droplet', label: 'I have a drink nearby' },
    { id: 'materials', icon: 'book-open', label: 'I have the things I need' },
    { id: 'spot', icon: 'armchair', label: 'I found a comfy place to sit' },
    { id: 'snack', icon: 'leaf', label: 'I planned a short break' }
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
      if (btn && st.active) btn.innerHTML = st.running ? '<span data-icon="pause" data-size="13"></span> Pause' : '<span data-icon="play" data-size="13"></span> Resume';
      if (global.Icon) global.Icon.hydrate(btn);
    });
  }

  function cards() { return Store.get().settings.studyCards || []; }
  function today() { return Utils.todayStr(); }
  function dueCards() { return cards().filter(c => c.dueDate <= today() && c.lastReviewed !== today()); }
  function saveCards(next) { Store.updateSettings({ studyCards: next }); }

  function startReview(all) {
    roundSummary = null;
    const pool = all ? cards().filter(c => c.lastReviewed !== today()) : dueCards();
    if (!pool.length) {
      UI.toast('info', all ? 'You’re all caught up' : 'No cards due yet', all ? 'Come back later for another round.' : 'Add a recall card or check back when a review is ready.');
      return;
    }
    const queue = pool.map(c => c.id);
    for (let i = queue.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [queue[i], queue[j]] = [queue[j], queue[i]]; }
    reviewState = { queue, index: 0, revealed: false, total: pool.length };
    render(document.getElementById('viewHost'));
    const showBtn = document.getElementById('showAnswer');
    if (showBtn) showBtn.focus();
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
      roundSummary = { ids: reviewState.queue.slice(), total };
      reviewState = null;
      UI.toast('success', 'Practice round complete', 'You reviewed ' + total + ' card' + (total === 1 ? '' : 's') + '. Nice work!');
    }
    saveCards(next);
  }

  /* ---------- AI flashcards ---------- */
  function groqFlashcards(source, count, instructions, topic) {
    const sys = 'You make study flashcards for a middle school student. RESEARCH the topic with your own knowledge before writing: use accurate, curriculum-level facts, not just the topic name. Reply with ONLY a JSON array like [{"q":"question","a":"short answer"}] and nothing else. Questions must be specific and worth remembering. Answers 1-2 sentences. Follow the student\u2019s instructions about language direction, format and topic.';
    let user;
    if (source && source.trim()) {
      user = 'Topic: ' + (topic || 'from my notes') + '\nHere are my notes:\n\n' + source.slice(0, 3800)
        + '\n\nMake ' + count + ' flashcards. Base them on these notes, then ALSO research the topic and add the most important facts a middle school student must know that my notes leave out. Cover the whole topic, not just the notes.'
        + (instructions ? '\n\nExtra instructions from the student (follow these): ' + instructions.slice(0, 500) : '');
    } else {
      user = 'Topic: ' + (topic || '') + '\n\nResearch this topic carefully and make ' + count + ' flashcards covering the most important, specific things a middle school student must know about it \u2014 key facts, how it works, cause and effect, and common test points. Do not simply repeat the topic name.'
        + (instructions ? '\n\nExtra instructions from the student (follow these): ' + instructions.slice(0, 500) : '');
    }
    return (global.Assistant && Assistant.raw ? Assistant.raw([{ role: 'system', content: sys }, { role: 'user', content: user }], { maxTokens: 2200 }) : Promise.reject(new Error('no assistant')))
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
    const options = ['<option value="topic">A topic — the AI researches it</option>', '<option value="paste">My own notes (paste below)</option>']
      .concat(state.classes.map(c => {
        const src = state.tasks.filter(t => t.classId === c.id).map(sourceForTask).join('\n');
        return src.trim() ? `<option value="class:${H(c.id)}">${H(c.icon)} ${H(c.name)} — from my assignments</option>` : '';
      }))
      .concat(state.tasks.filter(t => t.status !== 'completed' && sourceForTask(t).trim().length > 40)
        .slice(0, 30).map(t => `<option value="task:${H(t.id)}">${H(t.title)}</option>`));
    body.innerHTML = `
      <div class="field"><label for="fcSource">Make flashcards from</label><select class="select" id="fcSource">${options.join('')}</select></div>
      <div class="field" id="fcPasteWrap" style="display:none"><label for="fcPaste">Paste your notes</label><textarea class="input" id="fcPaste" rows="6" placeholder="Paste textbook notes, a summary, anything you need to learn…"></textarea></div>
      <div class="field"><label for="fcDesc" id="fcDescLabel">Describe what you want <span class="muted">(optional)</span></label><textarea class="input" id="fcDesc" rows="2" maxlength="500" placeholder="e.g. Vocabulary cards English → French, or quiz me on the causes of WW1, or one card per key term"></textarea></div>
      <div class="field-row">
        <div class="field"><label for="fcCount">How many cards?</label><select class="select" id="fcCount"><option>5</option><option selected>10</option><option>15</option></select></div>
        <div class="field"><label for="fcTopic" id="fcTopicLabel">Topic label</label><input class="input" id="fcTopic" placeholder="e.g. Photosynthesis" maxlength="120"></div>
        <div class="field"><label for="fcClass">Subject</label><select class="select" id="fcClass"><option value="">No subject</option>${state.classes.map(c => `<option value="${H(c.id)}">${H(c.icon)} ${H(c.name)}</option>`).join('')}</select></div>
      </div>
      <div id="fcResult" aria-live="polite"></div>
      <div class="small muted" style="margin-top:8px">Cards land in your study library, where spaced repetition schedules reviews for you. If Velocity is asleep, Momentum still makes cards from your notes locally.</div>`;

    const sel = body.querySelector('#fcSource');
    const pasteWrap = body.querySelector('#fcPasteWrap');
    const topicLabel = body.querySelector('#fcTopicLabel');
    const descLabel = body.querySelector('#fcDescLabel');
    function refreshLabels() {
      pasteWrap.style.display = sel.value === 'paste' ? '' : 'none';
      if (sel.value === 'topic') {
        topicLabel.textContent = 'Topic to research';
        descLabel.innerHTML = 'What should the cards focus on? <span class="muted">(optional)</span>';
      } else {
        topicLabel.textContent = 'Topic label';
        descLabel.innerHTML = 'Describe what you want <span class="muted">(optional)</span>';
      }
    }
    sel.addEventListener('change', refreshLabels);
    refreshLabels();

    /* Add-to-library mode: one handler branches on previewPairs, so clicking the
       primary button can never re-run generation and wipe the checkboxes (the
       old version stacked a second onclick on top of the original listener).
       */
    let previewPairs = null;
    let previewClassId = null;

    const backdrop = UI.openModal({
      title: 'Make flashcards with AI',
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
              const desc = body.querySelector('#fcDesc').value.trim();
              saveCards([...cards(), ...chosen.map(p => ({
                id: Utils.uid('card'), classId: previewClassId, topic: topic || desc.split(/[.!\n]/)[0].slice(0, 60) || (previewClassId ? (state.classes.find(c => c.id === previewClassId) || {}).name || 'General' : 'General'),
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
            let researchTopic = '';
            if (sel.value === 'topic') {
              researchTopic = body.querySelector('#fcTopic').value.trim();
              const desc0 = body.querySelector('#fcDesc').value.trim();
              if (!researchTopic && !desc0) { body.querySelector('#fcResult').innerHTML = '<div class="form-error">Type a topic for the AI to research (or say what to focus on).</div>'; return false; }
              if (!researchTopic) researchTopic = desc0;
            } else if (sel.value === 'paste') {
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
            classId = classId || body.querySelector('#fcClass').value || null;
            const desc = body.querySelector('#fcDesc').value.trim();
            const result = body.querySelector('#fcResult');
            result.innerHTML = '<div class="muted"><span data-icon="brain" data-size="13"></span> Thinking…</div>';
            const finishWith = (pairs, how) => {
              previewPairs = pairs;
              previewClassId = classId;
              result.innerHTML = `<p class="muted small" style="margin:0 0 6px">Made ${pairs.length} cards (${how}). Uncheck any you don't want:</p><div class="fc-preview">${pairs.map((p, i) => `<label class="check-row fc-pair"><input type="checkbox" checked data-i="${i}"><span><strong>${H(p.q)}</strong><br><span class="muted small">${H(p.a)}</span></span></label>`).join('')}</div><div class="small muted" style="margin-top:6px">Now press the green button below to add them.</div>`;
              const genBtn = [...backdrop.querySelectorAll('.modal-foot .btn')].find(b => b.textContent === 'Generate');
              if (genBtn) genBtn.textContent = 'Add ' + pairs.length + ' cards to my library';
            };
            groqFlashcards(source, count, desc, researchTopic)
              .then(pairs => finishWith(pairs, 'with Groq AI'))
              .catch((error) => {
                const why = error && error.message && ['no assistant', 'no json', 'empty'].indexOf(error.message) === -1 ? ' ' + error.message : '';
                const local = (global.AI && source ? AI.flashcardsFromText(source, count) : []);
                if (local.length) finishWith(local.map(p => ({ q: p.front, a: p.back })), 'built-in from your notes');
                else if (!source) result.innerHTML = '<div class="form-error">The AI helper couldn\u2019t be reached, and topic research needs it.' + H(why) + ' Paste your notes or pick a subject instead \u2014 those work offline.</div>';
                else result.innerHTML = '<div class="form-error">I couldn\u2019t make cards from that. Try pasting richer notes (definitions and facts work best).</div>';
              });
            return false; /* keep modal open while generating */
          }
        }
      ]
    });
  }

  /* ---------- Edit a library card ---------- */
  function openCardEditor(card, host) {
    const state = Store.get();
    const body = document.createElement('div');
    body.innerHTML = `
      <div class="field-row">
        <div class="field"><label for="ceClass">Subject</label><select class="select" id="ceClass"><option value="">No subject</option>${state.classes.map(c => `<option value="${H(c.id)}" ${card.classId === c.id ? 'selected' : ''}>${H(c.icon)} ${H(c.name)}</option>`).join('')}</select></div>
        <div class="field"><label for="ceTopic">Topic</label><input class="input" id="ceTopic" value="${H(card.topic)}" maxlength="120"></div>
      </div>
      <div class="field"><label for="ceQuestion">Question or prompt</label><textarea class="input" id="ceQuestion" rows="2" required>${H(card.question)}</textarea></div>
      <div class="field"><label for="ceAnswer">Answer or explanation</label><textarea class="input" id="ceAnswer" rows="3" required>${H(card.answer)}</textarea></div>`;
    UI.openModal({
      title: 'Edit card',
      body,
      buttons: [
        { label: 'Cancel', class: 'btn-ghost', onClick: () => UI.closeModal() },
        { label: 'Save changes', class: 'btn-primary', onClick: () => {
          const q = body.querySelector('#ceQuestion').value.trim();
          const a = body.querySelector('#ceAnswer').value.trim();
          if (!q || !a) { UI.toast('info', 'Both fields are needed', 'Write the question and the answer.'); return false; }
          saveCards(cards().map(c => c.id === card.id ? {
            ...c,
            classId: body.querySelector('#ceClass').value || null,
            topic: body.querySelector('#ceTopic').value.trim() || 'General',
            question: q, answer: a
          } : c));
          UI.toast('success', 'Card updated', '');
          UI.closeModal();
          render(host);
          return false;
        } }
      ]
    });
  }

  /* ---------- AI quiz: researches any topic and writes real questions ---------- */
  function groqQuiz(topic, count) {
    const sys = 'You write multiple-choice quiz questions for a middle school student. RESEARCH the topic with your own knowledge first: use accurate, curriculum-level facts, not just the topic name. Reply with ONLY a JSON array like [{"q":"question","choices":["correct answer","wrong answer","wrong answer","wrong answer"],"answer":"the correct answer, written exactly as in choices"}] and nothing else. Exactly 4 choices per question, exactly one correct.';
    const user = 'Topic: ' + topic + '\n\nResearch what matters most about this topic for a middle schooler, then write ' + count + ' quiz questions: key facts, how things work, cause and effect, and common test points. Do not simply repeat the topic name in a question.';
    return (global.Assistant && Assistant.raw ? Assistant.raw([{ role: 'system', content: sys }, { role: 'user', content: user }], { maxTokens: 1800 }) : Promise.reject(new Error('no assistant')))
      .then(reply => {
        const m = String(reply).match(/\[[\s\S]*\]/);
        if (!m) throw new Error('no json');
        const arr = JSON.parse(m[0]);
        const out = (Array.isArray(arr) ? arr : []).map(x => {
          if (!x || typeof x.q !== 'string' || !x.q.trim() || !Array.isArray(x.choices)) return null;
          let choices = [...new Set(x.choices.filter(c => typeof c === 'string' && c.trim()))].slice(0, 4);
          let answer = typeof x.answer === 'string' ? x.answer.trim() : '';
          if (!answer) return null;
          if (!choices.includes(answer)) {
            if (choices.length >= 4) choices[3] = answer; else choices.push(answer);
          }
          if (choices.length < 3) return null;
          for (let i = choices.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [choices[i], choices[j]] = [choices[j], choices[i]]; }
          return { q: x.q.trim().slice(0, 400), topic, choices, answer };
        }).filter(Boolean).slice(0, count);
        if (out.length < 3) throw new Error('empty');
        return out;
      });
  }

  function openAIQuiz(host) {
    const state = Store.get();
    const body = document.createElement('div');
    body.innerHTML = `
      <div class="field"><label for="aqTopic">Topic to research</label><input class="input" id="aqTopic" placeholder="e.g. The water cycle, World War 2 causes, Fractions" maxlength="200"></div>
      <div class="field-row">
        <div class="field"><label for="aqCount">How many questions?</label><select class="select" id="aqCount"><option>5</option><option selected>8</option></select></div>
        <div class="field"><label for="aqClass">Subject</label><select class="select" id="aqClass"><option value="">No subject</option>${state.classes.map(c => `<option value="${H(c.id)}">${H(c.icon)} ${H(c.name)}</option>`).join('')}</select></div>
      </div>
      <div id="aqResult" aria-live="polite"></div>
      <div class="small muted" style="margin-top:8px">The AI researches the topic and writes fresh questions — they don\u2019t have to be in your library. Quiz scores aren\u2019t saved to your review schedule.</div>`;
    UI.openModal({
      title: 'AI quiz on a topic',
      large: true,
      body,
      buttons: [
        { label: 'Cancel', class: 'btn-ghost', onClick: () => UI.closeModal() },
        { label: 'Research & quiz me', class: 'btn-primary', onClick: () => {
          const topic = body.querySelector('#aqTopic').value.trim();
          const count = Number(body.querySelector('#aqCount').value) || 8;
          const result = body.querySelector('#aqResult');
          if (!topic) { result.innerHTML = '<div class="form-error">Type a topic first.</div>'; return false; }
          result.innerHTML = '<div class="muted"><span data-icon="brain" data-size="13"></span> Researching ' + H(topic) + '…</div>';
          groqQuiz(topic, count)
            .then(qs => {
              UI.closeModal();
              runQuizModal(host, qs, { title: '' + topic });
            })
            .catch((error) => {
              const why = error && error.message && ['no assistant', 'no json', 'empty'].indexOf(error.message) === -1 ? ' ' + error.message : '';
              result.innerHTML = '<div class="form-error">The AI helper couldn\u2019t be reached.' + H(why) + ' Try again in a moment \u2014 Recall practice on your own cards still works offline.</div>';
            });
          return false;
        } }
      ]
    });
  }

  function runQuizModal(host, qs, opts) {
    opts = opts || {};
    let idx = 0, correct = 0;
    const missed = [];
    const firstTry = { right: 0, total: qs.length };
    const body = document.createElement('div');
    body.innerHTML = `<div class="small muted" id="quizProg" aria-live="polite"></div><div style="font-size:19px;font-weight:700;margin:10px 0" id="quizQ"></div><div class="stack" id="quizChoices" style="gap:8px" role="group" aria-label="Answer choices"></div><div id="quizFeedback" class="small" style="margin-top:10px" aria-live="polite"></div>`;

    function draw() {
      if (idx >= qs.length) {
        body.querySelector('#quizProg').textContent = 'Done!';
        body.querySelector('#quizQ').textContent = `You got ${correct} of ${qs.length} right! 🎉`;
        body.querySelector('#quizChoices').innerHTML = '';
        const again = missed.length
          ? `<button class="btn btn-primary" type="button" id="quizRetry"><span data-icon="rotate-ccw" data-size="13"></span> Try the ${missed.length} you missed</button> `
          : '';
        body.querySelector('#quizFeedback').innerHTML = (correct === qs.length
          ? 'Perfect score \u2014 you know this cold. \u2728'
          : 'Review the ones you missed and try again.') + `<div class="row-wrap" style="margin-top:10px">${again}<button class="btn" type="button" id="quizDone">Close</button></div>`;
        const retry = body.querySelector('#quizRetry');
        if (retry) retry.addEventListener('click', () => {
          qs.length = 0; qs.push(...missed.splice(0));
          idx = 0; correct = 0;
          firstTry.right = 0; firstTry.total = qs.length;
          draw();
        });
        body.querySelector('#quizDone').addEventListener('click', () => { UI.closeModal(); render(host); });
        return;
      }
      const cur = qs[idx];
      body.querySelector('#quizProg').textContent = `Question ${idx + 1} of ${qs.length} \u00b7 ${correct} correct` ;
      body.querySelector('#quizQ').textContent = cur.q;
      body.querySelector('#quizFeedback').textContent = '';
      const host2 = body.querySelector('#quizChoices');
      host2.innerHTML = '';
      cur.choices.forEach((choice, n) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn quiz-choice';
        b.textContent = choice.length > 110 ? choice.slice(0, 110) + '…' : choice;
        b.title = choice;
        b.setAttribute('aria-label', 'Choice ' + (n + 1) + ': ' + choice.slice(0, 120));
        b.addEventListener('click', () => answer(choice, b));
        host2.appendChild(b);
      });
      host2.querySelector('button').focus();
    }

    function answer(choice, btn) {
      const cur = qs[idx];
      const right = choice === cur.answer;
      if (idx < firstTry.total) {
        if (right) firstTry.right += 1; else missed.push(cur);
      }
      if (right) correct++; else if (!missed.includes(cur)) missed.push(cur);
      if (btn) btn.style.borderColor = right ? 'var(--green)' : 'var(--red)';
      body.querySelector('#quizFeedback').textContent = right ? 'Correct!' : 'It was: ' + cur.answer;
      body.querySelectorAll('#quizChoices button').forEach(x => { x.disabled = true; });
      setTimeout(() => { idx++; draw(); }, right ? 700 : 1600);
    }

    function onKey(e) {
      if (!document.getElementById('quizChoices')) { document.removeEventListener('keydown', onKey); return; }
      const n = Number(e.key);
      if (n >= 1 && n <= 4) {
        const b = document.querySelectorAll('#quizChoices button')[n - 1];
        if (b && !b.disabled) b.click();
      }
    }
    document.addEventListener('keydown', onKey);

    draw();
    UI.openModal({ title: opts.title || 'AI quiz', large: true, body, buttons: [{ label: 'Close', class: 'btn-primary', onClick: () => { document.removeEventListener('keydown', onKey); UI.closeModal(); render(host); } }] });
  }

  function renderRoundSummary() {
    const reviewed = roundSummary.ids.map(id => cards().find(c => c.id === id)).filter(Boolean);
    const rows = reviewed.map(card => {
      const cls = Store.get().classes.find(c => c.id === card.classId);
      return `<div class="task-item"><div class="task-main"><div class="task-title">${H(card.question)}</div><div class="task-meta"><span class="meta-txt">${cls ? `${H(cls.icon)} ${H(cls.name)} \u00b7 ` : ''}${H(card.topic)}</span></div></div><div class="task-actions"><button class="icon-btn" data-round-delete="${H(card.id)}" title="Delete card" aria-label="Delete card ${H(card.question.slice(0, 60))}"><span data-icon="trash-2" data-size="15"></span></button></div></div>`;
    }).join('');
    return `<section class="card" id="roundSummary" style="margin-bottom:16px;border:2px solid var(--accent)" aria-label="Practice round finished">
      <div class="card-title"><span><span data-icon="party-popper" data-size="15"></span>Practice round complete</span><span class="small muted">${roundSummary.total} card${roundSummary.total === 1 ? '' : 's'} reviewed</span></div>
      <p class="small muted" style="margin:0 0 8px">Nice work! Delete any of these cards you don\u2019t want to keep:</p>
      ${reviewed.length ? `<div class="stack" style="gap:6px">${rows}</div>` : '<div class="small muted">Every card from this round has been deleted.</div>'}
      <div style="margin-top:12px"><button class="btn btn-primary btn-sm" id="roundDone">Back to my deck</button></div>
    </section>`;
  }

  function renderReview() {
    if (!reviewState) return roundSummary ? renderRoundSummary() : '';
    const id = reviewState.queue[reviewState.index];
    const card = cards().find(c => c.id === id);
    if (!card) { reviewState = null; return ''; }
    const cls = Store.get().classes.find(c => c.id === card.classId);
    return `<section class="card" id="reviewCard" style="margin-bottom:16px;border:2px solid var(--accent)" aria-label="Recall practice card ${reviewState.index + 1} of ${reviewState.total}">
      <div class="card-title"><span><span data-icon="brain" data-size="15"></span>Recall practice</span><span class="small muted">${reviewState.index + 1} of ${reviewState.total}</span></div>
      <div class="small muted">${cls ? `${H(cls.icon)} ${H(cls.name)} · ` : ''}${H(card.topic)}</div>
      <div style="font-size:22px;font-weight:700;line-height:1.4;margin:20px 0" role="heading" aria-level="3">${H(card.question)}</div>
      ${reviewState.revealed ? `<div class="review-sect" id="reviewAnswer" tabindex="-1" style="font-size:17px;line-height:1.55;white-space:pre-wrap" aria-live="polite">${H(card.answer)}</div>
        <p class="muted small">How did that feel to remember?</p>
        <div class="row-wrap" role="group" aria-label="Rate how well you remembered"><button class="btn" type="button" data-rate="again">I forgot</button><button class="btn" type="button" data-rate="hard">A little tricky</button><button class="btn btn-primary" type="button" data-rate="good">Got it</button><button class="btn" type="button" data-rate="easy">Easy!</button></div>
        <div class="small muted" style="margin-top:8px">Your answer helps choose when to show this card again. Tip: press 1–4 to rate.</div>`
      : `<button class="btn btn-primary" id="showAnswer" aria-describedby="reviewHint">Show answer</button><span id="reviewHint" class="small muted" style="margin-left:10px">Try to remember first, then check.</span>`}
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
          <div class="study-welcome-mark" aria-hidden="true"><span data-icon="brain" data-size="52"></span></div>
          <div>
            <div class="eyebrow">Your quiet place to focus</div>
            <h2>Welcome to Study Studio</h2>
            <p>Choose one thing, take a breath, and start small.</p>
          </div>
        </div>
        <div class="study-welcome-actions">
          <button class="btn btn-ghost" id="studyVoice" type="button"><span data-icon="mic" data-size="15"></span> Talk to Velocity</button>
          <button class="btn btn-ghost" id="studyAskAI" type="button"><span data-icon="zap" data-size="15"></span> Ask Velocity what to study</button>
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
          <div class="card-title"><span><span data-icon="target" data-size="15"></span>Your next study session</span></div>
          <p class="muted">${due.length ? `${due.length} card${due.length === 1 ? '' : 's'} are ready. Try to answer from memory before revealing each one.` : allCards.length ? 'You’re caught up on reviews. Keep the ideas fresh with a quick practice round.' : 'Add a few question and answer cards to start building recall practice.'}</p>
          <div class="row-wrap"><button class="btn btn-primary" id="reviewDue" ${due.length ? '' : 'disabled'}><span data-icon="brain" data-size="15"></span> Review due cards${due.length ? ` (${due.length})` : ''}</button><button class="btn" id="practiceAll" ${libraryAvailable ? '' : 'disabled'}> Practice library</button></div>
          ${allCards.length && !libraryAvailable ? '<div class="small muted" style="margin-top:10px">You practiced every card today—nice work! New reviews will be ready when they are due.</div>' : ''}
          ${topics.length ? `<div class="small muted" style="margin-top:12px">Topics: ${topics.slice(0, 6).map(H).join(' · ')}</div>` : ''}
        </div>
        <div class="card">
          <div class="card-title"><span><span data-icon="timer" data-size="15"></span> Focus timer</span></div>
          <label class="small muted" for="studyTask">Choose an assignment if you want to track time there, or use quiet focus.</label>
          <select class="select" id="studyTask" style="margin:6px 0 12px">${taskOptions}</select>
          <div id="studyClock" role="timer" aria-live="off" style="font-size:42px;font-weight:700;text-align:center;font-variant-numeric:tabular-nums;margin:8px 0">${clockText(st.active ? st.elapsedSec : 0)}</div>
          <div class="row-wrap" style="justify-content:center">${st.active ? `<button class="btn btn-primary" id="studyToggle">${st.running ? '<span data-icon="pause" data-size="13"></span> Pause' : '<span data-icon="play" data-size="13"></span> Resume'}</button><button class="btn" id="studyFinish">Finish &amp; save</button><button class="btn btn-ghost" id="studyCancel">Discard</button>` : `<button class="btn btn-primary" id="studyToggle"><span data-icon="play" data-size="13"></span> Start focus block</button>`}</div>
        </div>
      </div>
      <div class="grid grid-2" style="margin-bottom:16px">
        <div class="card">
          <div class="card-title"><span><span data-icon="plus" data-size="15"></span>Build your recall deck</span></div>
          <form id="cardForm" class="stack" style="gap:10px">
            <div class="grid grid-2" style="gap:10px"><div><label class="small muted" for="cardClass">Subject</label><select class="select" id="cardClass"><option value="">No subject</option>${subjects.map(c => `<option value="${H(c.id)}">${H(c.icon)} ${H(c.name)}</option>`).join('')}</select></div><div><label class="small muted" for="cardTopic">Topic</label><input class="input" id="cardTopic" placeholder="e.g. Cell division" maxlength="120"></div></div>
            <div><label class="small muted" for="cardQuestion">Question or prompt</label><textarea class="input" id="cardQuestion" rows="2" required placeholder="What should you be able to explain from memory?"></textarea></div>
            <div><label class="small muted" for="cardAnswer">Answer or explanation</label><textarea class="input" id="cardAnswer" rows="3" required placeholder="Write the answer in your own words"></textarea></div>
            <div class="row-wrap"><button class="btn btn-primary" type="submit">Add to study library</button><button class="btn" type="button" id="aiFlashcards"><span data-icon="sparkles" data-size="15"></span> Make recall cards with AI</button><button class="btn" type="button" id="aiQuiz" title="The AI researches any topic and writes fresh quiz questions"> AI quiz on a topic</button>${kitTasks.length ? `<select class="select" id="kitImport" style="max-width:250px"><option value="">Import a task study kit…</option>${kitTasks.map(t => `<option value="${H(t.id)}">${H(t.title)}</option>`).join('')}</select><button class="btn" type="button" id="importKit">Import cards</button>` : ''}</div>
          </form>
        </div>
        <div class="card">
          <div class="card-title"><span><span data-icon="calendar-days" data-size="15"></span>Today’s planned sessions</span><span class="small muted">${sessions.filter(e => e.session.done).length}/${sessions.length} done</span></div>
          <div id="studySessions"></div>
        </div>
      </div>
      <div class="grid grid-2" style="margin-bottom:16px">
        <div class="card">
          <div class="card-title"><span><span data-icon="circle-check" data-size="15"></span>Ready to start?</span><span class="small muted" id="essCount"></span></div>
          <div id="essList"></div>
          <button class="btn btn-sm btn-ghost" id="essReset" type="button"><span data-icon="rotate-ccw" data-size="15"></span> Reset checklist</button>
        </div>
        <div class="card">
          <div class="card-title"><span><span data-icon="lightbulb" data-size="15"></span>Small study tips</span></div>
          <div class="study-tips">
            <div class="review-sect"><strong>Try to remember first</strong><div class="small muted">Close your notes and say what you know.</div></div>
            <div class="review-sect"><strong>Take a short break</strong><div class="small muted">Stand up, stretch, and rest your eyes.</div></div>
            <div class="review-sect"><strong>Write down questions</strong><div class="small muted">A question is a great next step when you feel stuck.</div></div>
          </div>
        </div>
      </div>
      <div class="card">
        <div class="card-title"><span><span data-icon="book-open" data-size="15"></span>Your study library</span><span class="small muted">${allCards.length} cards · schedules update after each review</span></div>
        <div id="cardLibrary"></div>
      </div>`;

    const reviewDue = host.querySelector('#reviewDue');
    if (reviewDue) reviewDue.addEventListener('click', () => startReview(false));
    const practiceAll = host.querySelector('#practiceAll');
    if (practiceAll) practiceAll.addEventListener('click', () => startReview(true));
    const musicToggle = host.querySelector('#studyMusicToggle');
    host.querySelector('#studyAskAI').addEventListener('click', () => { if (global.Assistant) Assistant.open('Help me choose a study topic'); });
    host.querySelector('#studyVoice').addEventListener('click', () => { if (global.Voice) Voice.open(); });
    if (musicToggle) musicToggle.addEventListener('click', () => {
      if (global.Music) Music.toggle();
    });
    const show = host.querySelector('#showAnswer');
    if (show) show.addEventListener('click', () => { reviewState.revealed = true; if (global.Music) Music.sfx('tap'); render(host); const ans = host.querySelector('#reviewAnswer'); if (ans) ans.focus(); const firstRate = host.querySelector('[data-rate]'); if (firstRate) firstRate.focus(); });
    host.querySelectorAll('[data-rate]').forEach(btn => btn.addEventListener('click', () => {
      if (global.Music) Music.sfx(['good', 'easy'].includes(btn.dataset.rate) ? 'card-good' : 'card-try');
      rateCard(btn.dataset.rate);
    }));
    if (reviewState && reviewState.revealed) {
      const firstRate = host.querySelector('[data-rate]');
      if (firstRate && document.activeElement !== firstRate && !host.contains(document.activeElement)) firstRate.focus();
    }
    if (reviewKeys) { document.removeEventListener('keydown', reviewKeys); reviewKeys = null; }
    if (reviewState) {
      reviewKeys = (e) => {
        const order = { 1: 'again', 2: 'hard', 3: 'good', 4: 'easy' };
        const rate = order[e.key];
        if (rate && reviewState && reviewState.revealed && document.getElementById('reviewCard')) {
          if (global.Music) Music.sfx(['good', 'easy'].includes(rate) ? 'card-good' : 'card-try');
          rateCard(rate);
        }
      };
      document.addEventListener('keydown', reviewKeys);
    }
    const stop = host.querySelector('#stopReview');
    if (stop) stop.addEventListener('click', () => { reviewState = null; roundSummary = null; render(host); });
    const roundDone = host.querySelector('#roundDone');
    if (roundDone) roundDone.addEventListener('click', () => { roundSummary = null; render(host); });
    host.querySelectorAll('[data-round-delete]').forEach(btn => btn.addEventListener('click', () => {
      const id = btn.dataset.roundDelete;
      saveCards(cards().filter(c => c.id !== id));
      if (roundSummary) roundSummary.ids = roundSummary.ids.filter(x => x !== id);
      UI.toast('info', 'Card deleted', 'It won\u2019t show up in future rounds.');
    }));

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
    if (!sessions.length) sesHost.innerHTML = '<div class="empty"><span class="empty-icon" data-icon="sprout" data-size="22"></span>No sessions planned for today. You can start with a short review above.</div>';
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
      row.innerHTML = '<input type="checkbox"' + (essentials[item.id] ? ' checked' : '') + '><span aria-hidden="true"><span data-icon="' + H(item.icon) + '" data-size="15"></span></span><span>' + H(item.label) + '</span>';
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

    /* ---------- AI flashcards ---------- */
    const aiBtn = host.querySelector('#aiFlashcards');
    if (aiBtn) aiBtn.addEventListener('click', () => openAIFlashcards(host));

    /* ---------- Quizzes ---------- */
    const aiQuizBtn = host.querySelector('#aiQuiz');
    if (aiQuizBtn) aiQuizBtn.addEventListener('click', () => openAIQuiz(host));

    const lib = host.querySelector('#cardLibrary');
    if (!allCards.length) lib.innerHTML = '<div class="empty"><span class="empty-icon" data-icon="brain" data-size="22"></span>Your library is empty. Add prompts for the ideas you want to remember, or import cards from a task study kit.</div>';
    else allCards.slice().sort((a, b) => a.dueDate.localeCompare(b.dueDate)).forEach(card => {
      const cls = subjects.find(c => c.id === card.classId);
      const row = document.createElement('div'); row.className = 'task-item';
      row.innerHTML = `<div class="task-main"><div class="task-title">${H(card.question)}</div><div class="task-meta"><span class="meta-txt">${cls ? `${H(cls.icon)} ${H(cls.name)} · ` : ''}${H(card.topic)}</span><span class="meta-txt">${card.dueDate <= today() ? 'Due now' : `Next review ${H(Utils.fmtDateSmart(card.dueDate))}`}</span></div></div><div class="task-actions"><button class="icon-btn" data-edit title="Edit card" aria-label="Edit card ${H(card.question.slice(0, 60))}"><span data-icon="pencil" data-size="15"></span></button><button class="icon-btn" data-delete title="Delete card" aria-label="Delete card ${H(card.question.slice(0, 60))}"><span data-icon="trash-2" data-size="15"></span></button></div>`;
      row.querySelector('[data-edit]').addEventListener('click', () => openCardEditor(card, host));
      row.querySelector('[data-delete]').addEventListener('click', () => { saveCards(cards().filter(c => c.id !== card.id)); UI.toast('info', 'Card removed', ''); });
      lib.appendChild(row);
    });
  }

  global.Views.study = { title: 'Study Studio', render, openAIFlashcards };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.Views.study;
})(typeof window !== 'undefined' ? window : globalThis);
