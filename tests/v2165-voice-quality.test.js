/* v2.16.5: voice quality - the spoken voice is human-sounding and short.
   Speech text never contains emojis or markdown symbols ("full stop" reading),
   long AI replies are trimmed at a sentence boundary, and when a question
   comes in through voice mode the AI is told to answer in two short spoken
   sentences while the transcript still shows the original question. */
import { describe, it, expect, beforeAll, vi } from 'vitest';
import { bootApp } from './helpers/boot.js';
const boot = await bootApp();
const w = boot.dom.window;
const document = w.document;
const Assistant = w.Assistant;
const Voice = w.Voice;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => { await sleep(30); });

describe('v2.16.5 voice quality', () => {
  it('strips emojis, symbols and markdown from speech and trims long replies at a sentence boundary', () => {
    const cleaned = Voice.speechText('📌 Don\u2019t forget the **lab report** \u2728 due Friday... check #2 \ud83d\ude00');
    expect(cleaned).not.toMatch(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}]/u);
    expect(cleaned).not.toContain('*');
    expect(cleaned).not.toContain('#');
    expect(cleaned).toContain('lab report');
    expect(cleaned).toContain('due Friday, check');
    const long = 'One two three four five six. '.repeat(20);
    const trimmed = Voice.speechText(long);
    expect(trimmed.length).toBeLessThanOrEqual(185 + 30);
    expect(trimmed.endsWith('.')).toBe(true);
    expect(trimmed.length).toBeLessThan(long.length);
  });

  it('tells the AI to answer in two short spoken sentences for voice questions, without changing the transcript', async () => {
    const bodies = [];
    global.fetch = vi.fn(async (url, opts) => {
      bodies.push(JSON.parse(opts.body));
      return { ok: true, status: 200, json: async () => ({ reply: 'Photosynthesis is how plants make food from sunlight. They use light, water and carbon dioxide.' }) };
    });
    Voice.open();
    await sleep(50);
    document.getElementById('voiceInput').value = 'What is photosynthesis?';
    document.getElementById('voiceForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
    await sleep(120);
    const lastBody = bodies[bodies.length - 1];
    const lastUser = lastBody.messages.filter(m => m.role === 'user').pop();
    expect(lastUser.content).toContain('read aloud');
    expect(lastUser.content).toContain('two short sentences');
    expect(lastUser.content).toContain('What is photosynthesis?');
    const transcript = document.getElementById('voiceTranscript').textContent;
    expect(transcript).toContain('What is photosynthesis?');
    expect(transcript).not.toContain('read aloud');
    Voice.close();
  });

  it('does not add the spoken instruction to typed (non-voice) chat commands', async () => {
    const bodies = [];
    global.fetch = vi.fn(async (url, opts) => {
      bodies.push(JSON.parse(opts.body));
      return { ok: true, status: 200, json: async () => ({ reply: 'Sure thing.' }) };
    });
    Assistant.command('Tell me a study tip');
    await sleep(120);
    const lastBody = bodies[bodies.length - 1];
    const lastUser = lastBody.messages.filter(m => m.role === 'user').pop();
    expect(lastUser.content).toBe('Tell me a study tip');
  });
});
