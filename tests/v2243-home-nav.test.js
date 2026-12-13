/* v2.24.3 — clicking "Home & other tasks" in the sidebar must land on (and
   highlight) Home & other tasks. 'personal' renders the tasks view internally,
   but the nav selection used to jump to "To-do list" because the sidebar
   highlighted the rendered view id instead of the nav identity. */
import { describe, it, expect } from 'vitest';
import { bootApp } from './helpers/boot.js';
const { Store, dom } = await bootApp();
const w = dom.window;
const Utils = w.Utils;

const doc = w.document;
const navBtn = (id) => [...doc.querySelectorAll('#sideNav [data-view]')].find(b => b.dataset.view === id);
const activeNav = () => [...doc.querySelectorAll('#sideNav .nav-item.active')].map(b => b.textContent.trim());
const headTitle = () => (doc.querySelector('#viewHost .page-head h2') || {}).textContent || '';

describe('v2.24.3 — the sidebar lands on Home & other tasks when clicked', () => {
  it('clicking Home & other tasks highlights Home & other tasks, not To-do list', () => {
    const cls = Store.saveClass({ name: 'Math', slots: [] });
    Store.saveTask({ title: 'Algebra worksheet', classId: cls.id, dueDate: Utils.addDays(Utils.todayStr(), 2) });
    Store.saveTask({ title: 'Clean my room' });

    const btn = navBtn('personal');
    expect(btn).toBeTruthy();
    btn.click();

    expect(doc.getElementById('topbarTitle').textContent).toBe('Home & other tasks');
    expect(headTitle()).toBe('Home & other tasks');
    expect(activeNav()).toEqual(['Home & other tasks']);
    expect(navBtn('personal').getAttribute('aria-current')).toBe('page'); /* nav re-renders after go() */
    /* the page itself is still the personal filter: school work hidden */
    const list = doc.querySelector('#taskList').textContent;
    expect(list).toContain('Clean my room');
    expect(list).not.toContain('Algebra worksheet');
  });

  it('clicking To-do list highlights To-do list and shows everything again', () => {
    navBtn('tasks').click();
    expect(activeNav()).toEqual(['To-do list']);
    expect(headTitle()).toBe('To-do list');
    const list = doc.querySelector('#taskList').textContent;
    expect(list).toContain('Clean my room');
    expect(list).toContain('Algebra worksheet');
  });

  it('other views keep highlighting themselves (no regression)', () => {
    navBtn('dashboard').click();
    expect(activeNav()).toEqual(['Dashboard']);
    navBtn('daily').click();
    expect(activeNav()).toEqual(['My day']);
  });
});
