/* v2.15.1: Study Studio upgrades — AI flashcard description + subject, quick quiz
   hardening (distinct choices, retry missed, a11y), recall deck keyboard + focus,
   editable library cards. */
import { describe, it, expect, beforeAll } from 'vitest';
import { bootApp } from './helpers/boot.js';
const boot = await bootApp();
const w = boot.dom.window;
const document = w.document;
const App = w.App;
const Store = w.Store;
const Utils = w.Utils;
globalThis.App = App;

const click = (el) => el && el.dispatchEvent(new w.Event('click', { bubbles: true, cancelable: true }));
const key = (k) => document.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const modalBtn = (label) => [...document.querySelectorAll('#modalRoot button')].find((b) => b.textContent.trim() === label);
const modalBtnHas = (txt) => [...document.querySelectorAll('#modalRoot button')].find((b) => b.textContent.includes(txt));

function seedCards(n, topic) {
  const list = [];
  for (let i = 0; i < n; i++) {
    list.push({ id: Utils.uid('card'), classId: null, topic: topic + ' ' + (i % 2), question: 'Question number ' + i + '?', answer: 'Answer text ' + i, intervalDays: 0, ease: 2.2, repetitions: 0, dueDate: Utils.todayStr(), lastReviewed: null, createdAt: new Date().toISOString() });
  }
  Store.updateSettings({ studyCards: list });
  return list;
}

beforeAll(async () => { await sleep(30); });

describe('Study Studio v2.15.1', () => {
  it('AI flashcards modal has a description box and subject picker, and the description reaches the AI', async () => {
    const seen = [];
    boot.dom.window.Assistant.raw = async (msgs) => { seen.push(msgs); return '[{"q":"Q1?","a":"A1"},{"q":"Q2?","a":"A2"},{"q":"Q3?","a":"A3"},{"q":"Q4?","a":"A4"},{"q":"Q5?","a":"A5"}]'; };
    App.go('study');
    await sleep(30);
    click(document.getElementById('aiFlashcards'));
    await sleep(30);
    const desc = document.getElementById('fcDesc');
    const cls = document.getElementById('fcClass');
    expect(desc, 'description textarea exists').toBeTruthy();
    expect(cls, 'subject picker exists').toBeTruthy();
    desc.value = 'Vocabulary cards English to French';
    document.getElementById('fcPaste').value = 'Photosynthesis is how plants make food using sunlight. Chlorophyll captures light energy in leaves. Plants take in carbon dioxide through stomata and water through roots to produce glucose.';
    click(modalBtn('Generate'));
    await sleep(50);
    expect(seen.length).toBe(1);
    const userMsg = seen[0].find((m) => m.role === 'user');
    expect(userMsg.content).toContain('Extra instructions from the student');
    expect(userMsg.content).toContain('English to French');
    expect(document.querySelector('.fc-preview'), 'preview shows').toBeTruthy();
    click(modalBtnHas('Add') || modalBtnHas('cards'));
    await sleep(50);
    expect(document.getElementById('fcSource'), 'modal closed').toBeNull();
  });

  it('quick quiz builds distinct choices, is keyboard-friendly and offers retry of missed', async () => {
    seedCards(6, 'QuizTopic');
    App.go('study');
    await sleep(30);
    click(document.getElementById('quickQuiz'));
    await sleep(30);
    expect(document.getElementById('quizQ'), 'quiz opens').toBeTruthy();
    expect(document.getElementById('quizFeedback').getAttribute('aria-live')).toBe('polite');
    const texts = [...document.querySelectorAll('#quizChoices button')].map((b) => b.textContent);
    expect(new Set(texts).size).toBe(texts.length);
    expect(texts.length).toBeGreaterThanOrEqual(3);
    const qText = document.getElementById('quizQ').textContent;
    const card = Store.get().settings.studyCards.find((c) => c.question === qText);
    const btns2 = [...document.querySelectorAll('#quizChoices button')];
    const wrongBtn = btns2.find((b) => b.textContent !== card.answer);
    click(wrongBtn);
    await sleep(30);
    expect(document.getElementById('quizFeedback').textContent).toContain('It was:');
    expect([...document.querySelectorAll('#quizChoices button')].every((b) => b.disabled)).toBe(true);
    await sleep(1700);
    expect(document.getElementById('quizProg').textContent).toContain('Question 2 of');
    key('1');
    await sleep(30);
    expect(document.getElementById('quizFeedback').textContent).toBeTruthy();
    click(modalBtn('Close'));
    await sleep(30);
    expect(document.getElementById('quizQ'), 'modal closed').toBeNull();
  });

  it('recall deck: keyboard 1-4 rates a revealed card and advances the round', async () => {
    seedCards(4, 'DeckTopic');
    App.go('study');
    await sleep(30);
    click(document.getElementById('reviewDue'));
    await sleep(30);
    expect(document.getElementById('reviewCard')).toBeTruthy();
    expect(document.activeElement && document.activeElement.id).toBe('showAnswer');
    click(document.getElementById('showAnswer'));
    await sleep(30);
    expect(document.getElementById('reviewAnswer').getAttribute('aria-live')).toBe('polite');
    const focusedRate = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.rate;
    expect(focusedRate, 'focus lands on a rating button').toBe('again');
    const before = Store.get().settings.studyCards.filter((c) => c.lastReviewed === Utils.todayStr()).length;
    key('3');
    await sleep(30);
    const after = Store.get().settings.studyCards.filter((c) => c.lastReviewed === Utils.todayStr()).length;
    expect(after).toBe(before + 1);
  });

  it('library cards can be edited inline', async () => {
    seedCards(3, 'EditTopic');
    App.go('study');
    await sleep(30);
    const editBtn = document.querySelector('#cardLibrary [data-edit]');
    expect(editBtn, 'edit button exists').toBeTruthy();
    click(editBtn);
    await sleep(30);
    const q = document.getElementById('ceQuestion');
    expect(q, 'card editor opens').toBeTruthy();
    q.value = 'Edited question?';
    click(modalBtn('Save changes'));
    await sleep(30);
    const saved = Store.get().settings.studyCards.find((c) => c.question === 'Edited question?');
    expect(saved, 'edit saved to library').toBeTruthy();
    expect(document.getElementById('cardLibrary').textContent).toContain('Edited question?');
  });
});

