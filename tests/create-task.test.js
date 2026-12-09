/* Regression: every create-task entry point works, and save failures are visible instead of silent. */
import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import { bootApp } from './helpers/boot.js';
const boot = await bootApp();
const dom = boot.dom;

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
