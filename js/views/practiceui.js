/* Momentum — Practice UI: the Practice card in Study Studio plus the three
   practice modes (flip cards, quiz, and speaking with Velocity). */
(function (global) {
  'use strict';

  const H = s => Utils.escapeHtml(s || '');
  const tick = (ms) => new Promise(r => setTimeout(r, ms));

  /* ---------- Card ---------- */
  function renderCard(host) {
    if (!host) return;
    const sets = Practice.sets();
    const v = Store.get().settings.velocity || {};
    const avatar = v.avatar || '\u26a1';
    const name = v.name || 'Velocity';

    host.innerHTML = `
      <div class="card" id="practiceCard" style="border-color:var(--accent)">
        <div class="card-title"><span><span data-icon="zap" data-size="15"></span>Practice mode</span><span class="small muted">${sets.length} set${sets.length === 1 ? '' : 's'}</span></div>
        <p class="muted small" style="margin-top:0">Build a word list from a short prompt or by pasting words \u2014 then practice three ways: flip cards, a quiz, or speaking with <strong>${H(name)}</strong> ${avatar}.</p>
        <div class="row-wrap"><button class="btn btn-primary" id="practiceNew"><span data-icon="sparkles" data-size="14"></span> New practice set</button></div>
        <div id="practiceSets"></div>
        <div class="row-wrap" style="margin-top:12px;align-items:center">
          <span class="small muted">Your coach:</span>
          <span id="practiceAvatars" class="avatar-row">${Storage.VELOCITY_AVATARS.map(a =>
            `<button type="button" class="avatar-chip ${a === avatar ? 'avatar-on' : ''}" data-a="${a}" title="Choose ${H(name)}'s look">${a}</button>`).join('')}</span>
          <input class="input" id="practiceName" value="${H(name)}" maxlength="30" style="width:150px" title="Coach name" aria-label="Coach name">
        </div>
      </div>`;

    host.querySelector('#practiceNew').addEventListener('click', () => openGenerator());
    host.querySelector('#practiceAvatars').addEventListener('click', e => {
      const b = e.target.closest('[data-a]');
      if (!b) return;
      Store.updateSettings({ velocity: { ...(Store.get().settings.velocity || {}), avatar: b.dataset.a } });
      renderCard(host);
    });
    host.querySelector('#practiceName').addEventListener('change', e => {
      const nm = e.target.value.trim().slice(0, 30) || 'Velocity';
      Store.updateSettings({ velocity: { ...(Store.get().settings.velocity || {}), name: nm } });
      renderCard(host);
    });

    const list = host.querySelector('#practiceSets');
    if (!sets.length) {
      list.innerHTML = '<div class="empty"><span class="empty-icon" data-icon="target" data-size="22"></span>No practice sets yet. Paste a word list, or just type a topic like \u201c10 science words about cells\u201d and let the AI build one.</div>';
      return;
    }
    sets.forEach(set => {
      const row = document.createElement('div');
      row.className = 'task-item';
      row.innerHTML = `
        <div class="task-main">
          <div class="task-title">${H(set.title)}</div>
          <div class="task-meta"><span class="meta-txt">${set.words.length} word${set.words.length === 1 ? '' : 's'}</span></div>
        </div>
        <div class="task-actions">
          <button class="btn btn-sm" data-mode="flip" title="Flip through word cards">\ud83c\udccf Flip</button>
          <button class="btn btn-sm" data-mode="quiz" title="Multiple-choice quiz"><span data-icon="target" data-size="14"></span> Quiz</button>
          <button class="btn btn-sm btn-primary" data-mode="speak" title="Speak with ${H(name)}"><span data-icon="mic" data-size="14"></span> Speak</button>
          <button class="icon-btn" data-mode="delete" title="Delete set"><span data-icon="trash-2" data-size="14"></span></button>
        </div>`;
      row.querySelector('[data-mode="flip"]').addEventListener('click', () => openFlip(set));
      row.querySelector('[data-mode="quiz"]').addEventListener('click', () => openQuiz(set));
      row.querySelector('[data-mode="speak"]').addEventListener('click', () => openSpeaking(set));
      row.querySelector('[data-mode="delete"]').addEventListener('click', async () => {
        const ok = await UI.confirmDialog({
          title: 'Delete practice set?',
          message: `\u201c${set.title}\u201d and its ${set.words.length} words will be removed. This cannot be undone.`,
          confirmLabel: 'Delete', danger: true
        });
        if (ok) { Practice.deleteSet(set.id); UI.toast('info', 'Practice set deleted', ''); }
      });
      list.appendChild(row);
    });
  }

  /* ---------- Generator ---------- */
  function openGenerator() {
    const state = Store.get();
    const classOptions = state.classes.map(c => {
      const src = state.tasks.filter(t => t.classId === c.id).map(t => [t.title, t.description, t.notes].filter(Boolean).join('\n')).join('\n');
      return src.trim() ? `<option value="class:${H(c.id)}">${H(c.icon)} ${H(c.name)} \u2014 from my assignments</option>` : '';
    }).join('');
    const body = document.createElement('div');
    body.innerHTML = `
      <div class="field"><label>Set name</label><input class="input" id="pgTitle" placeholder="e.g. Science chapter 3 words" maxlength="120"></div>
      <div class="field"><label>Start from</label>
        <select class="select" id="pgSource">
          <option value="paste">My own words (paste below)</option>
          <option value="prompt">A short prompt \u2014 the AI invents the list</option>
          ${classOptions}
        </select>
      </div>
      <div class="field" id="pgPasteWrap"><label>Paste your words (one per line \u2014 \u201cserene - calm\u201d works too)</label>
        <textarea class="input" id="pgPaste" rows="7" placeholder="serene - calm and peaceful\ndiligent\ntimid = shy, not confident"></textarea></div>
      <div class="field" id="pgPromptWrap" style="display:none"><label>What should the list be about?</label>
        <input class="input" id="pgPrompt" placeholder="e.g. 10 words from The Giver chapters 1-4" maxlength="300"></div>
      <div class="field" id="pgCountWrap" style="display:none"><label>How many words?</label>
        <select class="select" id="pgCount"><option>5</option><option selected>10</option><option>15</option><option>20</option></select></div>
      <div id="pgResult"></div>
      <div class="small muted" style="margin-top:8px">Tip: you can paste a list you already have, or write a prompt and let the AI make words + meanings for you.</div>`;

    const sel = body.querySelector('#pgSource');
    const sync = () => {
      const mode = sel.value;
      body.querySelector('#pgPasteWrap').style.display = mode === 'paste' ? '' : 'none';
      body.querySelector('#pgPromptWrap').style.display = mode === 'prompt' ? '' : 'none';
      body.querySelector('#pgCountWrap').style.display = mode === 'prompt' ? '' : 'none';
    };
    sel.addEventListener('change', sync);

    const backdrop = UI.openModal({
      title: 'New practice set',
      large: true,
      body,
      buttons: [
        { label: 'Cancel', class: 'btn-ghost', onClick: () => UI.closeModal() },
        {
          label: 'Generate', class: 'btn-primary',
          onClick: () => {
            const result = body.querySelector('#pgResult');
            const title = body.querySelector('#pgTitle').value.trim() || 'My practice set';
            if (sel.value === 'paste') {
              const words = Practice.parseWordList(body.querySelector('#pgPaste').value);
              if (words.length < 3) {
                result.innerHTML = '<div class="form-error">Add at least 3 words, one per line. \u201cserene - calm\u201d style lines save the meaning too.</div>';
                return false;
              }
              preview(words, title, null, 'from your list');
              return false;
            }
            let source, classId = null;
            if (sel.value === 'prompt') {
              source = body.querySelector('#pgPrompt').value.trim();
              if (!source) { result.innerHTML = '<div class="form-error">Write a short prompt first, like \u201c10 words from The Giver\u201d.</div>'; return false; }
            } else {
              classId = sel.value.slice(6);
              const cls = state.classes.find(c => c.id === classId);
              source = 'Make a vocabulary practice list for my ' + (cls ? cls.name : 'class') + ' class. My assignments mention:\n\n' +
                state.tasks.filter(t => t.classId === classId).map(t => [t.title, t.description, t.notes].filter(Boolean).join('\n')).join('\n');
            }
            const count = Number(body.querySelector('#pgCount').value) || 10;
            result.innerHTML = '<div class="muted"><span data-icon="hourglass" data-size="13"></span> Thinking\u2026</div>';
            Assistant.raw(Practice.aiWordsPrompt(source, count))
              .then(reply => {
                const words = Practice.parseAiWords(reply, count);
                preview(words, title, classId, 'with AI');
              })
              .catch(() => {
                if (sel.value === 'prompt') {
                  result.innerHTML = '<div class="form-error">The AI couldn\\u2019t build a list right now. Try again in a minute, or switch to \u201cMy own words\u201d and paste a list \u2014 that always works.</div>';
                } else {
                  const words = Practice.parseWordList(source).slice(0, count);
                  if (words.length >= 3) preview(words, title, classId, 'built-in from your assignments');
                  else result.innerHTML = '<div class="form-error">The AI couldn\\u2019t reach a list from those assignments. Try a prompt like \u201c10 words about cells\u201d instead.</div>';
                }
              });
            return false;
          }
        }
      ]
    });

    function preview(words, title, classId, how) {
      const result = body.querySelector('#pgResult');
      result.innerHTML = `<p class="muted small" style="margin:0 0 6px">Made ${words.length} words (${how}). Uncheck any you don't want:</p>
        <div class="fc-preview">${words.map((w, i) => `<label class="check-row fc-pair"><input type="checkbox" checked data-i="${i}"><span><strong>${H(w.word)}</strong>${w.meaning ? `<br><span class="muted small">${H(w.meaning)}</span>` : ''}</span></label>`).join('')}</div>
        <div class="small muted" style="margin-top:6px">Now press the green button below to save the set.</div>`;
      const genBtn = [...backdrop.querySelectorAll('.modal-foot .btn')].find(b => b.textContent === 'Generate');
      if (genBtn) genBtn.textContent = 'Save this practice set';
      genBtn.onclick = () => {
        const chosen = [...body.querySelectorAll('#pgResult input:checked')].map(x => words[Number(x.dataset.i)]).filter(Boolean);
        if (!chosen.length) { UI.toast('info', 'Nothing selected', 'Check at least one word first.'); return false; }
        Practice.saveSet({ id: Utils.uid('pset'), title, classId, words: chosen, createdAt: new Date().toISOString() });
        UI.toast('success', chosen.length + '-word practice set saved', 'Flip, quiz, or speak \u2014 pick a mode in the Practice card.');
        UI.closeModal();
        return false;
      };
    }
  }

  /* ---------- Flip cards ---------- */
  function openFlip(set) {
    const words = set.words.slice().sort(() => Math.random() - 0.5);
    let idx = 0, flipped = false;
    const body = document.createElement('div');
    body.innerHTML = `<div class="small muted" id="flipProg"></div>
      <div id="flipCard" class="flip-card" tabindex="0" role="button" aria-label="Flip card"></div>
      <div class="row-wrap" style="justify-content:center;margin-top:14px">
        <button class="btn" id="flipPrev">\u2039 Back</button>
        <button class="btn btn-primary" id="flipShow">Flip</button>
        <button class="btn" id="flipNext">Next \u203a</button>
      </div>
      <div class="small muted" style="text-align:center;margin-top:8px">Try to say the meaning out loud before you flip.</div>`;

    function draw() {
      if (idx >= words.length) idx = 0;
      if (idx < 0) idx = words.length - 1;
      const w = words[idx];
      body.querySelector('#flipProg').textContent = `Word ${idx + 1} of ${words.length}`;
      body.querySelector('#flipCard').innerHTML = flipped
        ? `<div class="flip-word">${H(w.word)}</div><div class="flip-meaning">${H(w.meaning) || '<span class="muted">No meaning saved for this one.</span>'}</div>`
        : `<div class="flip-word" style="font-size:34px">${H(w.word)}</div><div class="small muted">tap Flip or press the card</div>`;
    }
    const doFlip = () => { flipped = !flipped; draw(); };
    body.querySelector('#flipShow').addEventListener('click', doFlip);
    body.querySelector('#flipCard').addEventListener('click', doFlip);
    body.querySelector('#flipNext').addEventListener('click', () => { idx++; flipped = false; draw(); });
    body.querySelector('#flipPrev').addEventListener('click', () => { idx--; flipped = false; draw(); });
    draw();
    UI.openModal({ title: '' + set.title, large: true, body, buttons: [{ label: 'Done', class: 'btn-primary', onClick: () => UI.closeModal() }] });
  }

  /* ---------- Quiz mode ---------- */
  function openQuiz(set) {
    const qs = Practice.buildQuiz(set, 8);
    if (!qs.length) { UI.toast('info', 'Need a few more words', 'Quiz mode needs at least 3 words with meanings.'); return; }
    let idx = 0, correct = 0, missed = [];
    const body = document.createElement('div');
    body.innerHTML = `<div class="small muted" id="pqProg"></div><div style="font-size:19px;font-weight:700;margin:10px 0" id="pqQ"></div><div class="stack" id="pqChoices" style="gap:8px"></div><div id="pqFeedback" class="small" style="margin-top:10px"></div>`;

    function draw() {
      if (idx >= qs.length) {
        body.querySelector('#pqProg').textContent = 'Done!';
        body.querySelector('#pqQ').textContent = `You got ${correct} of ${qs.length} right! \ud83c\udf89`;
        body.querySelector('#pqChoices').innerHTML = '';
        body.querySelector('#pqFeedback').innerHTML = missed.length
          ? 'Worth another look: ' + missed.map(w => '\u201c' + H(w) + '\u201d').join(', ')
          : 'Perfect score \u2014 you know these words. \u2728';
        return;
      }
      const cur = qs[idx];
      body.querySelector('#pqProg').textContent = `Question ${idx + 1} of ${qs.length} \u00b7 ${correct} correct`;
      body.querySelector('#pqQ').textContent = cur.prompt;
      body.querySelector('#pqFeedback').textContent = '';
      const ch = body.querySelector('#pqChoices');
      ch.innerHTML = '';
      cur.choices.forEach(choice => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn quiz-choice';
        b.textContent = choice.length > 90 ? choice.slice(0, 90) + '\u2026' : choice;
        b.addEventListener('click', () => {
          const right = choice === cur.answer;
          if (right) correct++; else missed.push(cur.answer);
          b.style.borderColor = right ? 'var(--green)' : 'var(--red)';
          body.querySelector('#pqFeedback').textContent = right ? 'Correct!' : 'It was: ' + cur.answer;
          ch.querySelectorAll('button').forEach(x => { x.disabled = true; });
          setTimeout(() => { idx++; draw(); }, right ? 700 : 1600);
        });
        ch.appendChild(b);
      });
    }
    draw();
    UI.openModal({ title: '' + set.title, large: true, body, buttons: [{ label: 'Close', class: 'btn-primary', onClick: () => UI.closeModal() }] });
  }

  /* ---------- Speaking mode with Velocity ---------- */
  function speechSupported() {
    return typeof global.window !== 'undefined' && !!(global.window.SpeechRecognition || global.window.webkitSpeechRecognition);
  }

  function openSpeaking(set) {
    const words = set.words.slice();
    let idx = 0, score = 0, attempts = 0, busy = false, done = false;
    const results = [];
    const transcript = [];
    const coach = { name: Practice.velocityName(), avatar: Practice.velocityAvatar() };
    const canListen = speechSupported();
    let recognizing = false, rec = null;
    const canTalk = typeof global.speechSynthesis !== 'undefined' && typeof global.SpeechSynthesisUtterance !== 'undefined';
    let voiceOn = canTalk;

    function speak(text) {
      if (!voiceOn || !canTalk || !text) return;
      try {
        global.speechSynthesis.cancel();
        const u = new global.SpeechSynthesisUtterance(String(text).replace(/\u{1F4A1}/gu, '').slice(0, 300));
        u.rate = 0.95;
        u.pitch = 1.05;
        global.speechSynthesis.speak(u);
      } catch (e) { /* speech is best-effort */ }
    }
    function coachSay(text) {
      transcript.push({ who: 'ai', text });
      renderTranscript();
      speak(text);
    }

    const body = document.createElement('div');
    body.innerHTML = `
      <div class="v-head">
        <span class="v-avatar-big" id="vAvatar">${coach.avatar}</span>
        <div class="grow">
          <div class="v-name">${H(coach.name)}</div>
          <div class="small muted" id="vProg"></div>
        </div>
        <span class="v-score" id="vScore"></span>
        ${canTalk ? '<button class="icon-btn" id="vVoice" title="Turn Velocity\u2019s voice on or off"><span data-icon="volume-2" data-size="14"></span></button>' : ''}
      </div>
      <div class="v-transcript" id="vTranscript" aria-live="polite"></div>
      <div class="row-wrap" style="margin-top:10px">
        ${canListen ? '<button class="btn btn-primary" id="vMic"><span data-icon="mic" data-size="14"></span> Speak</button>' : ''}
        <input class="input grow" id="vType" placeholder="${canListen ? '\u2026or type your sentence here' : 'Type your sentence here'}" maxlength="400">
        <button class="btn" id="vSend">Send</button>
      </div>
      ${canListen ? '' : `<div class="small muted" style="margin-top:6px">Your browser can\u2019t listen (that\u2019s Chrome/Edge/Safari magic) \u2014 typing works exactly the same.</div>`}
      <div id="vDone"></div>`;

    function renderTranscript() {
      const t = body.querySelector('#vTranscript');
      t.innerHTML = transcript.map(m => `<div class="v-bubble ${m.who === 'me' ? 'v-me' : 'v-ai'}"><span class="v-who">${m.who === 'me' ? '\ud83e\uddd1 You' : H(coach.avatar) + ' ' + H(coach.name)}</span>${H(m.text)}</div>`).join('');
      t.scrollTop = t.scrollHeight;
      body.querySelector('#vScore').textContent = transcript.some(m => m.who === 'me') ? `${score}/${results.length || Math.min(idx + 1, words.length)}` : '';
    }
    function setProg() {
      body.querySelector('#vProg').textContent = idx >= words.length ? 'Session complete' : `Word ${idx + 1} of ${words.length} \u00b7 say the word in a sentence`;
    }
    function askWord() {
      const w = words[idx];
      setProg();
      coachSay(Practice.questionFor(w, idx));
    }
    function advance() {
      idx++; attempts = 0;
      if (idx >= words.length) { finish(); return; }
      askWord();
    }
    function finish() {
      done = true;
      body.querySelector('#vMic') && (body.querySelector('#vMic').disabled = true);
      const sendBtn = body.querySelector('#vSend'); if (sendBtn) sendBtn.disabled = true;
      const typeBox = body.querySelector('#vType'); if (typeBox) typeBox.disabled = true;
      body.querySelector('#vProg').textContent = 'Session complete';
      body.querySelector('#vDone').innerHTML = `
        <div class="card" style="margin-top:12px;border-color:var(--accent)">
          <div class="card-title"><span><span data-icon="graduation-cap" data-size="15"></span>How you did</span></div>
          <div style="font-size:22px;font-weight:700;margin-bottom:8px">${score} of ${words.length} used correctly</div>
          ${words.map((w, i) => {
            const r = results.find(x => x.wordId === w.id);
            const mark = r ? (r.verdict === 'correct' ? '<span data-icon="circle-check" data-size="13"></span>' : '<span data-icon="rotate-ccw" data-size="13"></span>') : '<span data-icon="hourglass" data-size="13"></span>';
            return `<div class="small" style="padding:3px 0">${mark} <strong>${H(w.word)}</strong>${r && r.verdict !== 'correct' && w.meaning ? ` \u2014 <span class="muted">${H(w.meaning)}</span>` : ''}</div>`;
          }).join('')}
          <div class="small muted" style="margin-top:8px">Try the quiz mode to lock in the tricky ones.</div>
        </div>`;
    }

    async function handleAnswer(text) {
      const said = String(text || '').trim();
      if (!said || busy || done) return;
      busy = true;
      const mic = body.querySelector('#vMic');
      transcript.push({ who: 'me', text: said });
      renderTranscript();
      transcript.push({ who: 'ai', text: '\ud83d\udc42 Listening\u2026' });
      renderTranscript();
      const w = words[idx];
      let verdict;
      if (!Practice.isFullSentence(said)) {
        /* a bare word or a too-short answer: coach locally, no AI call needed */
        verdict = Practice.localCheck(w.word, said, w.meaning);
      } else if (global.Assistant && Assistant.raw) {
        try {
          const reply = await Assistant.raw(Practice.velocityPrompt(w.word, w.meaning, said, transcript.slice(0, -1)));
          verdict = Practice.parseVelocityVerdict(reply);
        } catch (e) { verdict = null; }
      }
      if (!verdict) verdict = Practice.localCheck(w.word, said, w.meaning);
      transcript.pop(); /* remove the Listening placeholder */
      const tips = (verdict.tips || []).filter(Boolean);
      const msg = (verdict.feedback || (verdict.verdict === 'correct' ? 'You used it correctly!' : 'Try again!')) + (tips.length ? '\n' + tips.map(t => '\ud83d\udca1 ' + t).join('\n') : '');
      coachSay(msg);
      if (verdict.verdict === 'correct') {
        score++;
        results.push({ wordId: w.id, verdict: 'correct' });
        setTimeout(() => { if (!done) { busy = false; advance(); } }, 1300);
      } else {
        attempts++;
        if (attempts >= 2) {
          results.push({ wordId: w.id, verdict: 'try_again' });
          if (w.meaning) coachSay('No worries \u2014 \u201c' + w.word + '\u201d means: ' + w.meaning + ' We\u2019ll come back to it.');
          else coachSay('No worries \u2014 on to the next word!');
          setTimeout(() => { if (!done) { busy = false; advance(); } }, 1800);
        } else {
          busy = false;
        }
      }
    }

    function wireMic() {
      if (!canListen) return;
      const micBtn = body.querySelector('#vMic');
      const SR = global.window.SpeechRecognition || global.window.webkitSpeechRecognition;
      micBtn.addEventListener('click', async () => {
        if (busy || done) return;
        if (recognizing) { try { rec.stop(); } catch (e) {} return; }
        micBtn.disabled = true;
        /* ask for microphone permission explicitly so the browser prompts reliably */
        try {
          if (global.navigator && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            stream.getTracks().forEach(t => t.stop());
          }
        } catch (e) {
          micBtn.disabled = false;
          UI.toast('warning', 'Microphone blocked', 'Allow microphone access for this site (padlock icon in the address bar), then try again \u2014 or type your sentence instead.');
          return;
        }
        try {
          rec = new SR();
          rec.lang = 'en-US';
          rec.interimResults = false;
          rec.maxAlternatives = 1;
          recognizing = true;
          micBtn.classList.add('v-listening');
          micBtn.textContent = 'Listening\u2026 (tap to stop)';
          rec.onresult = ev => {
            const said = ev.results && ev.results[0] && ev.results[0][0] && ev.results[0][0].transcript;
            if (said) handleAnswer(said);
          };
          rec.onerror = ev => {
            const code = ev && ev.error;
            if (code === 'not-allowed' || code === 'service-not-allowed') UI.toast('warning', 'Microphone blocked', 'Allow microphone access for this site (padlock icon in the address bar), or type your sentence instead.');
            else if (code === 'no-speech') UI.toast('info', 'I didn\u2019t hear anything', 'Tap Speak and try again, or type your sentence.');
            else if (code === 'audio-capture') UI.toast('warning', 'No microphone found', 'Plug in a microphone, or type your sentence instead.');
            else if (code === 'network') UI.toast('warning', 'Speech service unreachable', 'Speech recognition needs internet. Type your sentence instead \u2014 it works the same.');
            else UI.toast('warning', 'Could not hear you', 'Check the microphone, or type your sentence instead.');
          };
          rec.onend = () => {
            recognizing = false;
            micBtn.classList.remove('v-listening');
            micBtn.disabled = false;
            micBtn.innerHTML = '<span data-icon="mic" data-size="13"></span> Speak';
  if (global.Icon) global.Icon.hydrate(micBtn);
          };
          rec.start();
        } catch (e) {
          recognizing = false;
          micBtn.classList.remove('v-listening');
          micBtn.disabled = false;
          micBtn.innerHTML = '<span data-icon="mic" data-size="13"></span> Speak';
  if (global.Icon) global.Icon.hydrate(micBtn);
          UI.toast('warning', 'Microphone unavailable', 'Type your sentence instead \u2014 it works the same.');
        }
      });
    }

    const vBtn = body.querySelector('#vVoice');
    if (vBtn) vBtn.addEventListener('click', () => {
      voiceOn = !voiceOn;
      vBtn.innerHTML = global.Icon ? global.Icon.svg(voiceOn ? 'volume-2' : 'volume-x', 14) : '';
  if (global.Icon) global.Icon.hydrate(vBtn);
      if (!voiceOn && canTalk) { try { global.speechSynthesis.cancel(); } catch (e) {} }
      else if (voiceOn) speak('Voice on! Let\u2019s keep going.');
    });

    wireMic();
    body.querySelector('#vSend').addEventListener('click', () => {
      const box = body.querySelector('#vType');
      handleAnswer(box.value);
      box.value = '';
    });
    body.querySelector('#vType').addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        const box = body.querySelector('#vType');
        handleAnswer(box.value);
        box.value = '';
      }
    });

    askWord();
    UI.openModal({
      title: 'Speak with ' + coach.name,
      large: true,
      body,
      buttons: [{ label: 'End session', class: 'btn-primary', onClick: () => { done = true; if (rec) { try { rec.stop(); } catch (e) {} } if (canTalk) { try { global.speechSynthesis.cancel(); } catch (e) {} } UI.closeModal(); } }]
    });
  }

  global.PracticeUI = { renderCard, openGenerator, openFlip, openQuiz, openSpeaking };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.PracticeUI;
})(typeof window !== 'undefined' ? window : globalThis);
