/* v2.14.2 feature tests: Velocity speaks + asks about meaning, rejects bare
   words, gives improvement tips; notes writing coach (glows & grows). */
import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.localStorage = dom.window.localStorage;

await import('../js/utils.js');
await import('../js/ai.js');
await import('../js/practice.js');
await import('../js/views/notes.js');

globalThis.Utils = dom.window.Utils;
globalThis.AI = dom.window.AI;
globalThis.Views = dom.window.Views;
const Practice = dom.window.Practice;
const AI = dom.window.AI;

describe('v2.14.2 Velocity sentence checking', () => {
  it('rejects a bare word \u2014 the word alone is not a sentence', () => {
    const v = Practice.localCheck('serene', 'serene');
    expect(v.verdict).toBe('try_again');
    expect(v.feedback).toContain('not a sentence');
    expect(Array.isArray(v.tips)).toBe(true);
    expect(v.tips.length).toBeGreaterThan(0);
  });

  it('rejects answers that are too short to be a sentence', () => {
    expect(Practice.localCheck('serene', 'serene calm').verdict).toBe('try_again');
    expect(Practice.isFullSentence('serene')).toBe(false);
    expect(Practice.isFullSentence('The lake was very serene today.')).toBe(true);
  });

  it('still accepts a real sentence that uses the word', () => {
    const v = Practice.localCheck('serene', 'The lake was very serene this morning.');
    expect(v.verdict).toBe('correct');
    expect(Array.isArray(v.tips)).toBe(true);
  });

  it('suggests showing the meaning when the sentence ignores it', () => {
    const v = Practice.localCheck('serene', 'I saw a serene rock yesterday after school.', 'calm and peaceful');
    expect(v.verdict).toBe('correct');
    expect(v.tips.some(t => /means|detail/i.test(t))).toBe(true);
  });

  it('keeps passing the existing regression cases from v2.12', () => {
    expect(Practice.localCheck('serene', 'The lake was very serene this morning.').verdict).toBe('correct');
    expect(Practice.localCheck('serene', 'I like pizza a lot.').verdict).toBe('try_again');
    expect(Practice.localCheck('diligent', 'She is a diligent student.').verdict).toBe('correct');
  });
});

describe('v2.14.2 meaning questions', () => {
  it('alternates in meaning prompts on odd word indexes', () => {
    const w = { word: 'serene', meaning: 'calm and peaceful' };
    expect(Practice.questionFor(w, 1)).toMatch(/serene/);
    expect(Practice.questionFor(w, 1)).toMatch(/mean|shows/);
    expect(Practice.questionFor(w, 3)).toMatch(/serene/);
    expect(Practice.questionFor(w, 0)).not.toMatch(/what does/);
  });
});

describe('v2.14.2 Velocity tips parsing', () => {
  it('reads the tips array from the AI JSON reply', () => {
    const v = Practice.parseVelocityVerdict('{"verdict":"correct","feedback":"Great sentence!","tips":["Add what happened next.","Use a stronger verb."]}');
    expect(v.verdict).toBe('correct');
    expect(v.tips).toEqual(['Add what happened next.', 'Use a stronger verb.']);
  });

  it('returns an empty tips list for non-JSON replies', () => {
    const v = Practice.parseVelocityVerdict('You nailed it, that was correct!');
    expect(v.verdict).toBe('correct');
    expect(v.tips).toEqual([]);
  });
});

describe('v2.14.2 writing coach (glows & grows)', () => {
  const Views = dom.window.Views;
  const longText = 'The lake was very serene this morning. The water was completely still, and the mountains stood guard around it like quiet giants. I sat on the dock for an hour and watched the mist lift off the surface while the sun came up. It reminded me why we come here every single summer, and why I never want to leave this place behind.';

  it('gradePrompt asks for glows and grows JSON and stays under the message limit', () => {
    const p = Views.notes.gradePrompt(longText);
    expect(p).toContain('"glows"');
    expect(p).toContain('"grows"');
    expect(p.length).toBeLessThanOrEqual(1800);
  });

  it('parseGrade reads the AI JSON reply', () => {
    const g = Views.notes.parseGrade('Sure! {"score":"9/10","glows":["Vivid imagery in the lake scene"],"grows":["Vary sentence openings"]} done');
    expect(g.score).toBe('9/10');
    expect(g.glows).toEqual(['Vivid imagery in the lake scene']);
    expect(g.grows).toEqual(['Vary sentence openings']);
    expect(g.offline).toBe(false);
    expect(Views.notes.parseGrade('no json here')).toBeNull();
    expect(Views.notes.parseGrade('{"score":"8/10"}')).toBeNull();
  });

  it('offlineGrade falls back to the built-in writing check', () => {
    const rough = 'the lake was serene. it was gonna be a great day i think';
    const g = Views.notes.offlineGrade(rough);
    expect(g.offline).toBe(true);
    expect(Array.isArray(g.glows)).toBe(true);
    expect(g.glows.length).toBeGreaterThan(0);
    expect(Array.isArray(g.grows)).toBe(true);
    expect(g.grows.length).toBeGreaterThan(0);
    expect(g.grows.join(' ')).toMatch(/informal|capitalization/i);
  });

  it('writingFeedback helper still works for the fallback', () => {
    const r = AI.writingFeedback('This is a test sentence. It has two parts.');
    expect(r.wordCount).toBe(9);
  });
});
