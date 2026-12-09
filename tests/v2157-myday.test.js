/* v2.15.7: scheduled assignments (board's "when do you want to do it?") are
   saved in My day — timed ones land in the hour grid, untimed ones in the
   anytime list — and the scheduler takes an optional start time. */
import { describe, it, expect, beforeAll } from 'vitest';
import { bootApp } from './helpers/boot.js';
const boot = await bootApp();
const w = boot.dom.window;
const document = w.document;
const App = w.App;
const Store = w.Store;
const Utils = w.Utils;

const click = (el) => el && el.dispatchEvent(new w.Event('click', { bubbles: true, cancelable: true }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => { await sleep(30); });

describe('v2.15.7 scheduled work in My day + optional time', () => {
  it('a scheduled assignment with a start time appears in My day at that hour', async () => {
    const today = Utils.todayStr();
    const t = Store.saveTask({ title: 'Zebra math worksheet', startDate: today, startTime: '09:00' });
    App.go('daily');
    await sleep(30);
    const zone = document.querySelector('#timeGrid .drop-zone[data-hour="9"]');
    expect(zone, '9am hour row exists').toBeTruthy();
    expect(zone.textContent).toContain('Zebra math worksheet');
    expect(Store.getTask(t.id).startTime).toBe('09:00');
  });

  it('a scheduled assignment without a time appears in the anytime list', async () => {
    const today = Utils.todayStr();
    Store.saveTask({ title: 'Zebra history reading', startDate: today });
    App.go('daily');
    await sleep(30);
    const list = document.getElementById('allDayList');
    expect(list, 'anytime list exists').toBeTruthy();
    expect(list.textContent).toContain('Zebra history reading');
  });

  it('the scheduler saves the optional start time with the work day', async () => {
    const today = Utils.todayStr();
    const t = Store.saveTask({ title: 'Zebra science poster', dueDate: Utils.addDays(today, 10) });
    Store.saveTask({ ...t, startDate: today, startTime: null });
    expect(Store.getTask(t.id).startTime).toBe(null);
    Store.saveTask({ ...Store.getTask(t.id), startTime: '15:30' });
    const saved = Store.getTask(t.id);
    expect(saved.startDate).toBe(today);
    expect(saved.startTime).toBe('15:30');
  });

  it('the agenda shows the scheduled work day and keeps it out of No deadline', async () => {
    const today = Utils.todayStr();
    Store.saveTask({ title: 'Zebra solo project', startDate: Utils.addDays(today, 5) });
    App.go('agenda');
    await sleep(30);
    const body = document.getElementById('agendaBody');
    expect(body.textContent).toContain('Zebra solo project');
    const undatedIdx = [...body.children].findIndex(el => el.textContent.includes('No deadline'));
    if (undatedIdx !== -1) {
      const after = [...body.children].slice(undatedIdx).map(el => el.textContent).join('\n');
      expect(after).not.toContain('Zebra solo project');
    }
  });
});
