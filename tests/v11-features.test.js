/* v2.12.0 feature tests: natural-language quick add, daily quote, AI briefing
   fallback, transfer code (move between devices), auth hardening. */
import { describe, it, expect, beforeAll } from 'vitest';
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

/* Pre-seed a logged-in profile so boot starts the app directly */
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
await import('../js/views/settings.js');

for (const k of ['Utils', 'H', 'Storage', 'Store', 'Priority', 'Planner', 'AI', 'Timer', 'Charts', 'Reminders', 'UI', 'Views']) {
  globalThis[k] = dom.window[k];
}
await import('../js/app.js');
globalThis.App = dom.window.App;
const App = globalThis.App;
const Store = globalThis.Store;
const Utils = globalThis.Utils;
const Auth = globalThis.Auth;

beforeAll(() => {
  expect(App).toBeTruthy();
});

const tick = (ms = 30) => new Promise(r => setTimeout(r, ms));

describe('v2.12.0 natural-language quick add (parseQuickTask)', () => {
  it('understands "math test friday !!" (next Friday, high priority)', () => {
    const p = Utils.parseQuickTask('math test friday !!', '2026-12-07'); // Monday
    expect(p.priority).toBe('high');
    expect(p.dueDate).toBe(Utils.addDays('2026-12-07', 4));
    expect(p.title).toBe('math test');
  });

  it('understands "read ch 4 tomorrow" (due tomorrow)', () => {
    const p = Utils.parseQuickTask('read ch 4 tomorrow', '2026-12-07');
    expect(p.dueDate).toBe('2026-12-08');
    expect(p.title).toBe('read ch 4');
    expect(p.priority).toBe('medium');
  });

  it('understands "quiz in 3 days at 5pm" (date + time)', () => {
    const p = Utils.parseQuickTask('quiz in 3 days at 5pm', '2026-12-07');
    expect(p.dueDate).toBe('2026-12-10');
    expect(p.time).toBe('17:00');
    expect(p.title).toBe('quiz');
  });

  it('understands "homework next week p3" (low priority, +7 days)', () => {
    const p = Utils.parseQuickTask('homework next week p3', '2026-12-07');
    expect(p.dueDate).toBe('2026-12-14');
    expect(p.priority).toBe('low');
  });

  it('understands "study tonight at 7" and leaves plain tasks alone', () => {
    const tonight = Utils.parseQuickTask('study tonight at 7', '2026-12-07');
    expect(tonight.dueDate).toBe('2026-12-07');
    expect(tonight.time).toBe('19:00');
    const plain = Utils.parseQuickTask('bring my lab notebook', '2026-12-07');
    expect(plain.title).toBe('bring my lab notebook');
    expect(plain.dueDate).toBeNull();
    expect(plain.time).toBeNull();
    expect(plain.priority).toBe('medium');
  });

  it('quick add on the dashboard turns "read ch 4 tomorrow" into a real task', () => {
    App.go('dashboard');
    const input = document.getElementById('dashQuickTitle');
    expect(input).toBeTruthy();
    input.value = 'read ch 4 tomorrow';
    document.getElementById('dashQuickBtn').click();
    const today = Utils.todayStr();
    const saved = Store.get().tasks.find(t => t.title === 'read ch 4');
    expect(saved).toBeTruthy();
    expect(saved.dueDate).toBe(Utils.addDays(today, 1));
    Store.deleteTask(saved.id);
  });
});

describe('v2.12.0 daily dashboard quote', () => {
  it('quoteOfDay is deterministic and changes from one day to the next', () => {
    const a1 = Utils.quoteOfDay('2026-12-08');
    const a2 = Utils.quoteOfDay('2026-12-08');
    const b = Utils.quoteOfDay('2026-12-09');
    expect(a1.text).toBe(a2.text);
    expect(a1.text).not.toBe(b.text);
    expect(a1.text.length).toBeGreaterThan(5);
    expect(a1.icon.length).toBeGreaterThan(0);
  });

  it('the dashboard renders a non-empty quote', () => {
    App.go('dashboard');
    const el = document.getElementById('dashQuote');
    expect(el).toBeTruthy();
    expect(el.textContent.trim().length).toBeGreaterThan(3);
  });
});