describe('AI research mode (v2.15.1)', () => {
  it('topic-only mode asks the AI to RESEARCH the topic, no notes needed', async () => {
    const seen = [];
    boot.dom.window.Assistant.raw = async (msgs) => { seen.push(msgs); return '[{"q":"What is photosynthesis?","a":"How plants make food from sunlight"},{"q":"Why are leaves green?","a":"Chlorophyll reflects green light"},{"q":"What gas do plants take in?","a":"Carbon dioxide"},{"q":"What do plants release?","a":"Oxygen"},{"q":"Where does it happen?","a":"In the chloroplasts"}]'; };
    App.go('study');
    await sleep(30);
    click(document.getElementById('aiFlashcards'));
    await sleep(30);
    const sel = document.getElementById('fcSource');
    sel.value = 'topic';
    sel.dispatchEvent(new w.Event('change', { bubbles: true }));
    expect(document.getElementById('fcTopicLabel').textContent).toBe('Topic to research');
    document.getElementById('fcTopic').value = 'Photosynthesis';
    click(modalBtn('Generate'));
    await sleep(50);
    expect(seen.length).toBe(1);
    const userMsg = seen[0].find((m) => m.role === 'user');
    expect(userMsg.content).toContain('Research this topic carefully');
    expect(userMsg.content).toContain('Photosynthesis');
    expect(document.querySelector('.fc-preview'), 'preview renders without notes').toBeTruthy();
    const added = Store.get().settings.studyCards.filter((c) => c.topic === 'Photosynthesis');
    expect(added.length).toBe(0);
    click(modalBtnHas('Add') || modalBtnHas('cards'));
    await sleep(50);
    expect(Store.get().settings.studyCards.filter((c) => c.topic === 'Photosynthesis').length).toBe(5);
  });

  it('AI quiz on a topic: researches and runs a fresh multiple-choice quiz', async () => {
    const seen = [];
    boot.dom.window.Assistant.raw = async (msgs) => {
      seen.push(msgs);
      return JSON.stringify([
        { q: 'What do plants absorb from air?', choices: ['Carbon dioxide', 'Oxygen', 'Nitrogen', 'Hydrogen'], answer: 'Carbon dioxide' },
        { q: 'Where does photosynthesis happen?', choices: ['Mitochondria', 'Chloroplasts', 'Nucleus', 'Ribosomes'], answer: 'Chloroplasts' },
        { q: 'What pigment captures light?', choices: ['Hemoglobin', 'Melanin', 'Chlorophyll', 'Keratin'], answer: 'Chlorophyll' }
      ]);
    };
    App.go('study');
    await sleep(30);
    click(document.getElementById('aiQuiz'));
    await sleep(30);
    const topic = document.getElementById('aqTopic');
    expect(topic, 'AI quiz modal opens').toBeTruthy();
    topic.value = 'Photosynthesis';
    click(modalBtn('Research & quiz me'));
    await sleep(50);
    expect(seen.length).toBe(1);
    const userMsg = seen[0].find((m) => m.role === 'user');
    expect(userMsg.content).toContain('Research what matters most');
    expect(userMsg.content).toContain('Photosynthesis');
    expect(document.getElementById('quizQ'), 'quiz runs with AI questions').toBeTruthy();
    expect(document.getElementById('quizQ').textContent).toContain('absorb');
    const choices = [...document.querySelectorAll('#quizChoices button')];
    const right = choices.find((b) => b.textContent === 'Carbon dioxide');
    click(right);
    await sleep(30);
    expect(document.getElementById('quizFeedback').textContent).toContain('Correct!');
    click(modalBtn('Close'));
    await sleep(30);
  });

  it('AI quiz failure shows an honest offline message', async () => {
    boot.dom.window.Assistant.raw = async () => { throw new Error('offline (test)'); };
    App.go('study');
    await sleep(30);
    click(document.getElementById('aiQuiz'));
    await sleep(30);
    document.getElementById('aqTopic').value = 'Volcanoes';
    click(modalBtn('Research & quiz me'));
    await sleep(50);
    const res = document.getElementById('aqResult');
    expect(res.textContent).toContain("couldn\u2019t be reached");
    click(modalBtn('Cancel'));
    await sleep(30);
  });
});

