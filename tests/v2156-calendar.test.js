/* v2.15.6: scheduled assignments (board's Scheduled column) appear on their
   work day in the monthly calendar, and repeating tasks show their full repeat
   schedule as future occurrences. */
import { describe, it, expect, beforeAll } from 'vitest';
import { bootApp } from './helpers/boot.js';
const boot = await bootApp();
const w = boot.dom.window;
const document = w.document;
const App = w.App;
const Store = w.Store;
const Utils = w.Utils;
const Priority = w.Priority;

const click = (el) => el && el.dispatchEvent(new w.Event('click', { bubbles: true, cancelable: true }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => { await sleep(30); });

function cellForDay(dayNum) {
  const grid = document.getElementById('calGrid');
  return [...grid.children].find(c => !c.className.includes('other-month') && c.querySelector('.cal-day-num').textContent === String(dayNum));
}

describe('v2.15.6 calendar scheduling + repeat schedule', () => {
  it('a scheduled assignment shows on its work day in the calendar and day dialog', async () => {
    const today = Utils.todayStr();
    Store.saveTask({ title: 'Zebra essay work day', classId: null, assignmentType: 'essay', dueDate: Utils.addDays(today, 20), startDate: today.slice(0, 8) + '01' });
    App.go('dates');
    await sleep(30);
    const cell = cellForDay(1);
    expect(cell, 'day-1 cell is in the grid').toBeTruthy();
    const chip = [...cell.querySelectorAll('.cal-ev-work')].find(x => x.textContent.includes('Zebra essay work day'));
    expect(chip, 'work-day chip shows on the scheduled day').toBeTruthy();
    click(cell);
    await sleep(30);
    const dialog = document.getElementById('modalRoot');
    expect(dialog.textContent).toContain('Work on it this day');
    expect(dialog.textContent).toContain('Zebra essay work day');
    [...document.querySelectorAll('#modalRoot button')].find(b => b.textContent === 'Close').click();
    await sleep(30);
  });

  it('repeating tasks show their repeat schedule on future dates with the repeat label', async () => {
    const today = Utils.todayStr();
    Store.saveTask({ title: 'Zebra weekly quiz', classId: null, assignmentType: 'quiz', dueDate: today.slice(0, 8) + '02', recurrence: { type: 'weekly', interval: 1 } });
    App.go('dates');
    await sleep(30);
    const grid = document.getElementById('calGrid');
    expect(grid.textContent).toContain('Zebra weekly quiz');
    expect((grid.innerHTML.match(/data-icon="repeat"/g) || []).length, 'multiple repeat occurrences').toBeGreaterThanOrEqual(2);
    const dueCell = cellForDay(2);
    expect(dueCell, 'due-day cell exists').toBeTruthy();
    click(dueCell);
    await sleep(30);
    const repeatChip = [...document.querySelectorAll('#calGrid .cal-ev-repeat')].find(x => x.textContent.includes('Zebra weekly quiz'));
    expect(repeatChip, 'future occurrence is marked as a repeat').toBeTruthy();
    [...document.querySelectorAll('#modalRoot button')].find(b => b.textContent === 'Close').click();
    await sleep(30);
  });

  it('Priority exposes workOn and repeatsOn for the calendar', () => {
    const state = Store.get();
    const today = Utils.todayStr();
    const workDay = Utils.addDays(today, 5);
    Store.saveTask({ title: 'Priority work check', dueDate: Utils.addDays(today, 15), startDate: workDay });
    Store.saveTask({ title: 'Priority repeat check', dueDate: today, recurrence: { type: 'daily', interval: 2 } });
    expect(Priority.workOn(state, workDay).map(t => t.title)).toContain('Priority work check');
    const occurrences = Priority.repeatsOn(state, Utils.addDays(today, 2));
    expect(occurrences.map(t => t.title)).toContain('Priority repeat check');
    expect(Priority.repeatsOn(state, today).filter(t => t.title === 'Priority repeat check').length, 'base date not duplicated').toBe(0);
  });
});