describe('v2.12.0 Today\'s game plan (AI briefing with offline fallback)', () => {
  it('clicking the button opens the briefing modal with real context even when the AI is unreachable', async () => {
    App.go('dashboard');
    Store.saveTask({ title: 'History worksheet ZEBRA', dueDate: Utils.todayStr(), priority: 'high' });
    document.getElementById('dashBriefing').click();
    await tick(60);
    expect(UI.modalIsOpen()).toBe(true);
    const modal = [...document.querySelectorAll('.modal')].pop();
    expect(modal.textContent).toContain('History worksheet ZEBRA');
    expect(modal.textContent).toContain('Due today');
    UI.closeModal();
    Store.deleteTask(Store.get().tasks.find(t => t.title === 'History worksheet ZEBRA').id);
  });
});

describe('v2.12.0 transfer code (move planner between devices)', () => {
  it('encode/decode round-trips a full state and rejects garbage', () => {
    const state = Store.get();
    const code = Utils.encodeTransferCode(state);
    expect(code.startsWith('MOMENTUM1.')).toBe(true);
    const back = Utils.decodeTransferCode(code);
    expect(Array.isArray(back.tasks)).toBe(true);
    expect(back.tasks.length).toBe(state.tasks.length);
    expect(back.classes.length).toBe(state.classes.length);
    expect(Utils.decodeTransferCode('hello world')).toBeNull();
    expect(Utils.decodeTransferCode('MOMENTUM1.!!!not-base64!!!')).toBeNull();
    expect(Utils.decodeTransferCode('')).toBeNull();
  });

  it('Settings: export creates a code, import replaces this device with the code contents', async () => {
    App.go('settings');
    const box = document.getElementById('transferCode');
    const exportBtn = document.getElementById('transferExport');
    const importBtn = document.getElementById('transferImport');
    expect(box && exportBtn && importBtn).toBeTruthy();

    exportBtn.click();
    const code = box.value;
    expect(code.startsWith('MOMENTUM1.')).toBe(true);

    /* pretend time passed: a stray task lands on this device */
    Store.saveTask({ title: 'STRAY-on-this-device', dueDate: Utils.todayStr() });
    expect(Store.get().tasks.some(t => t.title === 'STRAY-on-this-device')).toBe(true);

    box.value = code;
    importBtn.click();
    await tick(20);
    const confirmBtn = [...document.querySelectorAll('.modal-foot .btn')].find(b => b.textContent.includes('Import & replace'));
    expect(confirmBtn).toBeTruthy();
    confirmBtn.click();
    await tick(60);

    expect(Store.get().tasks.some(t => t.title === 'STRAY-on-this-device')).toBe(false);
    const back = Utils.decodeTransferCode(code);
    expect(Store.get().tasks.length).toBe(back.tasks.length);
    expect(UI.modalIsOpen()).toBe(false);
  });
});

describe('v2.12.0 stronger passwords', () => {
  it('new passwords must be at least 8 characters (sign-up, change, reset)', () => {
    expect(Auth.createProfile({ name: 'Shorty', username: 'shorty1', email: 'shorty1@example.com', password: 'short12' }).error).toContain('at least 8');
    expect(Auth.createProfile({ name: 'Oksize', username: 'oksize1', email: 'oksize1@example.com', password: 'longenough1' }).profile).toBeTruthy();
  });

  it('existing (legacy) accounts still work and are upgraded to 50,000 rounds on sign-in', () => {
    const res = Auth.createProfile({ name: 'Legacy Person', username: 'legacypw', email: 'legacy@example.com', password: 'legacy123' });
    expect(res.profile).toBeTruthy();
    /* simulate an old profile: 250-round hash and no rounds field */
    const key = 'momentum.profiles.v1';
    const list = JSON.parse(dom.window.localStorage.getItem(key));
    const prof = list.find(p => p.id === res.profile.id);
    prof.rounds = undefined;
    prof.passHash = Auth.hash('legacy123', prof.salt);
    dom.window.localStorage.setItem(key, JSON.stringify(list));

    expect(Auth.login('legacypw', 'wrongpass')).toBe(false);
    expect(Auth.login('legacypw', 'legacy123')).toBe(true);
    const upgraded = Auth.profiles().find(p => p.id === res.profile.id);
    expect(upgraded.rounds).toBe(Auth.HASH_ROUNDS);
    expect(upgraded.passHash).toBe(Auth.hash('legacy123', upgraded.salt));
  });
});
