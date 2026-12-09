/* Regression: every create-task entry point works, and save failures are visible instead of silent. */
import { describe, it, expect, beforeAll, afterEach } from 'vitest';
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

dom.window.localStorage.setItem('momentum.profiles.v1', JSON.stringify([{ id: 'prof-test', name: 'Tester', icon: '🧪', salt: null, passHash: null, createdAt: '2026-01-01T00:00:00.000Z', keepSample: true }]));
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
await import('../js/music.js');
await import('../js/charts.js');
await import('../js/reminders.js');
await import('../js/ui.js');
await import('../js/assistant.js');
await import('../js/practice.js');
await import('../js/views/dashboard.js');
await import('../js/views/classes.js');
await import('../js/views/activities.js');
await import('../js/views/exams.js');
await import('../js/views/tasks.js');
await import('../js/views/dates.js');
await import('../js/views/daily.js');
await import('../js/views/board.js');
await import('../js/views/monthly.js');
await import('../js/views/notes.js');
await import('../js/views/agenda.js');
await import('../js/views/analytics.js');
await import('../js/views/study.js');
await import('../js/views/practiceui.js');
await import('../js/views/settings.js');
for (const k of ['Utils', 'H', 'Storage', 'Store', 'Priority', 'Planner', 'AI', 'Timer', 'Charts', 'Reminders', 'UI', 'Views', 'Music', 'Practice', 'PracticeUI', 'Assistant']) {
  globalThis[k] = dom.window[k];
}
await import('../js/app.js');

const doc = dom.window.document;
const Store = dom.window.Store;
const App = dom.window.App;

const modalButtons = () => [...doc.querySelectorAll('.modal-foot .btn')];
const btnByLabel = (re) => modalButtons().find(b => re.test(b.textContent));

beforeAll(async () => {
  await App.boot();
});

const realSaveTask = Store.saveTask;
afterEach(() => {
  Store.saveTask = realSaveTask;
  dom.window.UI.closeModal();
});

describe('creating tasks', () => {
  it('header ＋ New task opens quick add and saves the task', () => {
    const before = Store.get().tasks.length;
    doc.getElementById('quickAddBtn').click();
    expect(doc.getElementById('qaTitle')).toBeTruthy();
    doc.getElementById('qaTitle').value = 'Quick add regression task';
    btnByLabel(/Add task/).click();
    expect(Store.get().tasks.length).toBe(before + 1);
    expect(Store.get().tasks.some(t => t.title === 'Quick add regression task')).toBe(true);
  });

  it('Tasks view ＋ New task opens the editor and Create task saves it', () => {
    const before = Store.get().tasks.length;
    [...doc.querySelectorAll('.nav-item')].find(b => b.dataset.view === 'tasks').click();
    doc.getElementById('newTaskBtn').click();
    const titleInput = doc.querySelector('.modal [name="title"]');
    expect(titleInput).toBeTruthy();
    titleInput.value = 'Editor regression task';
    btnByLabel(/Create task/).click();
    expect(Store.get().tasks.length).toBe(before + 1);
    expect(Store.get().tasks.some(t => t.title === 'Editor regression task')).toBe(true);
  });

  it('Assignment board ＋ New assignment opens the same editor', () => {
    [...doc.querySelectorAll('.nav-item')].find(b => b.dataset.view === 'board').click();
    expect(doc.getElementById('newTaskBtn')).toBeTruthy();
    doc.getElementById('newTaskBtn').click();
    expect(doc.querySelector('.modal [name="title"]')).toBeTruthy();
  });

  it('custom repeat without a due date is created anyway and anchored to today', () => {
    const before = Store.get().tasks.length;
    dom.window.UI.openTaskEditor();
    const m = name => doc.querySelector(`.modal [name="${name}"]`);
    m('title').value = 'Custom repeat, no due date';
    m('recurrenceType').value = 'custom';
    m('recurrenceType').dispatchEvent(new dom.window.Event('change'));
    m('recurrenceUnit').value = 'day';
    btnByLabel(/Create task/).click();
    expect(Store.get().tasks.length).toBe(before + 1);
    const t = Store.get().tasks[Store.get().tasks.length - 1];
    expect(t.recurrence.type).toBe('custom');
    expect(t.dueDate).toBe(dom.window.Utils.todayStr());
  });

  it('a thrown save error is shown in the editor instead of failing silently', () => {
    const before = Store.get().tasks.length;
    Store.saveTask = () => { throw new Error('QuotaExceededError'); };
    dom.window.UI.openTaskEditor();
    doc.querySelector('.modal [name="title"]').value = 'Doomed task';
    btnByLabel(/Create task/).click();
    expect(doc.getElementById('taskFormError').textContent).toMatch(/Could not save/i);
    expect(doc.querySelector('.modal [name="title"]')).toBeTruthy();
    expect(Store.get().tasks.length).toBe(before);
  });

  it('a rejected save (storage full) is shown in quick add instead of failing silently', () => {
    const before = Store.get().tasks.length;
    Store.saveTask = () => null;
    dom.window.UI.quickAdd();
    doc.getElementById('qaTitle').value = 'Doomed quick task';
    btnByLabel(/Add task/).click();
    expect(doc.getElementById('qaError').textContent).toMatch(/Could not save/i);
    expect(doc.getElementById('qaTitle')).toBeTruthy();
    expect(Store.get().tasks.length).toBe(before);
  });
});
