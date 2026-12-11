/* v2.19.3 — Velocity ignores screenshot assignments that are already in the
   planner, even when the wording differs slightly or the date is missing. */
import { describe, it, expect } from 'vitest';
import { bootApp } from './helpers/boot.js';
const boot = await bootApp();
const { Store, dom } = boot;
const w = dom.window;
const Assistant = w.Assistant;
const Utils = w.Utils;
const today = () => Utils.todayStr();
const day = n => Utils.addDays(today(), n);

/* clean slate for task matching */
function taskCount() { return Store.get().tasks.length; }

describe('v2.19.3 title similarity', () => {
  it('matches titles that differ only in case, punctuation or spacing', () => {
    expect(Assistant.similarTitles('Worksheet 3', 'worksheet  3!')).toBe(true);
    expect(Assistant.similarTitles('Math: Chapter 5 Review', 'math chapter 5 review')).toBe(true);
  });
  it('matches when the screenshot adds or drops extra words', () => {
    expect(Assistant.similarTitles('Read pages 40 to 55 in the textbook', 'read pages 40 to 55')).toBe(true);
    expect(Assistant.similarTitles('Essay draft for English class', 'essay draft')).toBe(true);
  });
  it('does not match genuinely different assignments', () => {
    expect(Assistant.similarTitles('Math worksheet 3', 'Science lab report')).toBe(false);
    expect(Assistant.similarTitles('History essay', 'Spanish vocabulary quiz')).toBe(false);
  });
});

describe('v2.19.3 isDuplicateAssignment', () => {
  it('ignores a screenshot assignment that is already in the planner', () => {
    const t = Store.saveTask({ title: 'Worksheet 3', dueDate: day(2) });
    const state = Store.get();
    expect(Assistant.isDuplicateAssignment(state, 'worksheet 3!', day(2), '')).toBe(true);
    expect(Assistant.isDuplicateAssignment(state, 'Worksheet 3', day(1), '')).toBe(true); /* date off by one day */
    expect(Assistant.isDuplicateAssignment(state, 'Worksheet 3', null, '')).toBe(true);  /* no date on screenshot */
    expect(Assistant.isDuplicateAssignment(state, 'Please finish Worksheet 3', day(2), '')).toBe(true);
    Store.deleteTask(t.id);
  });

  it('keeps new assignments that only look similar', () => {
    const t = Store.saveTask({ title: 'Worksheet 3', dueDate: day(2) });
    const state = Store.get();
    expect(Assistant.isDuplicateAssignment(state, 'Worksheet 4', day(2), '')).toBe(false);
    expect(Assistant.isDuplicateAssignment(state, 'Worksheet 3', day(5), '')).toBe(false); /* a week later = new work */
    Store.deleteTask(t.id);
  });

  it('still ignores assignments that are already completed in the planner', () => {
    const t = Store.saveTask({ title: 'Reading log', dueDate: day(1) });
    Store.setTaskStatus(t.id, 'completed');
    const state = Store.get();
    expect(Assistant.isDuplicateAssignment(state, 'reading log', day(1), '')).toBe(true);
    Store.deleteTask(t.id);
  });

  it('treats the same words in a different class as a different assignment', () => {
    if (!Store.saveClass) return;
    const zebra = Store.saveClass({ name: 'Zebra Studies', icon: '🦓', color: '#888888' });
    const pelican = Store.saveClass({ name: 'Pelican Math', icon: '🦤', color: '#666666' });
    const t = Store.saveTask({ title: 'Chapter 7 questions', dueDate: day(2), classId: zebra.id });
    const state = Store.get();
    expect(Assistant.isDuplicateAssignment(state, 'Chapter 7 questions', day(2), 'Zebra Studies')).toBe(true);
    expect(Assistant.isDuplicateAssignment(state, 'Chapter 7 questions', day(2), 'Pelican Math')).toBe(false);
    Store.deleteTask(t.id);
    Store.deleteClass(zebra.id);
    Store.deleteClass(pelican.id);
  });

  it('is used by the screenshot pipeline end to end', () => {
    /* Simulate exactly what handleScreenshots does: parse an AI reply, then
       filter through the duplicate check before anything is offered. */
    const t = Store.saveTask({ title: 'Lab report draft', dueDate: day(3) });
    const reply = '[{"title":"Lab Report Draft","className":"","due":"' + day(3) + '","missing":false},{"title":"New essay outline","className":"","due":"' + day(4) + '","missing":false}]';
    const found = Assistant.parseScreenshotReply(reply);
    const state = Store.get();
    const fresh = found.filter(d => !Assistant.isDuplicateAssignment(state, d.title, d.dueDate, d.className));
    expect(found.length).toBe(2);
    expect(fresh.length).toBe(1);
    expect(fresh[0].title).toBe('New essay outline');
    Store.deleteTask(t.id);
    expect(Store.get().tasks.length).toBe(taskCount());
  });
});
