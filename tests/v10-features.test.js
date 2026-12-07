/* Full-app smoke test: boots the real UI in jsdom and exercises every view. */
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
dom.window.localStorage.setItem('momentum.profiles.v1', JSON.stringify([{ id: 'prof-test', name: 'Tester', icon: '🧪', salt: null, passHash: null, createdAt: '2026-01-01T00:00:00.000Z', keepSample: true }]));
dom.window.localStorage.setItem('momentum.session.v1', JSON.stringify({ profileId: 'prof-test' }));


/* jsdom has no canvas — stub a 2d context so charts render harmlessly */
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
await import('../js/blocker.js');
await import('../js/ui.js');
await import('../js/views/dashboard.js');
await import('../js/views/classes.js');
await import('../js/views/activities.js');
await import('../js/views/exams.js');
await import('../js/views/grades.js');
await import('../js/views/tasks.js');
await import('../js/views/dates.js');
await import('../js/views/daily.js');
await import('../js/views/monthly.js');
await import('../js/views/notes.js');
await import('../js/views/agenda.js');
await import('../js/views/analytics.js');
await import('../js/views/study.js');
await import('../js/views/settings.js');

for (const k of ['Utils', 'H', 'Storage', 'Store', 'Priority', 'Planner', 'AI', 'Timer', 'Charts', 'Reminders', 'Blocker', 'UI', 'Views']) {
  globalThis[k] = dom.window[k];
}
await import('../js/app.js');
globalThis.App = dom.window.App;

const App = dom.window.App; const Store = dom.window.Store; const UI = dom.window.UI; const Views = dom.window.Views;

