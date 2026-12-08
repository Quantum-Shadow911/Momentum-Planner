/* Regression tests for the v2.10.3 fixes: flashcard "add to library" flow,
   quiet-focus timer, note deletion from inside the editor, quick quiz.
   Simulates real user clicks in the full booted app. */
import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';

const html = await (await import('node:fs')).promises.readFile(new URL('../index.html', import.meta.url), 'utf8');
const dom = new JSDOM(html, { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'outside-only' });

const errors = [];
dom.window.addEventListener('error', e => errors.push('window.onerror: ' + e.message));
const origErr = console.error;
console.error = (...a) => { errors.push('console.error: ' + a.map(String).join(' ').slice(0, 300)); };

globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
globalThis.localStorage = dom.window.localStorage;
globalThis.HTMLCanvasElement = dom.window.HTMLCanvasElement;

dom.window.localStorage.setItem('momentum.profiles.v1', JSON.stringify([{ id: 'prof-test', name: 'Tester', icon: '🧪', salt: null, passHash: null, createdAt: '2026-01-01T00:00:00.000Z', keepSample: true }]));
dom.window.localStorage.setItem('momentum.session.v1', JSON.stringify({ profileId: 'prof-test' }));

const noop = () => {};
dom.window.HTMLCanvasElement.prototype.getContext = function () {
  const gradient = { addColorStop: noop };
  return new Proxy({}, { get: (t, prop) => { if (prop === 'createLinearGradient') return () => gradient; if (typeof prop === 'string') return noop; return undefined; }, set: () => true });
};
dom.window.Element.prototype.scrollTo = noop;
dom.window.scrollTo = noop;

const realFetchStub = async (url, opts) => ({
  ok: true, status: 200,
  json: async () => ({ reply: '[{"q":"What is 2+2?","a":"4"},{"q":"Capital of France?","a":"Paris"},{"q":"H2O is?","a":"Water"},{"q":"Sun is a?","a":"Star"},{"q":"3x3?","a":"9"}]' }),
  text: async () => ''
});
dom.window.fetch = realFetchStub;
globalThis.fetch = realFetchStub;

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
await import('../js/blocker.js');
await import('../js/ui.js');
await import('../js/assistant.js');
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
await import('../js/views/settings.js');
for (const k of ['Utils', 'H', 'Storage', 'Store', 'Priority', 'Planner', 'AI', 'Timer', 'Charts', 'Reminders', 'Blocker', 'UI', 'Assistant', 'Views']) {
  globalThis[k] = dom.window[k];
}
await import('../js/app.js');
globalThis.App = dom.window.App;
dom.window.Timer.init();

const w = dom.window;
const click = el => el.dispatchEvent(new w.Event('click', { bubbles: true, cancelable: true }));
const inputEvt = el => el.dispatchEvent(new w.Event('input', { bubbles: true }));
const changeEvt = el => el.dispatchEvent(new w.Event('change', { bubbles: true }));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const btns = () => [...w.document.querySelectorAll('#modalRoot button')];

beforeAll(async () => { await sleep(30); });

