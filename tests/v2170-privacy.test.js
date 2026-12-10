/* v2.17.0 Phase 1 — reliability & privacy.
   - Privacy text is accurate: chat text, task/class details, study content,
     document text, screenshots and voice transcripts can go to the external
     AI provider.
   - Settings has AI privacy controls with confirmations before screenshots
     and documents are sent.
   - Settings no longer renders a duplicated "Automatic snapshots" section, and
     no view ships duplicate HTML IDs. */
import { describe, it, expect, beforeAll, vi } from 'vitest';
import { bootApp } from './helpers/boot.js';
const boot = await bootApp();
const w = boot.dom.window;
const document = w.document;
const App = w.App;
const Store = w.Store;
const Storage = w.Storage;
const Assistant = w.Assistant;
const UI = w.UI;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const click = (el) => el && el.dispatchEvent(new w.Event('click', { bubbles: true, cancelable: true }));

beforeAll(async () => { await sleep(50); });

describe('v2.17.0 privacy text', () => {
  it('the chat privacy note names the external AI provider, screenshots and details sent', async () => {
    Assistant.open();
    await sleep(50);
    const note = document.querySelector('.assistant-dialog .assistant-private-note');
    expect(note).toBeTruthy();
    expect(note.textContent).toContain('external AI provider');
    expect(note.textContent).toContain('screenshot');
    expect(note.textContent).toContain('AI privacy');
    [...document.querySelectorAll('#modalRoot button')].find(b => b.textContent === 'Close').click();
    await sleep(30);
  });

  it('the voice privacy note says voice transcripts go to the external AI provider', async () => {
    if (!w.Voice) return;
    w.Voice.open();
    await sleep(50);
    const note = document.querySelector('.assistant-dialog .assistant-private-note');
    expect(note).toBeTruthy();
    expect(note.textContent).toContain('voice transcripts');
    expect(note.textContent).toContain('external AI provider');
    w.Voice.close();
  });
});

describe('v2.17.0 AI privacy settings and confirmations', () => {
  it('Settings has an AI privacy card with two user-controlled confirmations', async () => {
    App.go('settings');
    await sleep(40);
    const shotSel = document.getElementById('aiConfirmScreenshots');
    const docSel = document.getElementById('aiConfirmDocuments');
    expect(shotSel, 'screenshot confirmation setting exists').toBeTruthy();
    expect(docSel, 'document confirmation setting exists').toBeTruthy();
    expect(shotSel.value).toBe('on');
    const card = shotSel.closest('.card');
    expect(card.textContent).toContain('AI privacy');
    expect(card.textContent).toContain('voice transcripts');

    shotSel.value = 'off';
    shotSel.dispatchEvent(new w.Event('change', { bubbles: true }));
    expect(Store.get().settings.aiConfirmScreenshots).toBe(false);
    shotSel.value = 'on';
    shotSel.dispatchEvent(new w.Event('change', { bubbles: true }));
    expect(Store.get().settings.aiConfirmScreenshots).toBe(true);
  });

  it('asks before a screenshot is uploaded, and cancelling sends nothing', async () => {
    Store.updateSettings({ aiConfirmScreenshots: true });
    const fetchSpy = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ reply: '[]' }) }));
    global.fetch = fetchSpy;
    Assistant.open();
    await sleep(30);
    const dialog = document.querySelector('.assistant-dialog');
    const file = new w.File(['PNG'], 'private.png', { type: 'image/png' });
    const drop = new w.Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', { value: { files: [file] } });
    dialog.dispatchEvent(drop);
    await sleep(100);
    const confirmTitle = document.querySelector('#modalRoot .modal-title, #modalRoot h3, #modalRoot [data-close]') ? document.getElementById('modalRoot').textContent : '';
    expect(document.getElementById('modalRoot').textContent).toContain('Send this screenshot to the AI?');
    const cancel = [...document.querySelectorAll('#modalRoot .modal-foot .btn, #modalRoot button')].find(b => b.textContent === 'Cancel');
    click(cancel);
    await sleep(200);
    expect(fetchSpy).not.toHaveBeenCalled();
    UI.closeModal();
    await sleep(30);
    Store.updateSettings({ aiConfirmScreenshots: false });
  });

  it('asks before document text is graded, and cancelling does not grade', async () => {
    Store.updateSettings({ aiConfirmDocuments: true });
    App.go('notes');
    await sleep(40);
    const newBtn = document.getElementById('newDoc') || [...document.querySelectorAll('#viewHost button')].find(b => /new|add/i.test(b.textContent));
    if (!newBtn) { Store.updateSettings({ aiConfirmDocuments: false }); return; }
    click(newBtn);
    await sleep(60);
    const gradeBtn = document.getElementById('docGrade');
    expect(gradeBtn, 'grade button exists in the document editor').toBeTruthy();
    const editor = document.querySelector('.doc-editor,[contenteditable="true"]');
    if (editor) editor.innerHTML = '<p>My private draft paragraph about photosynthesis.</p>';
    global.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ reply: '{"score":"8/10","glows":[],"grows":[]}' }) }));
    const callsBefore = global.fetch.mock.calls.length;
    click(gradeBtn);
    await sleep(100);
    expect(document.getElementById('modalRoot').textContent).toContain('Grade this document with the AI?');
    const cancel = [...document.querySelectorAll('#modalRoot button')].find(b => b.textContent === 'Cancel');
    click(cancel);
    await sleep(100);
    expect(global.fetch.mock.calls.length).toBe(callsBefore);
    UI.closeModal();
    await sleep(30);
    Store.updateSettings({ aiConfirmDocuments: false });
  });
});

describe('v2.17.0 settings structure', () => {
  it('renders the Automatic snapshots section exactly once (old duplicate removed)', async () => {
    App.go('settings');
    await sleep(40);
    const lists = document.querySelectorAll('#backupList');
    expect(lists).toHaveLength(1);
    const headings = [...document.querySelectorAll('#viewHost h4')].filter(h => h.textContent === 'Automatic snapshots');
    expect(headings).toHaveLength(1);
  });

  it('no view ships duplicate element IDs', async () => {
    const views = Object.keys(w.Views || {});
    expect(views.length).toBeGreaterThan(5);
    for (const name of views) {
      if (!w.Views[name] || typeof w.Views[name].render !== 'function') continue;
      try { App.go(name); } catch (e) { /* view may need a parameter */ }
      await sleep(30);
    }
    const seen = new Map();
    const dupes = [];
    for (const el of document.querySelectorAll('[id]')) {
      if (seen.has(el.id)) dupes.push(el.id);
      seen.set(el.id, true);
    }
    expect(dupes, 'duplicate ids: ' + dupes.join(', ')).toEqual([]);
  });

  it('normalizes stored settings so old backups keep working with the new fields', () => {
    const empty = Storage.emptyState();
    expect(empty.settings.aiConfirmScreenshots).toBe(true);
    expect(empty.settings.aiConfirmDocuments).toBe(true);
    const fixed = Storage.normalize({ tasks: [], settings: {} }, null);
    expect(fixed.settings.aiConfirmScreenshots).toBe(true);
    const preserved = Storage.normalize({ tasks: [], settings: { aiConfirmScreenshots: false, aiConfirmDocuments: false } }, null);
    expect(preserved.settings.aiConfirmScreenshots).toBe(false);
    expect(preserved.settings.aiConfirmDocuments).toBe(false);
  });
});
