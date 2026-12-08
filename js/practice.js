/* Momentum — Practice mode: vocabulary sets you can flip, quiz, and SPEAK.
   Velocity is the AI speaking coach: it asks you to use each word in a
   sentence, listens (or reads what you type), and tells you if you used the
   word correctly. Works offline too — the AI just makes the feedback smarter. */
(function (global) {
  'use strict';

  const H = s => Utils.escapeHtml(s || '');

  /* ---------- word list parsing (works with no AI at all) ---------- */
  /* Accepts lines like: "serene - calm", "serene = calm and peaceful",
     "serene: calm", "serene; calm", tab-separated, or a bare word per line.
     Also strips common list bullets and numbering. */
  function parseWordList(text) {
    const out = [];
    const lines = String(text || '').split(/\r?\n/);
    for (let raw of lines) {
      let line = raw.trim().replace(/^[-*•·–]\s+/, '').replace(/^\d+[.)]\s+/, '').replace(/^["“](.*)["”]$/, '$1').trim();
      if (!line) continue;
      let word = '', meaning = '';
      const sep = line.match(/^(.{1,120}?)(?:\s*[:=]\s*|\s+[-–]\s+|—\s*)(.+)$/);
      if (sep) { word = sep[1]; meaning = sep[2]; }
      else if (/\t/.test(line)) { const parts = line.split(/\t+/); word = parts[0]; meaning = parts.slice(1).join(' '); }
      else { word = line; }
      word = word.trim().replace(/[""]/g, '').trim();
      meaning = meaning.trim();
      if (!word || word.length > 120) continue;
      if (out.some(w => w.word.toLowerCase() === word.toLowerCase())) continue;
      out.push({ id: Utils.uid('w'), word, meaning });
    }
    return out.slice(0, 200);
  }

  /* ---------- AI generation of a practice set ---------- */
  function aiWordsPrompt(source, count) {
    const system = 'You build vocabulary practice sets for a middle-school student. Reply with ONLY a JSON array like [{"word":"the word or term","meaning":"short kid-friendly meaning"}] and nothing else. Meanings are 1 short sentence.';
    const user = 'Make a practice list of ' + count + ' words or terms from this:\n\n' + String(source || '').slice(0, 4000);
    return [{ role: 'system', content: system }, { role: 'user', content: user }];
  }

  function parseAiWords(reply, count) {
    const m = String(reply || '').match(/\[[\s\S]*\]/);
    if (!m) throw new Error('no json');
    const arr = JSON.parse(m[0]);
    const out = (Array.isArray(arr) ? arr : [])
      .map(x => ({ word: String((x && (x.word || x.term || x.q)) || '').trim(), meaning: String((x && (x.meaning || x.definition || x.a)) || '').trim() }))
      .filter(x => x.word && x.word.length <= 120)
      .map(x => ({ id: Utils.uid('w'), word: x.word.slice(0, 120), meaning: x.meaning.slice(0, 600) }))
      .slice(0, count || 10);
    if (!out.length) throw new Error('empty');
    return out;
  }

  /* ---------- quiz mode (fully offline) ---------- */
  /* Mixes "what does X mean" and "which word means Y" questions with
     multiple-choice answers taken from the same set. */
  function buildQuiz(set, count) {
    if (!set || !Array.isArray(set.words) || set.words.length < 3) return [];
    const words = set.words.filter(w => w.meaning);
    if (words.length < 3) return [];
    const n = Math.min(count || 8, words.length);
    const picked = words.slice().sort(() => Math.random() - 0.5).slice(0, n);
    return picked.map((w, i) => {
      const askMeaning = i % 2 === 0;
      const wrongPool = words.filter(x => x.id !== w.id && x.meaning !== w.meaning);
      const wrong = wrongPool.slice().sort(() => Math.random() - 0.5).slice(0, 3).map(x => askMeaning ? x.meaning : x.word);
      const answer = askMeaning ? w.meaning : w.word;
      const choices = [answer, ...wrong].sort(() => Math.random() - 0.5);
      return {
        prompt: askMeaning ? ('What does \u201c' + w.word + '\u201d mean?') : ('Which word means \u201c' + (w.meaning.length > 70 ? w.meaning.slice(0, 70) + '\u2026' : w.meaning) + '\u201d?'),
        choices,
        answer,
        wordId: w.id
      };
    });
  }

  /* ---------- Velocity: the speaking coach ---------- */
  function velocityName() {
    const v = (Store.get().settings.velocity || {});
    return (v.name || 'Velocity');
  }
  function velocityAvatar() {
    const v = (Store.get().settings.velocity || {});
    return v.avatar || '\u26a1';
  }

  const QUESTION_TEMPLATES = [
    w => 'Use the word \u201c' + w.word + '\u201d in a sentence about your day.',
    w => 'Tell me one thing at school that could be called \u201c' + w.word + '\u201d \u2014 use the word in your sentence.',
    w => 'Imagine you are talking to a friend. Use \u201c' + w.word + '\u201d naturally in what you say.',
    w => 'Describe something you did this week using the word \u201c' + w.word + '\u201d.',
    w => 'Use \u201c' + w.word + '\u201d in a question, like you are really curious about something.'
  ];
  function questionFor(word, i) {
    const t = QUESTION_TEMPLATES[Math.abs(i == null ? Math.floor(Math.random() * QUESTION_TEMPLATES.length) : i) % QUESTION_TEMPLATES.length];
    return t(word);
  }

  function normalizeSpoken(s) {
    return String(s || '').toLowerCase().replace(/[\u2019']/g, "'").replace(/[^\p{L}\p{N}'\s-]/gu, ' ').replace(/\s+/g, ' ').trim();
  }

  /* Offline grading: did the sentence actually use the word? */
  function localCheck(word, sentence) {
    const spoken = normalizeSpoken(sentence);
    const target = normalizeSpoken(word);
    if (!spoken || !target) return { verdict: 'try_again', feedback: 'I did not catch that \u2014 try saying the word in a full sentence.' };
    const re = new RegExp('(^|\\s)' + target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(s|es|ed|ing|ly)?($|\\s)');
    if (re.test(spoken)) {
      return { verdict: 'correct', feedback: 'You used \u201c' + word + '\u201d in a sentence. Nice!' };
    }
    return { verdict: 'try_again', feedback: 'Hmm, I did not hear \u201c' + word + '\u201d in there. Try again and make sure the word is in your sentence.' };
  }

  /* AI grading: ask the provider to judge usage and give friendly feedback. */
  function velocityPrompt(word, meaning, sentence, history) {
    const system = 'You are Velocity, a warm, encouraging vocabulary speaking coach for a middle-school student. The student will use a target word in a spoken sentence. Reply with ONLY JSON: {"verdict":"correct"|"try_again","feedback":"1-2 friendly sentences"}. Mark correct if the word is used correctly and naturally (small grammar slips are fine, the meaning is what counts). If try_again, briefly explain what to fix. Never be harsh.';
    const user = 'Target word: ' + word + (meaning ? ('\nMeaning: ' + meaning) : '') + '\nStudent said: "' + String(sentence || '').slice(0, 600) + '"\nIs the word used correctly?';
    const msgs = [{ role: 'system', content: system }, { role: 'user', content: user }];
    (history || []).slice(-4).forEach(m => msgs.push({ role: m.role === 'me' ? 'user' : 'assistant', content: String(m.text || '').slice(0, 500) }));
    return msgs;
  }

  function parseVelocityVerdict(reply) {
    const text = String(reply || '');
    const m = text.match(/\{[\s\S]*\}/);
    if (m) {
      try {
        const j = JSON.parse(m[0]);
        const verdict = j.verdict === 'correct' ? 'correct' : (j.verdict === 'try_again' || j.verdict === 'wrong' ? 'try_again' : null);
        if (verdict) return { verdict, feedback: String(j.feedback || '').slice(0, 500) || (verdict === 'correct' ? 'You used it correctly!' : 'Try again.') };
      } catch (e) { /* fall through */ }
    }
    const low = text.toLowerCase();
    if (/\b(try again|not quite|incorrect|didn't use|did not use)\b/.test(low)) return { verdict: 'try_again', feedback: text.slice(0, 400) };
    if (text.trim()) return { verdict: 'correct', feedback: text.slice(0, 400) };
    return null;
  }

  /* Save a practice set (merges into settings.practiceSets). */
  function saveSet(set) {
    const sets = (Store.get().settings.practiceSets || []).slice();
    const i = sets.findIndex(s => s.id === set.id);
    if (i >= 0) sets[i] = set; else sets.push(set);
    Store.updateSettings({ practiceSets: sets });
  }
  function deleteSet(id) {
    Store.updateSettings({ practiceSets: (Store.get().settings.practiceSets || []).filter(s => s.id !== id) });
  }
  function sets() { return Store.get().settings.practiceSets || []; }

  global.Practice = {
    parseWordList, aiWordsPrompt, parseAiWords, buildQuiz,
    velocityName, velocityAvatar, questionFor, localCheck, velocityPrompt, parseVelocityVerdict,
    saveSet, deleteSet, sets, normalizeSpoken, QUESTION_TEMPLATES
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.Practice;
})(typeof window !== 'undefined' ? window : globalThis);
