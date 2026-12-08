/* v2.12.0 tests: Practice mode (words, quiz, Velocity speaking), the AI API
   layer (system-role fix + OpenAI fallback), and the rich-text notes editor. */
import { describe, it, expect, beforeAll, vi, afterEach } from 'vitest';
import { JSDOM } from 'jsdom';

const html = await (await import('node:fs')).promises.readFile(new URL('../index.html', import.meta.url), 'utf8');
const dom = new JSDOM(html, { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'outside-only' });

globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
globalThis.localStorage = dom.window.localStorage;
globalThis.HTMLCanvasElement = dom.window.HTMLCanvasElement;

dom.window.localStorage.setItem('momentum.profiles.v1', JSON.stringify([{ id: 'prof-test', name: 'Tester', icon: '\u{1F9EA}', salt: null, passHash: null, createdAt: '2026-01-01T00:00:00.000Z', keepSample: true }]));
dom.window.localStorage.setItem('momentum.session.v1', JSON.stringify({ profileId: 'prof-test' }));

const noop = () => {};
dom.window.HTMLCanvasElement.prototype.getContext = function () {
  const gradient = { addColorStop: noop };
  return new Proxy({}, { get: (t, prop) => {
    if (prop === 'createLinearGradient') return () => gradient;
    if (typeof prop === 'string') return noop;
    return undefined;
  }, set: () => true });
};
dom.window.Element.prototype.scrollTo = noop;
dom.window.scrollTo = noop;

await import('../js/utils.js');
await import('../js/auth.js');
globalThis.Utils = dom.window.Utils;
globalThis.Auth = dom.window.Auth;
globalThis.H = dom.window.H;
await import('../js/storage.js');
await import('../js/store.js');
await import('../js/priority.js');
await import('../js/planner.js');
await import('../js/ai.js');
await import('../js/timer.js');
await import('../js/charts.js');
await import('../js/reminders.js');
await import('../js/practice.js');
await import('../js/ui.js');
await import('../js/views/dashboard.js');
await import('../js/views/classes.js');
await import('../js/views/activities.js');
await import('../js/views/exams.js');
await import('../js/views/tasks.js');
await import('../js/views/dates.js');
await import('../js/views/daily.js');
await import('../js/views/monthly.js');
await import('../js/views/notes.js');
await import('../js/views/agenda.js');
await import('../js/views/analytics.js');
await import('../js/views/study.js');
await import('../js/views/practiceui.js');
await import('../js/views/settings.js');

for (const k of ['Utils', 'H', 'Storage', 'Store', 'Priority', 'Planner', 'AI', 'Timer', 'Charts', 'Reminders', 'Practice', 'UI', 'Views']) {
  globalThis[k] = dom.window[k];
}
globalThis.PracticeUI = dom.window.PracticeUI;
await import('../js/app.js');
globalThis.App = dom.window.App;
const App = globalThis.App;
const Store = globalThis.Store;
const Practice = globalThis.Practice;
const Views = globalThis.Views;

beforeAll(() => {
  expect(App).toBeTruthy();
  App.go('study');
});

const tick = (ms = 30) => new Promise(r => setTimeout(r, ms));
const testSet = () => ({
  id: 'pset-test',
  title: 'Unit test words',
  classId: null,
  words: [
    { id: 'w1', word: 'serene', meaning: 'calm and peaceful' },
    { id: 'w2', word: 'diligent', meaning: 'works carefully and hard' },
    { id: 'w3', word: 'timid', meaning: 'shy, not confident' },
    { id: 'w4', word: 'vivid', meaning: 'very bright and clear' }
  ],
  createdAt: new Date().toISOString()
});

afterEach(() => {
  vi.restoreAllMocks();
});

/* find the correct answer text for a quiz prompt like: What does “X” mean? /
   Which word means “Y…”? */
function answerFor(prompt, set) {
  const m = prompt.match(/\u201c(.+?)\u201d/);
  if (!m) return '';
  const key = m[1].replace(/\u2026$/, '');
  const w = set.words.find(x => x.word === key || x.meaning.startsWith(key));
  if (!w) return '';
  return prompt.startsWith('What does') ? w.meaning : w.word;
}

