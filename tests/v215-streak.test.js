/* v2.15.0: dashboard streak — finishing work or study sessions on consecutive
   days builds a streak chip on the dashboard. */
import { describe, it, expect, beforeAll } from 'vitest';
import { bootApp } from './helpers/boot.js';
const boot = await bootApp();
const w = boot.dom.window;
const document = w.document;
const App = w.App;
const Store = w.Store;
const Utils = w.Utils;
globalThis.App = App;
globalThis.Utils = Utils;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => { await sleep(30); });

describe('dashboard streak (v2.15.0)', () => {
  it('no streak chip when nothing has been finished', async () => {
    App.go('dashboard');
    await sleep(30);
    expect(document.querySelector('.streak-chip')).toBeNull();
  });

  it('finishing a task today shows a 1-day streak', async () => {
    const t = Store.saveTask({ title: 'Streak probe', dueDate: Utils.todayStr() });
    Store.toggleTask(t.id);
    App.go('dashboard');
    await sleep(30);
    const chip = document.querySelector('.streak-chip');
    expect(chip, 'streak chip appears').toBeTruthy();
    expect(chip.textContent).toContain('1-day streak');
  });

  it('completing on an earlier day but not today shows no chip (streak broken)', async () => {
    Store.replaceState(Storage.emptyState());
    const t = Store.saveTask({ title: 'Old work', dueDate: Utils.addDays(Utils.todayStr(), -3) });
    Store.toggleTask(t.id);
    const state = Store.get();
    state.tasks[0].completedAt = new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString();
    Store.replaceState(state);
    App.go('dashboard');
    await sleep(30);
    expect(document.querySelector('.streak-chip')).toBeNull();
  });
});
