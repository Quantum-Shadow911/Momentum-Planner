/* Momentum — planner shortcuts plus real Groq chat through the Vercel API. */
(function (global) {
  'use strict';

  const messages = [];
  const remoteHistory = [];
  let waitingFor = null;
  const H = value => Utils.escapeHtml(String(value == null ? '' : value));
  const CHAT_API = (typeof location !== 'undefined' && /\.vercel\.app$/.test(location.hostname || ''))
    ? '/api/chat'
    : 'https://momentum-planner-neon.vercel.app/api/chat';

  async function callGroq(chatMessages, opts) {
    /* v2.12.0: accept a plain string as a single user message. Before this, a
       string was sent as-is and the server rejected it with 400, which made
       the dashboard briefing silently fall back to offline every time. */
    if (typeof chatMessages === 'string') {
      chatMessages = [{ role: 'user', content: chatMessages.slice(0, 1800) }];
    }
    const payload = { messages: chatMessages };
    /* v2.15.2: structured study requests (quiz/flashcards) need a bigger reply
       budget than the server default, or the JSON gets cut off mid-array. */
    if (opts && Number.isFinite(opts.maxTokens)) payload.maxTokens = Math.min(Math.max(Math.round(opts.maxTokens), 200), 2500);
    if (opts && typeof opts.image === 'string') payload.image = opts.image;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), opts && opts.image ? 45000 : 25000);
    try {
      const response = await fetch(CHAT_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const error = new Error(data.error || 'The AI request did not work.');
        error.status = response.status;
        throw error;
      }
      if (!data.reply || typeof data.reply !== 'string') throw new Error('The AI returned an empty reply.');
      return data.reply.trim();
    } finally {
      clearTimeout(timeout);
    }
  }

  function aiErrorText(error) {
    if (error && error.status === 503) return 'The AI isn\u2019t connected yet. Add GROQ_API_KEY or OPENAI_API_KEY in Vercel under Settings \u2192 Environment Variables, then redeploy.';
    if (error && error.status === 404) return 'The AI chat server isn\u2019t on this Vercel version yet. The planner update still needs to be added to GitHub.';
    if (error && error.status === 429) return 'That\u2019s a lot of questions at once. Wait a minute, then try again.';
    return 'I couldn\u2019t reach the AI just now. Check that Vercel says Ready, then try again.';
  }

  let spokenNextAI = false;

  async function answerWithGroq(text) {
    const last = { role: 'assistant', text: '', busy: true };
    messages.push(last);
    renderTranscript();
    try {
      const spoken = spokenNextAI;
      spokenNextAI = false;
      const spokenSuffix = spoken ? '\n\n(This reply will be read aloud to a student. Answer in at most two short sentences and under 40 words, in plain spoken language. No emojis, no symbols, no lists, no markdown.)' : '';
      const turn = { role: 'user', content: text + spokenSuffix };
      const reply = await callGroq([...remoteHistory.slice(-10), turn]);
      remoteHistory.push(turn, { role: 'assistant', content: reply });
      last.text = reply;
    } catch (error) {
      last.text = aiErrorText(error);
    }
    last.busy = false;
    renderTranscript();
  }

  function dayInfo() {
    const state = Store.get();
    const today = Utils.todayStr();
    const due = Priority.allOn(state, today).filter(task => task.status !== 'completed');
    const done = state.tasks.filter(task => task.status === 'completed' && task.completedAt && task.completedAt.slice(0, 10) === today).length;
    const overdue = Priority.overdueTasks(state);
    const sessions = Priority.sessionsOn(state, today).length;
    const events = state.events.filter(event => event.date === today && event.kind !== 'key-date').length;
    const classDay = Utils.parseDate(today).getDay();
    const classes = state.classes.filter(item => item.slots.some(slot => slot.day === classDay)).length;
    const reviews = (state.settings.studyCards || []).filter(card => card.dueDate <= today && card.lastReviewed !== today).length;
    const next = due.slice().sort(Priority.byDue)[0] || Priority.recommended(state)?.task || null;
    let summary;
    if (due.length) summary = `You have ${due.length} open task${due.length === 1 ? '' : 's'} due today. Start with “${next ? next.title : due[0].title}.”`;
    else if (overdue.length) summary = `Nothing is due today, and ${overdue.length} task${overdue.length === 1 ? ' is' : 's are'} past due. You can pick one small task to reschedule.`;
    else summary = 'Your list is clear for today. Check what is coming up this week or take a well-earned break.';
    summary += ` You’ve finished ${done} task${done === 1 ? '' : 's'} today`;
    if (reviews) summary += `, and ${reviews} study card${reviews === 1 ? ' is' : 's are'} ready to review`;
    if (classes) summary += `. You have ${classes} class${classes === 1 ? '' : 'es'} on your schedule`;
    if (sessions) summary += `${classes ? ' and' : '.'} ${sessions} study session${sessions === 1 ? '' : 's'} planned`;
    if (events) summary += `${classes || sessions ? ' and' : '.'} ${events} event${events === 1 ? '' : 's'} today`;
    summary += '.';
    return { state, today, due, done, overdue, reviews, sessions, events, classes, next, summary };
  }

  function taskType(text) {
    const lower = text.toLowerCase();
    if (/\b(exam|test)\b/.test(lower)) return 'test';
    if (/\bquiz\b/.test(lower)) return 'quiz';
    if (/\bessay\b/.test(lower)) return 'essay';
    if (/\bproject\b/.test(lower)) return 'project';
    if (/\blab\b/.test(lower)) return 'lab';
    if (/\b(read|reading|chapter|pages)\b/.test(lower)) return 'reading';
    if (/\b(homework|worksheet|problem set)\b/.test(lower)) return 'homework';
    return 'general';
  }

  function commandBody(text, kind) {
    const patterns = {
      task: /^(?:(?:please|can you|could you)\s+)?(?:add|create|make)\s+(?:(?:a|an|new)\s+)?(?:task|to-?do|assignment|homework|reminder)\s*(?:(?:called|named|for|:|-)\s*)?/i,
      event: /^(?:(?:please|can you|could you)\s+)?(?:add|create|schedule|put)\s+(?:(?:a|an|new)\s+)?(?:club\s+meeting|event|practice|meeting|appointment)\s*(?:(?:called|named|for|:|-)\s*)?/i
    };
    let result = text.replace(patterns[kind], '');
    if (kind === 'task') result = result.replace(/^(?:remind me to|remind me about|i need to|i have to|put on my list)\s*/i, '');
    return result.trim();
  }

  function classCommand(text) {
    const match = /^(?:(?:please|can you|could you)\s+)?(?:add|create|make|set up)\s+(?:(?:a|an|new)\s+)?class(?:\s+(?:called|named|for))?\s*[:,-]?\s*(.*)$/i.exec(text.trim());
    if (!match) return null;
    let name = match[1].trim();
    const teacherMatch = /\b(?:with\s+)?(?:teacher|taught\s+by)\s+(.+?)(?=\s+(?:in\s+)?room\b|[,;]|$)/i.exec(name);
    const roomMatch = /\b(?:in\s+)?room\s+([a-z0-9-]+)\b/i.exec(name);
    const teacher = teacherMatch ? teacherMatch[1].trim() : '';
    const room = roomMatch ? roomMatch[1].trim() : '';
    if (teacherMatch) name = name.replace(teacherMatch[0], ' ');
    if (roomMatch) name = name.replace(roomMatch[0], ' ');
    name = name.replace(/\s+(?:and|with)\s*$/i, '').replace(/[,:;\s]+$/, '').trim();
    return { name, teacher, room };
  }

  function classIcon(name) {
    const n = name.toLowerCase();
    if (/math|algebra|geometry/.test(n)) return '➗';
    if (/science|biology|chemistry|physics/.test(n)) return '🧪';
    if (/english|reading|literature|writing/.test(n)) return '📖';
    if (/history|social studies|geography/.test(n)) return '🌍';
    if (/art|design/.test(n)) return '🎨';
    if (/music|band/.test(n)) return '🎵';
    return '📘';
  }

  function taskDraft(text) {
    const state = Store.get();
    let parsed = AI.parseTaskText(commandBody(text, 'task'), state);
    if (!parsed) return null;
    const cls = state.classes.find(item => item.id === parsed.classId);
    if (cls) {
      const escaped = cls.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      parsed.title = parsed.title.replace(new RegExp('\\s+for\\s+' + escaped + '\\b', 'i'), '').trim();
    }
    return {
      title: parsed.title || 'New task',
      dueDate: parsed.dueDate,
      time: parsed.time,
      priority: parsed.priority,
      estimateMin: parsed.estimateMin,
      classId: parsed.classId,
      assignmentType: taskType(text),
      status: 'not-started'
    };
  }

  function eventDraft(text) {
    const parsed = AI.parseTaskText(commandBody(text, 'event'), Store.get());
    if (!parsed || !parsed.dueDate) return { needsDate: true, title: parsed && parsed.title };
    return {
      title: parsed.title || 'New event', date: parsed.dueDate, time: parsed.time,
      kind: 'activity', icon: /practice/i.test(text) ? '⚽' : '⭐'
    };
  }

  function draftTask(text) {
    const fields = taskDraft(text);
    if (!fields || !fields.title.trim()) {
      waitingFor = 'task';
      messages.push({ role: 'assistant', text: 'What should the task be called? For example: “Add a task: read chapter 4 for science due Friday.”' });
      return;
    }
    messages.push({ role: 'assistant', text: 'Here’s a task draft. Check it, then add it or open the full editor.', draft: { type: 'task', fields } });
  }

  function draftClass(data) {
    if (!data.name) {
      waitingFor = 'class';
      messages.push({ role: 'assistant', text: 'What is the class or subject called? You can also include a teacher or room, like “Biology with teacher Ms. Lee in room 204.”' });
      return;
    }
    const existing = Store.get().classes.find(item => item.name.toLowerCase() === data.name.toLowerCase());
    if (existing) {
      messages.push({ role: 'assistant', text: `You already have a class called “${existing.name}.” You can add work to it from My classes.` });
      return;
    }
    const fields = { name: data.name, teacher: data.teacher || '', room: data.room || '', icon: classIcon(data.name), slots: [] };
    messages.push({ role: 'assistant', text: 'Here’s a class draft. You can add the meeting times later in My classes.', draft: { type: 'class', fields } });
  }

  function findTask(text) {
    const open = Store.get().tasks.filter(task => task.status !== 'completed');
    const query = text.toLowerCase().replace(/\b(break down|split|make steps for|steps for|plan steps for|my task|the task|assignment)\b/g, ' ').trim();
    const words = query.split(/[^a-z0-9]+/).filter(word => word.length > 2 && !['please', 'into', 'some', 'help', 'with'].includes(word));
    let best = null, score = 0;
    open.forEach(task => {
      const title = task.title.toLowerCase();
      const hits = words.filter(word => title.includes(word)).length;
      if (hits > score) { best = task; score = hits; }
    });
    return best || (Priority.recommended(Store.get()) || {}).task || open[0] || null;
  }

  async function breakTaskDown(text) {
    const task = findTask(text);
    if (!task) { messages.push({ role: 'assistant', text: 'I couldn’t find an open task to break into steps. Add a task first, then ask me to break it down.' }); return; }
    messages.push({ role: 'assistant', text: `Groq is making small steps for “${task.title}.” Check them before adding them to the task.`, busy: true });
    renderTranscript();
    try {
      const details = [
        `Task: ${String(task.title || 'School task').slice(0, 180)}`,
        task.assignmentType ? `Type: ${String(task.assignmentType).slice(0, 60)}` : '',
        task.dueDate ? `Due date: ${String(task.dueDate).slice(0, 30)}` : '',
        task.description ? `Details: ${String(task.description).slice(0, 600)}` : ''
      ].filter(Boolean).join('\n');
      const planText = await callGroq([{ role: 'user', content: `Make 3 to 6 short, realistic steps a middle-school student can follow to finish this task. Use one step per line, with no introduction.\n${details}` }]);
      const steps = planText.split('\n')
        .map(line => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim())
        .filter(line => line && line.length < 180)
        .slice(0, 6)
        .map(title => ({ title }));
      if (!steps.length) throw new Error('No steps returned.');
      const last = messages[messages.length - 1];
      last.busy = false;
      last.text = `Groq suggested these steps for “${task.title}.” Check them before adding them.`;
      last.steps = steps;
      last.draft = { type: 'subtasks', taskId: task.id, fields: { subtasks: last.steps.map(step => ({ id: Utils.uid('sub'), title: step.title, done: false })) } };
    } catch (error) {
      const last = messages[messages.length - 1];
      last.busy = false;
      last.text = aiErrorText(error);
    }
    renderTranscript();
  }

  function weeklySummary() {
    const state = Store.get();
    const today = Utils.todayStr();
    const due = Priority.upcoming(state, 7).filter(task => task.dueDate !== today);
    const overdue = Priority.overdueTasks(state);
    const assessments = Priority.upcoming(state, 14).filter(task => Priority.isAssessment(task));
    const titles = due.slice(0, 4).map(task => `• ${task.title} — ${Utils.fmtDateSmart(task.dueDate)}`).join('\n');
    let text = `For the next 7 days, you have ${due.length} upcoming task${due.length === 1 ? '' : 's'}, ${overdue.length} overdue, and ${assessments.length} tests or quizzes coming up in 2 weeks.`;
    if (titles) text += `\n${titles}`;
    text += '\nWant help making a plan for one of these? Ask me to break down a task.';
    return text;
  }

  function studySummary() {
    const state = Store.get();
    const open = state.tasks.filter(task => task.status !== 'completed');
    const tests = open.filter(task => Priority.isAssessment(task) && task.dueDate).sort(Priority.byDue);
    const next = tests[0] || (Priority.recommended(state) || {}).task;
    if (!next) return 'You don’t have an open assignment to study for yet. Add a task or review cards from your study library.';
    const deadline = next.dueDate ? ` It’s due ${Utils.fmtDateSmart(next.dueDate)}.` : '';
    return `A good place to start is “${next.title}.”${deadline} Try a 20-minute focus block, then ask me to break it into steps if it feels big.`;
  }

  /* ================= v2.16.0: assignments from a screenshot ================= */

  function parseScreenshotReply(text) {
    if (typeof text !== 'string') return [];
    const start = text.indexOf('[');
    const end = text.lastIndexOf(']');
    if (start === -1 || end <= start) return [];
    let arr;
    try { arr = JSON.parse(text.slice(start, end + 1)); } catch (_) { return []; }
    if (!Array.isArray(arr)) return [];
    const out = [];
    arr.forEach(item => {
      if (!item || typeof item !== 'object') return;
      const title = String(item.title || '').replace(/\s+/g, ' ').trim().slice(0, 200);
      if (!title) return;
      const due = /^\d{4}-\d{2}-\d{2}$/.test(String(item.due || '')) ? String(item.due) : null;
      out.push({
        title,
        className: String(item.className || '').trim().slice(0, 80),
        dueDate: due,
        missing: item.missing === true
      });
    });
    return out.slice(0, 12);
  }

  function matchClass(state, name) {
    const clean = String(name || '').trim().toLowerCase();
    if (!clean || !state.classes.length) return null;
    return state.classes.find(c => c.name.toLowerCase() === clean)
      || state.classes.find(c => c.name.toLowerCase().includes(clean) || clean.includes(c.name.toLowerCase()))
      || null;
  }

  function shrinkImage(dataUrl, maxEdge) {
    return new Promise(resolve => {
      try {
        const img = new window.Image();
        const giveUp = setTimeout(() => resolve(dataUrl), 1500);
        img.onload = () => {
          clearTimeout(giveUp);
          try {
            const scale = Math.min(1, maxEdge / Math.max(img.width || 1, img.height || 1));
            if (scale >= 1) { resolve(dataUrl); return; }
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(img.width * scale));
            canvas.height = Math.max(1, Math.round(img.height * scale));
            const ctx = canvas.getContext('2d');
            if (!ctx) { resolve(dataUrl); return; }
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const out = canvas.toDataURL('image/jpeg', 0.8);
            resolve(out && out.indexOf('data:image') === 0 ? out : dataUrl);
          } catch (_) { resolve(dataUrl); }
        };
        img.onerror = () => { clearTimeout(giveUp); resolve(dataUrl); };
        img.src = dataUrl;
      } catch (_) { resolve(dataUrl); }
    });
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      try {
        const reader = new window.FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('The file could not be read.'));
        reader.readAsDataURL(file);
      } catch (error) { reject(error); }
    });
  }

  /* v2.19.3: fuzzy duplicate detection for screenshot assignments. An
     assignment that is already in the planner is ignored, even when the
     screenshot's wording differs slightly or the date is missing. Titles are
     compared after normalization (case, punctuation, extra words); dates only
     break a match when both are known and more than a day apart (that's a new
     week's work, not a duplicate). */
  function normTitle(s) {
    return String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function tokenSet(s) {
    /* Numbers stay — "Worksheet 3" and "Worksheet 4" are different work. */
    return new Set(normTitle(s).split(' ').filter(Boolean));
  }
  function similarTitles(a, b) {
    const na = normTitle(a), nb = normTitle(b);
    if (!na || !nb) return false;
    if (na === nb) return true;
    if (na.length >= 8 && nb.length >= 8 && (na.indexOf(nb) !== -1 || nb.indexOf(na) !== -1)) return true;
    const A = tokenSet(a), B = tokenSet(b);
    if (!A.size || !B.size) return false;
    let inter = 0;
    A.forEach(w => { if (B.has(w)) inter++; });
    return (2 * inter) / (A.size + B.size) >= 0.7;
  }
  function withinOneDay(a, b) {
    if (!a || !b) return true; /* unknown on either side — don't discriminate */
    if (a === b) return true;
    if (typeof Utils !== 'undefined' && Utils.diffDays) {
      const raw = Utils.diffDays(a, b);
      if (raw == null || !isFinite(raw)) return false;
      return Math.abs(raw) <= 1;
    }
    return false;
  }
  function isDuplicateAssignment(state, title, dueDate, className) {
    const cls = matchClass(state, className);
    return (state.tasks || []).some(t => {
      if (!similarTitles(t.title, title)) return false;
      if (!withinOneDay(t.dueDate || null, dueDate || null)) return false;
      /* Same words but a genuinely different class is a different assignment. */
      if (cls && t.classId && t.classId !== cls.id) return false;
      return true;
    });
  }

  function openScreenshotPreview(items) {
    const state = Store.get();
    const body = document.createElement('div');
    body.innerHTML = `<p class="muted small" style="margin-top:0">Read from your screenshot. Untick anything that is wrong, fix dates or classes if needed, then add the rest.</p>`
      + items.map((d, i) => {
        const cls = matchClass(state, d.className);
        return `<div class="settings-row" style="align-items:flex-start">
          <input type="checkbox" class="shot-check" data-i="${i}" checked style="margin-top:8px" aria-label="Add ${H(d.title)}">
          <div class="grow">
            <input class="input" data-shot-title="${i}" value="${H(d.title)}" maxlength="200" aria-label="Assignment title">
            <div class="row" style="margin-top:6px">
              <input class="input" type="date" data-shot-date="${i}" value="${H(d.dueDate || '')}" aria-label="Due date" style="max-width:170px">
              <select class="input" data-shot-class="${i}" aria-label="Class" style="max-width:190px">
                <option value="">No class</option>
                ${state.classes.map(c => `<option value="${H(c.id)}"${cls && cls.id === c.id ? ' selected' : ''}>${H(c.icon)} ${H(c.name)}</option>`).join('')}
              </select>
              ${d.missing ? '<span class="badge badge-overdue">missing in Classroom</span>' : ''}
            </div>
          </div>
        </div>`;
      }).join('');
    UI.openModal({
      title: '\ud83d\udcf7 Assignments from your screenshot',
      body,
      buttons: [
        { label: 'Cancel', class: 'btn-ghost', onClick: () => UI.closeModal() },
        { label: 'Add to my list', class: 'btn-primary', onClick: () => {
            let n = 0, skipped = 0;
            const cur = Store.get();
            items.forEach((d, i) => {
              const check = body.querySelector('.shot-check[data-i="' + i + '"]');
              if (!check || !check.checked) return;
              const title = body.querySelector('[data-shot-title="' + i + '"]').value.trim();
              if (!title) return;
              const dueDate = body.querySelector('[data-shot-date="' + i + '"]').value || null;
              const classId = body.querySelector('[data-shot-class="' + i + '"]').value || null;
              /* v2.19.3: final check after edits — never save what is already in the planner. */
              const clsName = classId ? (cur.classes.find(c => c.id === classId) || {}).name || '' : (d.className || '');
              if (isDuplicateAssignment(cur, title, dueDate, clsName)) { skipped++; return; }
              Store.saveTask({
                title,
                dueDate,
                classId,
                assignmentType: 'homework',
                status: 'not-started'
              });
              n++;
            });
            UI.closeModal();
            if (n) {
              UI.toast('success', 'Added from screenshot', n + ' task' + (n === 1 ? '' : 's') + ' added to your to-do list.' + (skipped ? ' ' + skipped + ' already in your planner and skipped.' : ''));
            } else {
              UI.toast('info', 'Nothing added', skipped ? 'Everything selected is already in your planner.' : 'No assignments were selected.');
            }
          } }
      ]
    });
  }

  async function handleScreenshots(files) {
    const list = Array.from(files || []).slice(0, 5);
    if (!list.length) return;
    /* v2.17.0: explicit confirmation before a screenshot leaves the device. */
    if (typeof UI !== 'undefined' && UI.confirmDialog) {
      const conf = Store.get().settings.aiConfirmScreenshots;
      if (conf !== false) {
        const ok = await UI.confirmDialog({
          title: 'Send this screenshot to the AI?',
          message: 'The screenshot (and your request) will be uploaded to Velocity\u2019s external AI provider so it can read the assignments on it. This can be turned off in Settings \u2192 AI privacy.',
          confirmLabel: 'Send screenshot', danger: false
        });
        if (!ok) return;
      }
    }
    const many = list.length > 1;
    messages.push({ role: 'user', text: '\ud83d\udcf7 ' + (many ? list.length + ' screenshots' : (list[0].name || 'screenshot')) });
    const busy = { role: 'assistant', text: many ? 'Reading ' + list.length + ' screenshots\u2026' : 'Reading your screenshot\u2026', busy: true };
    messages.push(busy);
    renderTranscript();
    try {
      const state = Store.get();
      const classNames = state.classes.map(c => c.name).slice(0, 10).join(', ');
      const prompt = 'This is a screenshot of my Google Classroom. Today is ' + Utils.todayStr() + '. List every assignment visible that is not already turned in. Reply with ONLY a JSON array, no other text, each item exactly like {"title":"assignment title","className":"class name or empty","due":"YYYY-MM-DD or null","missing":true or false}. Resolve relative dates using today\u2019s date.'
        + (classNames ? ' My classes are: ' + classNames + '.' : '');
      let found = [];
      let lastError = null;
      for (const file of list) {
        try {
          const dataUrl = await readFileAsDataUrl(file);
          const shrunk = await shrinkImage(dataUrl, 1400);
          const reply = await callGroq([{ role: 'user', content: prompt }], { image: shrunk, maxTokens: 1500 });
          found = found.concat(parseScreenshotReply(reply));
        } catch (error) { lastError = error; }
      }
      if (!found.length && lastError) throw lastError;
      const seen = new Set();
      const fresh = [];
      let already = 0;
      found.forEach(d => {
        const key = d.title.toLowerCase() + '|' + (d.dueDate || '');
        if (seen.has(key)) return;
        seen.add(key);
        /* v2.19.3: ignore assignments that are already in the planner, even
           with slightly different wording or a missing date. */
        if (isDuplicateAssignment(state, d.title, d.dueDate, d.className)) { already++; return; }
        fresh.push(d);
      });
      busy.busy = false;
      if (!fresh.length) {
        busy.text = found.length
          ? 'Everything in that screenshot is already in your planner — nothing new to add.'
          : 'I couldn\u2019t find any assignments in that screenshot. Try a clearer screenshot, or type the work in instead.';
      } else {
        busy.text = 'I found ' + fresh.length + ' assignment' + (fresh.length === 1 ? '' : 's') + ' in your screenshot' + (many ? 's' : '') + '.'
          + (already ? ' ' + already + ' already in your planner, so I ignored ' + (already === 1 ? 'it' : 'them') + '.' : '')
          + ' Check the list, then add them.';
        openScreenshotPreview(fresh);
      }
    } catch (error) {
      busy.busy = false;
      /* v2.16.1: surface the server's actual reason (e.g. an expired vision
         model) instead of the generic dead-end message. */
      const detail = error && error.status ? String(error.message || '').trim() : '';
      busy.text = detail
        ? 'I couldn\u2019t read the screenshot. ' + detail
        : aiErrorText(error);
    }
    renderTranscript();
  }

  function respond(text) {
    const clean = text.trim();
    const lower = clean.toLowerCase();
    if (/^(?:cancel|never mind|nevermind)$/i.test(clean)) {
      waitingFor = null;
      messages.push({ role: 'assistant', text: 'Okay, I cancelled that. Nothing was added.' });
      return;
    }
    if (waitingFor === 'class') { waitingFor = null; draftClass({ name: clean, teacher: '', room: '' }); return; }
    if (waitingFor === 'task') { waitingFor = null; draftTask('Add a task: ' + clean); return; }
    if (waitingFor && waitingFor.type === 'event') {
      const dateInfo = AI.parseTaskText(clean, Store.get());
      if (!dateInfo || !dateInfo.dueDate) { messages.push({ role: 'assistant', text: 'I still need a date, like “tomorrow” or “Friday.”' }); return; }
      const fields = { title: waitingFor.title, date: dateInfo.dueDate, time: dateInfo.time || waitingFor.time, kind: 'activity', icon: waitingFor.icon };
      waitingFor = null;
      messages.push({ role: 'assistant', text: 'Here’s an event draft. Check the date and time before adding it.', draft: { type: 'event', fields } });
      return;
    }
    if (/\b(what'?s due|due this week|next week|week summary|upcoming work)\b/.test(lower)) {
      messages.push({ role: 'assistant', text: weeklySummary() }); return;
    }
    if (/\b(study|review|practice)\b/.test(lower) && /\b(help|what|which|plan|should|start)\b/.test(lower)) {
      messages.push({ role: 'assistant', text: studySummary() }); return;
    }
    if (/\b(today|my day|what should i do|what do i do|what first|do first|decide what to do|help me plan|daily summary)\b/.test(lower)) {
      messages.push({ role: 'assistant', text: dayInfo().summary }); return;
    }
    if (/\b(class|classes|subject|subjects|school schedule)\b/.test(lower) && /\b(help|organize|organise|set up|how many|my)\b/.test(lower)) {
      const classes = Store.get().classes;
      messages.push({ role: 'assistant', text: classes.length
        ? `You have ${classes.length} class${classes.length === 1 ? '' : 'es'} set up: ${classes.map(item => item.name).join(', ')}. Ask me to create another class, or open My classes to add meeting times.`
        : 'You don’t have any classes set up yet. Say “Create a class: Math” and I’ll make a preview for you.' });
      return;
    }
    const cls = classCommand(clean);
    if (cls) { draftClass(cls); return; }
    if (/^(?:(?:please|can you|could you)\s+)?(?:add|create|schedule|put)\s+(?:(?:a|an|new)\s+)?(?:club\s+meeting|event|practice|meeting|appointment)\b/i.test(clean)) {
      const fields = eventDraft(clean);
      if (fields.needsDate) {
        waitingFor = { type: 'event', title: fields.title || 'New event', time: fields.time || null, icon: /practice/i.test(clean) ? '⚽' : '⭐' };
        messages.push({ role: 'assistant', text: 'When is that event? Try a date or day, like “tomorrow” or “Friday.”' });
        return;
      }
      messages.push({ role: 'assistant', text: 'Here’s an event draft. Check the date and time before adding it.', draft: { type: 'event', fields } });
      return;
    }
    if (/^(?:(?:please|can you|could you)\s+)?(?:add|create|make)\s+(?:(?:a|an|new)\s+)?(?:task|to-?do|assignment|homework|reminder)\b|^(?:remind me to|remind me about|i need to|i have to)\b/i.test(clean)) {
      draftTask(clean); return;
    }
    if (/\b(break down|split into steps|make steps|plan steps)\b/i.test(clean)) { breakTaskDown(clean); return; }
    if (/\b(help|what can you do|commands)\b/i.test(lower)) {
      messages.push({ role: 'assistant', text: 'I can answer study questions with Groq, and use quick planner actions to summarize your day, draft tasks, create classes or events, and break a task into steps. I show a preview before saving changes.' });
      return;
    }
    answerWithGroq(clean);
  }

  function appendDraftCard(parent, message, index) {
    const draft = message.draft;
    if (!draft) return;
    const card = document.createElement('div');
    card.className = 'assistant-draft-card';
    const details = document.createElement('div');
    if (draft.type === 'task') {
      const f = draft.fields;
      const state = Store.get();
      const cls = state.classes.find(item => item.id === f.classId);
      const meta = [
        f.dueDate ? Utils.fmtDateSmart(f.dueDate) : 'No due date',
        f.priority[0].toUpperCase() + f.priority.slice(1),
        cls ? cls.icon + ' ' + cls.name : '',
        f.estimateMin ? Utils.fmtDuration(f.estimateMin) : ''
      ].filter(Boolean).join(' · ');
      details.textContent = `✅ ${f.title}\n${meta}`;
    } else if (draft.type === 'class') {
      const f = draft.fields;
      details.textContent = `${f.icon} ${f.name}${f.teacher ? ` · ${f.teacher}` : ''}${f.room ? ` · Room ${f.room}` : ''}`;
    } else if (draft.type === 'event') {
      const f = draft.fields;
      details.textContent = `${f.icon} ${f.title}\n${Utils.fmtDateSmart(f.date)}${f.time ? ' · ' + Utils.fmtTime(f.time) : ''}`;
    } else if (draft.type === 'subtasks') {
      const task = Store.getTask(draft.taskId);
      details.textContent = `📋 ${task ? task.title : 'Task'}\n${(message.steps || []).map((step, i) => `${i + 1}. ${step.title}`).join('\n')}`;
    }
    details.className = 'assistant-draft-details';
    card.appendChild(details);
    const actions = document.createElement('div');
    actions.className = 'assistant-draft-actions';
    const confirm = document.createElement('button');
    confirm.className = 'btn btn-sm btn-primary';
    confirm.dataset.assistantConfirm = String(index);
    confirm.textContent = draft.type === 'task' ? 'Add task' : draft.type === 'class' ? 'Create class' : draft.type === 'event' ? 'Add event' : 'Add steps to task';
    actions.appendChild(confirm);
    if (draft.type === 'task') {
      const edit = document.createElement('button');
      edit.className = 'btn btn-sm';
      edit.dataset.assistantEdit = String(index);
      edit.textContent = 'Edit details';
      actions.appendChild(edit);
    }
    const cancel = document.createElement('button');
    cancel.className = 'btn btn-sm btn-ghost';
    cancel.dataset.assistantCancel = String(index);
    cancel.textContent = 'Cancel';
    actions.appendChild(cancel);
    card.appendChild(actions);
    parent.appendChild(card);
  }

  function renderTranscript() {
    /* v2.16.4: the voice coach shows the same conversation in its own modal,
       so render into whichever transcript is on screen. */
    const transcript = document.getElementById('assistantTranscript') || document.getElementById('voiceTranscript');
    if (!transcript) return;
    transcript.replaceChildren();
    messages.slice(-18).forEach((message, offset) => {
      const index = Math.max(0, messages.length - 18) + offset;
      const row = document.createElement('div');
      row.className = 'assistant-message assistant-' + message.role;
      const bubble = document.createElement('div');
      bubble.className = 'assistant-bubble';
      bubble.textContent = message.busy ? '⏳ Asking Groq…' : message.text;
      row.appendChild(bubble);
      appendDraftCard(row, message, index);
      transcript.appendChild(row);
    });
    transcript.scrollTop = transcript.scrollHeight;
    transcript.querySelectorAll('[data-assistant-confirm]').forEach(button => button.addEventListener('click', () => confirmDraft(Number(button.dataset.assistantConfirm))));
    transcript.querySelectorAll('[data-assistant-edit]').forEach(button => button.addEventListener('click', () => editDraft(Number(button.dataset.assistantEdit))));
    transcript.querySelectorAll('[data-assistant-cancel]').forEach(button => button.addEventListener('click', () => cancelDraft(Number(button.dataset.assistantCancel))));
  }

  function confirmDraft(index) {
    const message = messages[index];
    if (!message || !message.draft) return;
    const draft = message.draft;
    let saved = null;
    if (draft.type === 'task') saved = Store.saveTask(draft.fields);
    if (draft.type === 'class') saved = Store.saveClass(draft.fields);
    if (draft.type === 'event') saved = Store.saveEvent(draft.fields);
    if (draft.type === 'subtasks') {
      const task = Store.getTask(draft.taskId);
      if (task) saved = Store.saveTask({ ...task, subtasks: draft.fields.subtasks });
    }
    if (!saved) { message.text = 'I couldn’t save that yet. Please check the details and try again.'; }
    else if (draft.type === 'task') message.text = `Added “${saved.title}” to your to-do list.`;
    else if (draft.type === 'class') message.text = `Added ${saved.icon} ${saved.name} to My classes.`;
    else if (draft.type === 'event') message.text = `Added “${saved.title}” to your events.`;
    else message.text = 'Added the steps to that task.';
    message.draft = null;
    renderTranscript();
  }

  function editDraft(index) {
    const message = messages[index];
    if (!message || !message.draft || message.draft.type !== 'task') return;
    const fields = message.draft.fields;
    message.draft = null;
    UI.closeModal();
    UI.openTaskEditor(null, fields);
  }

  function cancelDraft(index) {
    const message = messages[index];
    if (!message || !message.draft) return;
    message.draft = null;
    message.text = 'Okay, I left it out of your planner.';
    renderTranscript();
  }

  function submit(input) {
    const text = input.value.trim();
    if (!text) return;
    messages.push({ role: 'user', text });
    input.value = '';
    respond(text);
    renderTranscript();
    input.focus();
  }

  function open(prefill) {
    const body = document.createElement('div');
    body.className = 'assistant-dialog';
    body.innerHTML = `
      <p class="assistant-intro">Velocity can answer study questions and help make plans. Questions you send are processed by an AI service. Your planner data is not sent automatically; task details are sent only when you ask Velocity to break down that task. Check each preview before saving.</p>
      <div class="assistant-suggestions" aria-label="Try asking">
        <button type="button" class="btn btn-sm" data-assistant-prompt="Help me plan today">Plan today</button>
        <button type="button" class="btn btn-sm" data-assistant-prompt="What’s due this week?">What’s due?</button>
        <button type="button" class="btn btn-sm" data-assistant-prompt="Add a task: ">Add a task</button>
        <button type="button" class="btn btn-sm" data-assistant-prompt="Create a class: ">Add a class</button>
        <button type="button" class="btn btn-sm" id="assistantScreenshot">\ud83d\udcf7 From a screenshot</button>
      </div>
      <div id="assistantTranscript" class="assistant-transcript" role="log" aria-live="polite"></div>
      <form id="assistantForm" class="assistant-composer">
        <textarea class="textarea" id="assistantInput" rows="2" maxlength="500" aria-label="Ask Velocity" placeholder="Try: Add a task: read chapter 4 for science due Friday"></textarea>
        <button class="btn btn-primary" type="submit">Send</button>
      </form>
      <input type="file" id="assistantShotFile" accept="image/*" multiple style="display:none">
      <div class="muted small" id="assistantDropHint">\ud83d\udcf7 You can also drag screenshots onto this window, or paste one with Ctrl+V.</div>
      <div class="muted small assistant-private-note">Quick task and class shortcuts stay on this device. Open-ended questions \u2014 plus task and class details needed to answer them \u2014 are sent to Velocity\u2019s external AI provider for a reply. A screenshot you attach is uploaded to that provider so it can read the assignments on it; you\u2019ll be asked first. Turn confirmations on or off in Settings \u2192 AI privacy.</div>`;
    let coachName = 'Velocity', coachAvatar = '⚡';
    try {
      const v = (typeof Store !== 'undefined' && Store.get ? Store.get().settings.velocity : null) || {};
      if (v.name) coachName = v.name;
      if (v.avatar) coachAvatar = v.avatar;
    } catch (_) { /* defaults are fine offline */ }
    UI.openModal({
      title: `${coachAvatar} ${coachName} \u2014 your AI coach`, body, large: true,
      buttons: [{ label: 'Close', class: 'btn-ghost', onClick: () => UI.closeModal() }]
    });
    const input = body.querySelector('#assistantInput');
    body.querySelector('#assistantForm').addEventListener('submit', event => { event.preventDefault(); submit(input); });
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); submit(input); }
    });
    body.querySelectorAll('[data-assistant-prompt]').forEach(button => button.addEventListener('click', () => {
      input.value = button.dataset.assistantPrompt;
      input.focus();
    }));
    const shotBtn = body.querySelector('#assistantScreenshot');
    const shotFile = body.querySelector('#assistantShotFile');
    const imageFiles = fileList => Array.from(fileList || []).filter(f => f && f.type && f.type.indexOf('image/') === 0).slice(0, 5);
    body.addEventListener('dragover', event => {
      event.preventDefault();
      body.classList.add('assistant-drag');
    });
    body.addEventListener('dragleave', () => body.classList.remove('assistant-drag'));
    body.addEventListener('drop', event => {
      event.preventDefault();
      body.classList.remove('assistant-drag');
      handleScreenshots(imageFiles(event.dataTransfer && event.dataTransfer.files));
    });
    input.addEventListener('paste', event => {
      const images = imageFiles(event.clipboardData && event.clipboardData.files);
      if (images.length) {
        event.preventDefault();
        handleScreenshots(images);
      }
    });
    if (shotBtn && shotFile) {
      shotBtn.addEventListener('click', () => shotFile.click());
      shotFile.addEventListener('change', () => {
        /* v2.16.2: copy the selection out BEFORE clearing the input - in a
           real browser `value = ''` empties the live FileList, so keeping a
           reference to it handed handleScreenshots an empty list and the
           picker silently did nothing. */
        const picked = Array.from(shotFile.files || []);
        shotFile.value = '';
        handleScreenshots(picked);
      });
    }
    if (!messages.length) messages.push({ role: 'assistant', text: 'Hi! Ask me a study question, or ask me to help plan your schoolwork.' });
    renderTranscript();
    if (prefill) { input.value = prefill; setTimeout(() => submit(input), 0); }
  }

  function command(text, opts) {
    spokenNextAI = !!(opts && opts.voice);
    const clean = String(text || '').trim();
    if (!clean) return;
    messages.push({ role: 'user', text: clean });
    respond(clean);
    renderTranscript();
  }

  function lastReply() {
    const m = messages[messages.length - 1];
    return m ? { text: m.text, busy: !!m.busy } : null;
  }

  global.Assistant = { open, dayInfo, raw: callGroq, aiErrorText, parseScreenshotReply, matchClass, command, lastReply, normTitle, similarTitles, isDuplicateAssignment };
})(typeof window !== 'undefined' ? window : globalThis);