describe('v2.12.0 practice word lists', () => {
  it('parses pasted word lines with or without meanings', () => {
    const words = Practice.parseWordList(
      'serene - calm and peaceful\n1. diligent = works hard\ntimid: shy\n"vivid"\n\n   \nbare word');
    expect(words.map(w => w.word)).toEqual(['serene', 'diligent', 'timid', 'vivid', 'bare word']);
    expect(words[0].meaning).toBe('calm and peaceful');
    expect(words[1].meaning).toBe('works hard');
    expect(words[3].meaning).toBe('');
  });

  it('parses "word - meaning" even when the meaning itself contains dashes', () => {
    const words = Practice.parseWordList('stubborn - won\u2019t change - really won\u2019t');
    expect(words[0].word).toBe('stubborn');
    expect(words[0].meaning).toContain('really');
  });

  it('parses AI word replies (word|term keys) and rejects junk', () => {
    const words = Practice.parseAiWords('Sure! Here you go:\n[{"word":"gravity","meaning":"pull between objects"},{"term":"friction","definition":"rubbing that slows things"}]', 10);
    expect(words.length).toBe(2);
    expect(words[0].word).toBe('gravity');
    expect(words[1].word).toBe('friction');
    expect(() => Practice.parseAiWords('I cannot do that', 10)).toThrow();
  });

  it('saves and deletes practice sets through settings', () => {
    Practice.saveSet(testSet());
    expect(Store.get().settings.practiceSets.length).toBe(1);
    expect(Store.get().settings.practiceSets[0].words.length).toBe(4);
    Practice.deleteSet('pset-test');
    expect(Store.get().settings.practiceSets.length).toBe(0);
  });
});

describe('v2.12.0 quiz mode', () => {
  it('builds multiple-choice questions with the right answer included', () => {
    Practice.saveSet(testSet());
    const set = Store.get().settings.practiceSets[0];
    const qs = Practice.buildQuiz(set, 8);
    expect(qs.length).toBe(4);
    for (const q of qs) {
      expect(q.choices).toContain(q.answer);
      expect(new Set(q.choices).size).toBe(q.choices.length);
      expect(q.choices.length).toBe(4);
    }
    Practice.deleteSet('pset-test');
  });

  it('the quiz modal accepts a correct answer and shows feedback', () => {
    Practice.saveSet(testSet());
    App.go('study');
    const set = Store.get().settings.practiceSets[0];
    PracticeUI.openQuiz(set);
    expect(UI.modalIsOpen()).toBe(true);
    const prompt = document.getElementById('pqQ').textContent;
    const answer = answerFor(prompt, set);
    expect(answer).toBeTruthy();
    const btns = [...document.querySelectorAll('#pqChoices .quiz-choice')];
    expect(btns.length).toBe(4);
    btns.find(b => b.textContent === answer).click();
    expect(document.getElementById('pqFeedback').textContent).toContain('Correct');
    UI.closeModal();
    Practice.deleteSet('pset-test');
  });
});

