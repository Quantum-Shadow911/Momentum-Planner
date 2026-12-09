/* Regression tests for the v2.10.3 fixes: flashcard "add to library" flow,
   quiet-focus timer, note deletion from inside the editor, quick quiz.
   Simulates real user clicks in the full booted app. */
import { describe, it, expect, beforeAll } from 'vitest';
import { bootApp } from './helpers/boot.js';
const boot = await bootApp();
const dom = boot.dom;
/* This file's flashcard flow expects a working AI helper: reply with 5 cards. */
boot.dom.window.Assistant.raw = async () => '[{"q":"What is 2+2?","a":"4"},{"q":"Capital of France?","a":"Paris"},{"q":"H2O is?","a":"Water"},{"q":"Sun is a?","a":"Star"},{"q":"3x3?","a":"9"}]';
globalThis.Assistant = boot.dom.window.Assistant;

const errors = [];
dom.window.addEventListener('error', e => errors.push('window.onerror: ' + e.message));
const origErr = console.error;
console.error = (...a) => { errors.push('console.error: ' + a.map(String).join(' ').slice(0, 300)); };
globalThis.App = dom.window.App;
dom.window.Timer.init();

const w = dom.window;
const click = el => el.dispatchEvent(new w.Event('click', { bubbles: true, cancelable: true }));
const inputEvt = el => el.dispatchEvent(new w.Event('input', { bubbles: true }));
const changeEvt = el => el.dispatchEvent(new w.Event('change', { bubbles: true }));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const btns = () => [...w.document.querySelectorAll('#modalRoot button')];

beforeAll(async () => { await sleep(30); });

describe('user flows (v2.10.3 regressions)', () => {
  it('AI flashcards: generate → preview → Add N cards actually saves to the library', async () => {
    App.go('study'); /* v2.13.0: the flashcard generator lives in Study Studio; practice moved to the dashboard */
    await sleep(30);
    click(w.document.getElementById('aiFlashcards'));
    await sleep(30);
    expect(w.document.querySelector('#fcSource'), 'flashcard modal opens from dashboard').toBeTruthy();
    const src = w.document.querySelector('#fcSource');
    src.value = 'paste';
    changeEvt(src);
    const paste = w.document.querySelector('#fcPaste');
    paste.value = 'Photosynthesis is how plants make food. Chlorophyll in leaves captures sunlight. Plants take in carbon dioxide through stomata and water through roots. They produce glucose and release oxygen as a byproduct.';
    inputEvt(paste);
    click(btns().find(b => b.textContent === 'Generate'));
    await sleep(150);
    expect(w.document.querySelector('.fc-preview'), 'preview renders').toBeTruthy();
    const addBtn = btns().find(b => b.textContent.includes('Add') && b.textContent.includes('cards'));
    expect(addBtn, 'primary button becomes Add-N-cards').toBeTruthy();
    click(addBtn);
    await sleep(100);
    expect(Store.get().settings.studyCards.length, 'cards SAVED to library').toBe(5);
    expect(w.document.querySelector('#fcSource'), 'modal closed after add').toBeNull();
  });

  it('the Quick quiz is gone and AI quiz + library delete remain', async () => {
    App.go('study');
    await sleep(30);
    expect(w.document.getElementById('quickQuiz'), 'quick quiz removed').toBeNull();
    expect(w.document.getElementById('aiQuiz'), 'AI quiz still offered').toBeTruthy();
    const before = Store.get().settings.studyCards.length;
    expect(before, 'library has cards from earlier flows').toBeGreaterThan(0);
    const del = w.document.querySelector('#cardLibrary [data-delete]');
    expect(del, 'library row has a delete button').toBeTruthy();
    click(del);
    await sleep(50);
    expect(Store.get().settings.studyCards.length, 'card deleted from library').toBe(before - 1);
  });

  it('Focus timer starts with NO task selected (quiet focus), ticks, pauses, finishes', async () => {
    App.go('study');
    await sleep(30);
    click(w.document.getElementById('studyToggle'));
    await sleep(50);
    expect(Timer.status().active, 'timer active without a task').toBe(true);
    expect(Timer.status().title).toBe('Study focus');
    click(w.document.getElementById('studyToggle'));
    expect(Timer.status().running).toBe(false);
    click(w.document.getElementById('studyFinish'));
    await sleep(30);
    expect(Timer.status().active).toBe(false);
  });

  it('Documents can be deleted from inside the editor', async () => {
    App.go('notes');
    click(w.document.querySelector('#newDoc'));
    await sleep(30);
    w.document.querySelector('#docTitle').value = 'Delete me';
    inputEvt(w.document.querySelector('#docTitle'));
    await sleep(700);
    click(btns().find(b => b.textContent === 'Done'));
    await sleep(30);
    expect(Store.get().notes.length).toBe(1);
    App.go('notes');
    click(w.document.querySelector('#notesGrid [data-act="open"]'));
    await sleep(30);
    const delBtn = btns().find(b => b.textContent.includes('Delete'));
    expect(delBtn, 'editor has a Delete button').toBeTruthy();
    click(delBtn);
    await sleep(30);
    click(btns().find(b => b.textContent.trim() === 'Delete'));
    await sleep(100);
    expect(Store.get().notes.length, 'doc deleted from inside editor').toBe(0);
  });



  it('no runtime errors during any flow', () => {
    expect(errors, JSON.stringify(errors, null, 2)).toEqual([]);
  });
});