describe('v2.10.0 features', () => {
  it('focus shield: cleans sites, timed blocks activate and expire, schedules normalize', () => {
    expect(Blocker.addSite('  https://www.TikTok.com/foryou ')).toBe('tiktok.com');
    expect(Blocker.addSite('tiktok.com')).toBe('tiktok.com'); /* no duplicates */
    Blocker.addSite('youtube.com');
    const b = Store.get().settings.blocker;
    expect(b.sites).toEqual(['tiktok.com', 'youtube.com']);
    Blocker.blockFor(30);
    expect(Blocker.status().active).toBe(true);
    expect(Blocker.status().timedLeft).toBeGreaterThan(28);
    Blocker.stop();
    expect(Blocker.status().active).toBe(false);
    /* repeating schedule: Mon 19:00-21:00 */
    const sched = Blocker.addSchedule([1], '19:00', '21:00');
    expect(sched).toBeTruthy();
    const st2 = Store.get().settings.blocker.schedules;
    expect(st2.length).toBe(1);
    expect(st2[0].days).toEqual([1]);
    Blocker.removeSchedule(st2[0].id);
    expect(Store.get().settings.blocker.schedules.length).toBe(0);
    Blocker.removeSite('tiktok.com');
    Blocker.removeSite('youtube.com');
  });

  it('grades: save, average, letter grades, and the page renders', () => {
    App.go('classes');
    const sci = Store.get().classes[0];
    Store.saveGrade({ title: 'Chapter 1 Test', score: 92, max: 100, classId: sci.id, kind: 'test' });
    Store.saveGrade({ title: 'HW 3', score: 18, max: 20, classId: sci.id, kind: 'homework' });
    const g = Store.saveGrade({ title: 'Bad score', score: 999, max: 100, classId: sci.id });
    expect(g).toBeNull(); /* score above max rejected */
    const avg = Views.grades.classAvg(Store.get().grades, sci.id);
    expect(avg).toBe(91.7);
    expect(Views.grades.letterFor(91.7)).toBe('A-');
    expect(Views.grades.letterFor(55)).toBe('F');
    App.go('grades');
    const html = document.getElementById('viewHost').innerHTML;
    expect(html).toContain('Chapter 1 Test');
    expect(html).toContain('Overall average');
    expect(document.getElementById('viewHost').textContent).toContain('A-');
    Store.get().grades.slice().forEach(x => Store.deleteGrade(x.id));
    expect(Store.get().grades.length).toBe(0);
  });

  it('notes & docs: create, autosave via saveNote, pin, and render', () => {
    App.go('notes');
    const saved = Store.saveNote({ title: 'Essay draft', body: 'The Gatsby era was…', pinned: true });
    expect(saved.id).toBeTruthy();
    App.go('notes');
    const html = document.getElementById('viewHost').innerHTML;
    expect(html).toContain('Essay draft');
    expect(html).toContain('📌');
    const before = Store.get().notes.length;
    Views.notes.openEditor(saved.id);
    expect(UI.modalIsOpen()).toBe(true);
    document.getElementById('docTitle').value = 'Essay draft v2';
    document.getElementById('docBody').value = 'Updated body text';
    [...document.querySelectorAll('.modal-foot .btn')].find(b => b.textContent === 'Done').click();
    expect(UI.modalIsOpen()).toBe(false);
    expect(Store.get().notes.length).toBe(before);
    const updated = Store.get().notes.find(n => n.id === saved.id);
    expect(updated.title).toBe('Essay draft v2');
    expect(updated.body).toBe('Updated body text');
    Store.deleteNote(saved.id);
  });

  it('cursor glow can be turned off from settings', () => {
    App.go('settings');
    const sel = document.getElementById('setCursorGlow');
    expect(sel).toBeTruthy();
    sel.value = 'off';
    sel.dispatchEvent(new dom.window.Event('change'));
    expect(Store.get().settings.cursorGlow).toBe(false);
    expect(document.documentElement.dataset.cursorGlow).toBe('off');
    sel.value = 'on';
    sel.dispatchEvent(new dom.window.Event('change'));
    expect(Store.get().settings.cursorGlow).toBe(true);
    expect(document.documentElement.dataset.cursorGlow).toBe('on');
  });

  it('AI can build flashcards from plain notes (built-in fallback)', () => {
    const text = 'Photosynthesis is the process plants use to turn sunlight into energy. Chlorophyll is the green pigment that captures light. Mitochondria are the powerhouses of the cell.';
    const cards = AI.flashcardsFromText(text, 10);
    expect(cards.length).toBeGreaterThan(0);
    expect(cards[0].front).toBeTruthy();
    expect(cards[0].back).toBeTruthy();
  });

  it('plan my whole week adds study sessions around the daily limit', () => {
    const cls = Store.get().classes[0];
    Store.saveTask({ title: 'Big essay for plan test', classId: cls.id, dueDate: Utils.addDays(Utils.todayStr(), 5), estimateMin: 120, priority: 'high' });
    const task = Store.get().tasks.find(t => t.title === 'Big essay for plan test');
    expect(task).toBeTruthy();
    App.go('dashboard');
    document.getElementById('dashPlanWeek').click();
    const modal = [...document.querySelectorAll('.modal')].pop();
    expect(modal).toBeTruthy();
    const apply = [...document.querySelectorAll('.modal-foot .btn')].find(b => b.textContent.includes('Add'));
    if (apply) {
      apply.click();
      const updated = Store.getTask(task.id);
      expect(updated.sessions.length).toBeGreaterThan(0);
    } else {
      /* nothing to plan — modal says so */
      expect(modal.textContent).toContain('nothing');
    }
    UI.closeModal();
    Store.deleteTask(task.id);
  });

  it('task items show a class-colored stripe', () => {
    const cls = Store.get().classes[0];
    const t = Store.saveTask({ title: 'Stripe test task', classId: cls.id });
    App.go('tasks');
    const row = [...document.querySelectorAll('.task-item')].find(x => x.textContent.includes('Stripe test task'));
    expect(row).toBeTruthy();
    expect(row.style.boxShadow).toContain('3px 0px inset');
    Store.deleteTask(t.id);
  });

  it('workload meter renders on the dashboard', () => {
    App.go('dashboard');
    const el = document.getElementById('dashWorkload');
    expect(el).toBeTruthy();
    expect(el.textContent).toContain('daily limit');
  });
});

describe('v2.10.1 fixes', () => {
  it('class detail page (reached from the dashboard) has a working Delete button', () => {
    App.go('dashboard');
    const row = document.querySelector('.period-row');
    expect(row).toBeTruthy();
    row.click();
    const host = document.getElementById('viewHost');
    expect(host.querySelector('h2').textContent).toContain(Store.get().classes[0].name);
    const delBtn = host.querySelector('#cpDelete');
    expect(delBtn).toBeTruthy();
    delBtn.click();
    const confirmBtn = [...document.querySelectorAll('.modal-foot .btn')].find(b => b.textContent === 'Delete');
    expect(confirmBtn).toBeTruthy();
    const name = Store.get().classes[0].name;
    const countBefore = Store.get().classes.length;
    confirmBtn.click();
    return new Promise(r => setTimeout(r, 30)).then(() => {
      expect(UI.modalIsOpen()).toBe(false);
      expect(Store.get().classes.length).toBe(countBefore - 1);
      expect(Store.get().classes.some(c => c.name === name)).toBe(false);
    });
  });
});