describe('v2.12.0 Velocity speaking coach', () => {
  it('grades a spoken sentence locally (offline) and asks again when the word is missing', () => {
    expect(Practice.localCheck('serene', 'The lake was very serene this morning.').verdict).toBe('correct');
    expect(Practice.localCheck('serene', 'I like pizza a lot.').verdict).toBe('try_again');
    expect(Practice.localCheck('diligent', 'She is a diligent student.').verdict).toBe('correct');
  });

  it('parses AI verdict JSON with a graceful fallback', () => {
    expect(Practice.parseVelocityVerdict('{"verdict":"correct","feedback":"Great sentence!"}').verdict).toBe('correct');
    expect(Practice.parseVelocityVerdict('{"verdict":"try_again","feedback":"Use it as an adjective."}').verdict).toBe('try_again');
    expect(Practice.parseVelocityVerdict('You nailed it, that was correct!').verdict).toBe('correct');
  });

  it('the speaking modal works end to end with typing (no speech API in jsdom)', async () => {
    Practice.saveSet(testSet());
    App.go('study');
    const set = Store.get().settings.practiceSets[0];
    PracticeUI.openSpeaking(set);
    expect(UI.modalIsOpen()).toBe(true);
    expect(document.getElementById('vTranscript').textContent).toContain('serene');
    expect(document.getElementById('vMic')).toBeFalsy(); /* no SpeechRecognition -> typing only */

    /* correct answer advances to the next word */
    const box = document.getElementById('vType');
    box.value = 'The garden felt serene after it rained.';
    document.getElementById('vSend').click();
    await tick(1500); /* past the auto-advance delay */
    expect(document.getElementById('vTranscript').textContent).toContain('The garden felt serene');
    expect(document.getElementById('vProg').textContent).toContain('Word 2');

    /* wrong answer twice reveals the meaning and auto-advances */
    for (let i = 0; i < 2; i++) {
      const box2 = document.getElementById('vType');
      box2.value = 'tacos are great';
      document.getElementById('vSend').click();
      await tick(2100);
    }
    expect(document.getElementById('vProg').textContent).toContain('Word 3');
    UI.closeModal();
    Practice.deleteSet('pset-test');
  }, 20000);

  it('Velocity name and avatar are customizable from the practice card', () => {
    App.go('dashboard'); /* v2.13.0: practice moved to the homescreen */
    const host = document.getElementById('practiceCardHost');
    expect(host.querySelector('#practiceNew')).toBeTruthy();
    host.querySelector('.avatar-chip[data-a="\ud83e\udd16"]').click();
    expect(Store.get().settings.velocity.avatar).toBe('\ud83e\udd16');
    const nameInput = host.querySelector('#practiceName');
    nameInput.value = 'Sparky';
    nameInput.dispatchEvent(new dom.window.Event('change'));
    expect(Store.get().settings.velocity.name).toBe('Sparky');
  });

  it('the practice card lists sets with Flip / Quiz / Speak buttons', () => {
    Practice.saveSet(testSet());
    App.go('dashboard'); /* v2.13.0: practice moved to the homescreen */
    const host = document.getElementById('practiceCardHost');
    expect(host.textContent).toContain('Unit test words');
    expect(host.querySelector('[data-mode="flip"]')).toBeTruthy();
    expect(host.querySelector('[data-mode="quiz"]')).toBeTruthy();
    expect(host.querySelector('[data-mode="speak"]')).toBeTruthy();
    Practice.deleteSet('pset-test');
  });
});

const chat = (await import('../api/chat.js')).default;

describe('v2.12.0 AI API layer', () => {

  function fakeRes() {
    const out = { headers: {}, status: 0, body: null };
    return {
      out,
      setHeader(k, v) { out.headers[k] = v; },
      status(c) { out.status = c; return { json(b) { out.body = b; } }; },
      end() {}
    };
  }
  function fakeReq(body) {
    return { method: 'POST', headers: { origin: 'https://quantum-shadow911.github.io', 'x-forwarded-for': '1.2.3.4' }, body };
  }

  afterEach(() => {
    delete process.env.GROQ_API_KEY;
    delete process.env.OPENAI_API_KEY;
  });

  it('ACCEPTS a system role in first position (this was the flashcards bug)', async () => {
    process.env.OPENAI_API_KEY = 'test-openai-key';
    const calls = [];
    global.fetch = vi.fn(async (url, opts) => {
      calls.push({ url, body: JSON.parse(opts.body) });
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '[]' } }] }) };
    });
    const res = fakeRes();
    await chat(fakeReq({ messages: [{ role: 'system', content: 'Reply only JSON' }, { role: 'user', content: 'make words' }] }), res);
    expect(res.out.status).toBe(200);
    expect(calls[0].body.messages[0].role).toBe('system');
  });

  it('REJECTS a system role that is not first', async () => {
    process.env.OPENAI_API_KEY = 'test-openai-key';
    global.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }));
    const res = fakeRes();
    await chat(fakeReq({ messages: [{ role: 'user', content: 'hi' }, { role: 'system', content: 'sneaky' }] }), res);
    expect(res.out.status).toBe(400);
  });

  it('falls back to the OpenAI key when there is no Groq key', async () => {
    process.env.OPENAI_API_KEY = 'test-openai-key';
    const calls = [];
    global.fetch = vi.fn(async (url, opts) => {
      calls.push({ url, body: JSON.parse(opts.body) });
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'hello!' } }] }) };
    });
    const res = fakeRes();
    await chat(fakeReq({ messages: [{ role: 'user', content: 'hi' }] }), res);
    expect(res.out.status).toBe(200);
    expect(res.out.body.reply).toBe('hello!');
    expect(calls[0].url).toBe('https://api.openai.com/v1/chat/completions');
    expect(calls[0].body.model).toBe('gpt-4o-mini');
  });

  it('still prefers Groq when both keys exist', async () => {
    process.env.GROQ_API_KEY = 'groq-key';
    process.env.OPENAI_API_KEY = 'test-openai-key';
    const calls = [];
    global.fetch = vi.fn(async (url) => {
      calls.push({ url });
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'hey' } }] }) };
    });
    const res = fakeRes();
    await chat(fakeReq({ messages: [{ role: 'user', content: 'hi' }] }), res);
    expect(calls[0].url).toContain('api.groq.com');
  });

  it('fails over from a rate-limited Groq to the OpenAI key', async () => {
    process.env.GROQ_API_KEY = 'groq-key';
    process.env.OPENAI_API_KEY = 'test-openai-key';
    const calls = [];
    global.fetch = vi.fn(async (url) => {
      calls.push({ url });
      if (String(url).includes('groq')) {
        return { ok: false, status: 429, text: async () => '{"error":"rate limit exceeded"}' };
      }
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'saved by failover' } }] }) };
    });
    const res = fakeRes();
    await chat(fakeReq({ messages: [{ role: 'user', content: 'hi' }] }), res);
    expect(res.out.status).toBe(200);
    expect(res.out.body.reply).toBe('saved by failover');
    expect(calls.length).toBe(2);
    expect(calls[0].url).toContain('api.groq.com');
    expect(calls[1].url).toContain('api.openai.com');
  });

  it('explains an out-of-credit OpenAI key instead of pretending the AI is busy', async () => {
    process.env.OPENAI_API_KEY = 'test-openai-key';
    global.fetch = vi.fn(async () => ({ ok: false, status: 429, text: async () => '{"error":{"type":"insufficient_quota","message":"You exceeded your current quota, please check your plan and billing details."}}' }));
    const res = fakeRes();
    await chat(fakeReq({ messages: [{ role: 'user', content: 'hi' }] }), res);
    expect(res.out.status).toBe(429);
    expect(res.out.body.error).toContain('credit');
  });

  it('returns 503 when neither key is configured', async () => {
    global.fetch = vi.fn();
    const res = fakeRes();
    await chat(fakeReq({ messages: [{ role: 'user', content: 'hi' }] }), res);
    expect(res.out.status).toBe(503);
  });
});

