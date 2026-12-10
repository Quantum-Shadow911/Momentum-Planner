/* v2.16.4: the voice coach returns, this time inside Study Studio - talk to
   Velocity hands-free, it answers out loud through the same brain as the chat
   and shows the same check-before-saving draft cards, with typing fallback. */
import { describe, it, expect, beforeAll } from 'vitest';
import { bootApp } from './helpers/boot.js';
const boot = await bootApp();
const w = boot.dom.window;
const document = w.document;
const App = w.App;
const Assistant = w.Assistant;
const Voice = w.Voice;

const click = (el) => el && el.dispatchEvent(new w.Event('click', { bubbles: true, cancelable: true }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => { await sleep(30); });

describe('v2.16.4 voice coach', () => {
  it('opens from Study Studio with a status line, transcript and typing fallback', async () => {
    App.go('study');
    await sleep(30);
    const btn = document.getElementById('studyVoice');
    expect(btn, 'Talk to Velocity button exists in Study Studio').toBeTruthy();
    expect(btn.textContent).toContain('Talk to Velocity');
    click(btn);
    await sleep(60);
    expect(document.getElementById('voiceStatus'), 'status line exists').toBeTruthy();
    expect(document.getElementById('voiceTranscript'), 'own transcript exists').toBeTruthy();
    expect(document.getElementById('voiceInput'), 'typing fallback exists').toBeTruthy();
    if (!Voice.recognitionSupported()) {
      expect(document.getElementById('voiceMic').textContent).toContain('Try mic again');
      expect(document.getElementById('voiceStatus').textContent).toContain('cannot listen');
    }
    await sleep(120);
    expect(document.getElementById('voiceTranscript').textContent.length).toBeGreaterThan(0);
    [...document.querySelectorAll('#modalRoot button')].find(b => b.textContent === 'Close').click();
    await sleep(30);
  });

  it('routes typed questions to the same brain as the chat and answers in the voice transcript', async () => {
    Voice.open();
    await sleep(50);
    const input = document.getElementById('voiceInput');
    input.value = 'Whats due this week?';
    document.getElementById('voiceForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
    await sleep(120);
    const transcript = document.getElementById('voiceTranscript').textContent;
    expect(transcript).toContain('Whats due this week?');
    expect(transcript).toContain('upcoming task');
    Voice.close();
  });

  it('exposes the command bridge the voice loop listens to', () => {
    expect(typeof Assistant.command).toBe('function');
    expect(typeof Assistant.lastReply).toBe('function');
    Assistant.command('help');
    const reply = Assistant.lastReply();
    expect(reply.busy).toBe(false);
    expect(reply.text).toContain('quick planner actions');
  });
});
