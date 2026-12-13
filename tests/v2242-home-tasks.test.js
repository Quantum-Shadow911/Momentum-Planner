/* v2.24.2 — "Home & other tasks" glitch fix.
   The personal view is a preset over the tasks list (cls='none'). Two bugs:
   1) The preset leaked in BOTH directions — after visiting Home & other tasks
      the cls='none' filter stayed stuck, so school assignments silently
      vanished from the To-do list; and stale To-do filters (search, class,
      category, tags) used to shrink the Home page.
   2) "New task" on the Home page filed new chores under the School category
      by default. */
import { describe, it, expect, beforeEach } from 'vitest';
import { bootApp } from './helpers/boot.js';
const { Store, dom } = await bootApp();
const w = dom.window;
const Utils = w.Utils;
const Views = w.Views;
const UI = w.UI;

const HOST = () => w.document.getElementById('viewHost') || w.document.body;

function renderTasks() { Views.tasks.render(HOST()); return HOST().textContent; }
function goPersonal() { /* exactly what App.go('personal') does */
  Views.tasks.preset({ status: 'open', cls: 'none', sub: '', mode: 'personal' });
  return renderTasks();
}
function goTodo() { /* exactly what App.go('tasks') does */
  Views.tasks.preset({ mode: '' });
  return renderTasks();
}

function seedTasks() {
  const cls = Store.saveClass({ name: 'Math', slots: [] });
  const school = Store.saveTask({ title: 'Algebra worksheet', classId: cls.id, dueDate: Utils.addDays(Utils.todayStr(), 2) });
  const home = Store.saveTask({ title: 'Clean my room' });
  return { cls, school, home };
}

describe('v2.24.2 — filters never leak between Home & other tasks and the To-do list', () => {
  beforeEach(() => { seedTasks(); });

  it('school tasks come back on the To-do list after visiting Home & other tasks', () => {
    const { school, home } = seedTasks();
    /* the personal page shows home tasks and hides school work */
    const homeHtml = goPersonal();
    expect(homeHtml).toContain('Clean my room');
    expect(homeHtml).not.toContain('Algebra worksheet');
    /* back to the To-do list: BOTH tasks are visible again */
    const todoHtml = goTodo();
    expect(todoHtml).toContain('Algebra worksheet');
    expect(todoHtml).toContain('Clean my room');
    expect(Store.getTask(school.id).title).toBe('Algebra worksheet'); /* data untouched */
    expect(home).toBeTruthy();
  });

  it('stale To-do filters (class, search, category) do not shrink the Home page', () => {
    const { cls } = seedTasks();
    /* user filtered the To-do list before wandering to the Home page */
    Views.tasks.preset({ cls: cls.id, q: 'algebra', prio: 'urgent', tag: '', cat: '' });
    renderTasks();
    const homeHtml = goPersonal();
    expect(homeHtml).toContain('Home & other tasks');
    expect(homeHtml).toContain('Clean my room');
    /* and the To-do list is clean again afterwards */
    const todoHtml = goTodo();
    expect(todoHtml).toContain('Algebra worksheet');
  });

  it('changing a filter inside a view still clears the personal mode (existing behavior)', () => {
    goPersonal();
    const sel = HOST().querySelector('#fPrio');
    sel.value = 'high';
    sel.dispatchEvent(new w.Event('change', { bubbles: true }));
    /* renderList() cleared filters.mode; the next full render shows the normal title */
    expect(renderTasks()).toContain('To-do list');
  });
});

describe('v2.24.2 — new tasks from the Home page are personal, not school', () => {
  beforeEach(() => { seedTasks(); });

  it('the New task editor on Home & other tasks defaults to a non-school category', () => {
    goPersonal();
    HOST().querySelector('#newTaskBtn').click();
    const sel = w.document.querySelector('.modal select[name="categoryId"], [role="dialog"] select[name="categoryId"]') ||
      w.document.querySelector('select[name="categoryId"]');
    expect(sel).toBeTruthy();
    expect(sel.value).not.toBe('cat-school');
    UI.closeModal();
  });

  it('the New task editor on the To-do list keeps the existing default', () => {
    goTodo();
    HOST().querySelector('#newTaskBtn').click();
    const sel = w.document.querySelector('select[name="categoryId"]');
    expect(sel).toBeTruthy();
    expect(sel.value).toBe('cat-school');
    UI.closeModal();
  });
});