describe('v2.12.0 rich-text notes editor', () => {
  it('the editor has the full formatting toolbar and page breaks save', () => {
    App.go('notes');
    Views.notes.openEditor(null);
    expect(UI.modalIsOpen()).toBe(true);
    for (const sel of ['docFontSize', 'docColor', 'docHilite', 'docLink', 'docPageBreak']) {
      expect(document.getElementById(sel)).toBeTruthy();
    }
    expect(document.querySelector('.doc-toolbar [data-cmd="bold"]')).toBeTruthy();
    expect(document.querySelector('.doc-toolbar [data-cmd="insertUnorderedList"]')).toBeTruthy();
    document.getElementById('docPageBreak').click();
    expect(document.querySelector('#docBody .doc-pagebreak')).toBeTruthy();
    const docBody = document.getElementById('docBody');
    docBody.insertAdjacentHTML('beforeend', '<p>Chapter one</p>');
    docBody.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    document.getElementById('docTitle').value = 'My rich doc';
    [...document.querySelectorAll('.modal-foot .btn')].find(b => b.textContent === 'Done').click();
    const saved = Store.get().notes.find(n => n.title === 'My rich doc');
    expect(saved).toBeTruthy();
    expect(saved.body).toContain('doc-pagebreak');
    expect(saved.body).toContain('Chapter one');
    Store.deleteNote(saved.id);
  });

  it('dangerous HTML never reaches storage (sanitize on normalize)', () => {
    const saved = Store.saveNote({
      title: 'Evil doc',
      body: '<p onclick="evil()">safe text</p><script>alert(1)</script><a href="javascript:alert(2)">bad link</a>'
    });
    expect(saved.body).not.toContain('script');
    expect(saved.body).not.toContain('onclick');
    expect(saved.body).not.toContain('javascript:');
    expect(saved.body).toContain('safe text');
    Store.deleteNote(saved.id);
  });

  it('plain-text notes from before v2.12.0 still open with their line breaks', () => {
    const saved = Store.saveNote({ title: 'Old plain note', body: 'line one\nline two' });
    App.go('notes');
    Views.notes.openEditor(saved.id);
    expect(document.getElementById('docBody').innerHTML).toContain('line one<br>line two');
    [...document.querySelectorAll('.modal-foot .btn')].find(b => b.textContent === 'Done').click();
    Store.deleteNote(saved.id);
  });
});