describe('AI reply budget (v2.15.2)', () => {
  it('research requests ask the API for a bigger maxTokens budget so JSON is not truncated', async () => {
    const budgets = [];
    boot.dom.window.Assistant.raw = async (msgs, opts) => {
      budgets.push(opts);
      if (String(msgs.find((m) => m.role === 'user').content).includes('quiz questions')) {
        return JSON.stringify([
          { q: 'A?', choices: ['1', '2', '3'], answer: '1' },
          { q: 'B?', choices: ['4', '5', '6'], answer: '4' },
          { q: 'C?', choices: ['7', '8', '9'], answer: '7' }
        ]);
      }
      return '[{"q":"a","a":"b"},{"q":"c","a":"d"},{"q":"e","a":"f"}]';
    };
    App.go('study');
    await sleep(30);
    click(document.getElementById('aiFlashcards'));
    await sleep(30);
    const sel = document.getElementById('fcSource');
    sel.value = 'topic';
    sel.dispatchEvent(new w.Event('change', { bubbles: true }));
    document.getElementById('fcTopic').value = 'Fractions';
    click(modalBtn('Generate'));
    await sleep(50);
    click(modalBtnHas('Add') || modalBtnHas('cards'));
    await sleep(50);
    click(document.getElementById('aiQuiz'));
    await sleep(30);
    document.getElementById('aqTopic').value = 'Fractions';
    click(modalBtn('Research & quiz me'));
    await sleep(50);
    expect(budgets.length).toBe(2);
    expect(budgets[0] && budgets[0].maxTokens).toBe(2200);
    expect(budgets[1] && budgets[1].maxTokens).toBe(1800);
    click(modalBtn('Close'));
    await sleep(30);
  });
});