describe('user flows (v2.10.3 regressions)', () => {
  it('AI flashcards: generate → preview → Add N cards actually saves to the library', async () => {
    App.go('dashboard');
    await sleep(30);
    click(w.document.getElementById('dashFlashcards'));
    await sleep(30);
    expect(w.document.querySelector('#fcSource'), 'flashcard modal opens from dashboard').toBeTruthy();
    const src = w.document.querySelector('#fcSource');
    src.value = 'paste';
    changeEvt(src);
    const paste = w.document.querySelector('#fcPaste');
    paste.value = 'Photosynthesis is how plants make food. Chlorophyll in leaves captures sunlight. Plants take in carbon dioxide through stomata and water through roots. They produce glucose and release oxygen as a byproduct.';
    inputEvt(paste);
    click(btns().find(b => b.textContent === 'Generate'));
    await sleep(150);
    expect(w.document.querySelector('.fc-preview'), 'preview renders').toBeTruthy();
    const addBtn = btns().find(b => b.textContent.includes('Add') && b.textContent.includes('cards'));
    expect(addBtn, 'primary button becomes Add-N-cards').toBeTruthy();
    click(addBtn);
    await sleep(100);
    expect(Store.get().settings.studyCards.length, 'cards SAVED to library').toBe(5);
    expect(w.document.querySelector('#fcSource'), 'modal closed after add').toBeNull();
  });

  it('Quick quiz is enabled and playable once the library has cards', async () => {
    App.go('study');
    await sleep(30);
    const quizBtn = w.document.getElementById('quickQuiz');
    expect(quizBtn.disabled, 'quiz enabled with 5 cards').toBe(false);
    click(quizBtn);
    await sleep(30);
    expect(w.document.querySelector('#quizQ'), 'quiz question shows').toBeTruthy();
    click(w.document.querySelector('#quizChoices button'));
    await sleep(50);
    expect((w.document.querySelector('#quizFeedback') || {}).textContent).toBeTruthy();
    click(btns().find(b => b.textContent === 'Close'));
  });

  it('Focus timer starts with NO task selected (quiet focus), ticks, pauses, finishes', async () => {
    App.go('study');
    await sleep(30);
    click(w.document.getElementById('studyToggle'));
    await sleep(50);
    expect(Timer.status().active, 'timer active without a task').toBe(true);
    expect(Timer.status().title).toBe('Study focus');
    click(w.document.getElementById('studyToggle'));
    expect(Timer.status().running).toBe(false);
    click(w.document.getElementById('studyFinish'));
    await sleep(30);
    expect(Timer.status().active).toBe(false);
  });

  it('Documents can be deleted from inside the editor', async () => {
    App.go('notes');
    click(w.document.querySelector('#newDoc'));
    await sleep(30);
    w.document.querySelector('#docTitle').value = 'Delete me';
    inputEvt(w.document.querySelector('#docTitle'));
    await sleep(700);
    click(btns().find(b => b.textContent === 'Done'));
    await sleep(30);
    expect(Store.get().notes.length).toBe(1);
    App.go('notes');
    click(w.document.querySelector('#notesGrid [data-act="open"]'));
    await sleep(30);
    const delBtn = btns().find(b => b.textContent.includes('Delete'));
    expect(delBtn, 'editor has a Delete button').toBeTruthy();
    click(delBtn);
    await sleep(30);
    click(btns().find(b => b.textContent.trim() === 'Delete'));
    await sleep(100);
    expect(Store.get().notes.length, 'doc deleted from inside editor').toBe(0);
  });

  it('Focus Shield: overlay raises INSTANTLY on a timed block (no tick delay), copy button exists', async () => {
    Blocker.addSite('tiktok.com');
    App.go('study');
    await sleep(30);
    expect(w.document.getElementById('blockerCopy'), 'copy-my-sites button in the card').toBeTruthy();
    expect(document.querySelector('.shield-overlay')).toBeNull();
    Blocker.blockFor(2);
    expect(document.querySelector('.shield-overlay'), 'shield overlay appears immediately').toBeTruthy();
    expect(document.getElementById('shieldCopy'), 'copy button inside the overlay').toBeTruthy();
    Blocker.stop();
    expect(document.querySelector('.shield-overlay')).toBeNull();
  });

  it('Example packs: one tap fills the list; addPack dedupes', () => {
    App.go('study');
    expect(w.document.querySelector('[data-pack="social"]'), 'pack buttons render').toBeTruthy();
    expect(w.document.getElementById('lockIn'), 'Lock-in button renders').toBeTruthy();
    const before = Blocker.status().sites.length;
    const added = Blocker.addPack('social');
    expect(added, 'adds the sites not already present').toBe(7 - Math.min(before, 1)); /* tiktok.com may pre-exist from an earlier test */
    expect(Blocker.status().sites).toContain('tiktok.com');
    expect(Blocker.addPack('social')).toBe(0); /* no duplicates */
    expect(Blocker.EXAMPLE_PACKS.everything.length).toBeGreaterThanOrEqual(14);
  });

  it('no runtime errors during any flow', () => {
    expect(errors, JSON.stringify(errors, null, 2)).toEqual([]);
  });
});
