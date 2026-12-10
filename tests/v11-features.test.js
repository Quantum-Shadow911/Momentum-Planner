/* v2.13.0 feature tests: natural-language quick add, daily quote, AI briefing
   fallback, transfer code (move between devices), auth hardening. */
import { describe, it, expect, beforeAll } from 'vitest';
import { bootApp } from './helpers/boot.js';
const boot = await bootApp();
const dom = boot.dom;
globalThis.App = dom.window.App;
const App = globalThis.App;
const Store = globalThis.Store;
const Utils = globalThis.Utils;
const Auth = globalThis.Auth;

beforeAll(() => {
  expect(App).toBeTruthy();
});

const tick = (ms = 30) => new Promise(r => setTimeout(r, ms));

describe('v2.13.0 natural-language quick add (parseQuickTask)', () => {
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

describe('v2.13.0 daily dashboard quote', () => {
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

describe('v2.13.0 Today\'s game plan (AI briefing with offline fallback)', () => {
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

describe('v2.13.0 transfer code (move planner between devices)', () => {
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
    await tick(50);
    /* the optional passphrase prompt appears first; confirm with an empty passphrase */
    const codeOk = [...document.querySelectorAll('.modal-foot .btn')].find(b => b.textContent.includes('Create code'));
    expect(codeOk, 'passphrase prompt appears').toBeTruthy();
    codeOk.click();
    await tick(50);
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

describe('v2.13.0 stronger passwords', () => {
  it('new passwords must be at least 8 characters (sign-up, change, reset)', async () => {
    expect((await Auth.createProfile({ name: 'Shorty', username: 'shorty1', email: 'shorty1@example.com', password: 'short12' })).error).toContain('at least 8');
    expect((await Auth.createProfile({ name: 'Oksize', username: 'oksize1', email: 'oksize1@example.com', password: 'longenough1' })).profile).toBeTruthy();
  });

  it('existing (pre-PBKDF2) accounts still work and are upgraded to Web Crypto PBKDF2 on sign-in', async () => {
    const res = await Auth.createProfile({ name: 'Legacy Person', username: 'legacypw', email: 'legacy@example.com', password: 'legacy123' });
    expect(res.profile).toBeTruthy();
    /* simulate an old profile: homemade iterated hash, no kdf field */
    const key = 'momentum.profiles.v1';
    const list = JSON.parse(dom.window.localStorage.getItem(key));
    const prof = list.find(p => p.id === res.profile.id);
    prof.kdf = undefined;
    prof.iterations = undefined;
    prof.passHash = Auth.hash('legacy123', prof.salt);
    dom.window.localStorage.setItem(key, JSON.stringify(list));

    expect(await Auth.login('legacypw', 'wrongpass')).toBe(false);
    expect(await Auth.login('legacypw', 'legacy123')).toBe(true);
    const upgraded = Auth.profiles().find(p => p.id === res.profile.id);
    expect(upgraded.kdf).toBe('pbkdf2-sha256');
    expect(upgraded.passHash).not.toBe(Auth.hash('legacy123', upgraded.salt));
  });
});
