/* Shared full-app boot for jsdom tests: DOM stubs, seeded profile, every module
   imported onto globalThis exactly like the real page does. Returns the pieces
   tests need. Usage:
     import { bootApp } from './helpers/boot.js';
     const { dom, Store, UI, App } = await bootApp(); */
import { JSDOM } from 'jsdom';

export async function bootApp() {
  const html = await (await import('node:fs')).promises.readFile(new URL('../../index.html', import.meta.url), 'utf8');
  const dom = new JSDOM(html, { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'outside-only' });

  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
  globalThis.localStorage = dom.window.localStorage;
  globalThis.HTMLCanvasElement = dom.window.HTMLCanvasElement;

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

  await import('../../js/icons.js');
  await import('../../js/utils.js');
  await import('../../js/cryptoutil.js');
  await import('../../js/auth.js');
  globalThis.Utils = dom.window.Utils;
  globalThis.Auth = dom.window.Auth;
  globalThis.H = dom.window.H;
  await import('../../js/storage.js');
  await import('../../js/attstore.js');
  await import('../../js/store.js');
  await import('../../js/priority.js');
  await import('../../js/planner.js');
  await import('../../js/practice.js');
  await import('../../js/ai.js');
  await import('../../js/timer.js');
  await import('../../js/music.js');
  await import('../../js/charts.js');
  await import('../../js/reminders.js');
  await import('../../js/nownext.js');
  await import('../../js/carryover.js');
  await import('../../js/timeline.js');
  await import('../../js/conflictfix.js');
  await import('../../js/ui.js');
  await import('../../js/assistant.js');
  await import('../../js/voice.js');
  await import('../../js/views/dashboard.js');
  await import('../../js/views/classes.js');
  await import('../../js/views/activities.js');
  await import('../../js/views/exams.js');
  await import('../../js/views/tasks.js');
  await import('../../js/views/dates.js');
  await import('../../js/views/daily.js');
  await import('../../js/views/board.js');
  await import('../../js/views/monthly.js');
  await import('../../js/views/notes.js');
  await import('../../js/views/agenda.js');
  await import('../../js/views/analytics.js');
  await import('../../js/views/study.js');
  await import('../../js/views/practiceui.js');
  await import('../../js/views/settings.js');
  /* Keep tests offline and deterministic: the AI helper must never hit the network. */
  if (dom.window.Assistant) dom.window.Assistant.raw = () => Promise.reject(new Error('offline (test)'));
  for (const k of ['Icon', 'Utils', 'H', 'Storage', 'AttStore', 'Store', 'Priority', 'Planner', 'AI', 'Timer', 'Charts', 'Reminders', 'UI', 'Assistant', 'Voice', 'Views', 'Music', 'Practice', 'PracticeUI', 'CryptoUtil', 'NowNext', 'Carryover', 'Timeline', 'ConflictFix']) {
    globalThis[k] = dom.window[k];
  }
  await import('../../js/app.js');
  /* settings.js renders App.version, so the app object must be reachable as a bare global too. */
  if (dom.window.App) globalThis.App = dom.window.App;

  const w = dom.window;
  return {
    dom,
    window: w,
    document: w.document,
    App: w.App,
    Store: w.Store,
    UI: w.UI,
    Utils: w.Utils,
    Storage: w.Storage,
    AttStore: w.AttStore,
    Reminders: w.Reminders,
    Practice: w.Practice,
    PracticeUI: w.PracticeUI,
    Assistant: w.Assistant,
    AI: w.AI,
    Views: w.Views
  };
}
