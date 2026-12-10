/* v2.16.6: the mic survives its own lifecycle. Aborting the recognizer so the
   AI can speak used to fire an 'aborted' error that permanently disabled the
   mic ("Mic unavailable" after the first reply), and short noise or echo bleed
   was sent as if it were a command, making the AI interrupt the student. Only
   real permission/hardware errors are permanent now, the mic button retries,
   and sub-second single-word captures are discarded. */
import { describe, it, expect, beforeAll } from 'vitest';
import { bootApp } from './helpers/boot.js';
const boot = await bootApp();
const w = boot.dom.window;
const document = w.document;
const Assistant = w.Assistant;
const Voice = w.Voice;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const click = (el) => el && el.dispatchEvent(new w.Event('click', { bubbles: true, cancelable: true }));

function fakeSR(onStart) {
  return class {
    constructor() {
      this.lang = '';
      this.interimResults = false;
      this.continuous = false;
      this.onresult = null;
      this.onerror = null;
      this.onend = null;
      this.start = () => onStart(this);
      this.stop = () => {};
      this.abort = () => {};
    }
  };
}

beforeAll(async () => { await sleep(30); });

describe('v2.16.6 mic resilience', () => {
  it('does not permanently break the mic when the recognizer is aborted so the AI can speak', async () => {
    w.SpeechRecognition = fakeSR((rec) => setTimeout(() => rec.onerror && rec.onerror({ error: 'aborted' }), 10));
    Voice.open();
    await sleep(50);
    click(document.getElementById('voiceMic'));
    await sleep(80);
    expect(Voice.state().handsFree).toBe(true);
    expect(Voice.state().micBroken).toBe(false);
    expect(document.getElementById('voiceStatus').textContent).toContain('Trying again');
    Voice.close();
    delete w.SpeechRecognition;
  });

  it('still marks the mic broken on a real permission error, and the button retries', async () => {
    w.SpeechRecognition = fakeSR((rec) => setTimeout(() => rec.onerror && rec.onerror({ error: 'not-allowed' }), 10));
    Voice.open();
    await sleep(50);
    click(document.getElementById('voiceMic'));
    await sleep(80);
    expect(Voice.state().micBroken).toBe(true);
    expect(document.getElementById('voiceMic').textContent).toContain('Try mic again');
    expect(document.getElementById('voiceMic').disabled).toBe(false);
    Voice.close();
    delete w.SpeechRecognition;
  });

  it('discards sub-second single-word captures instead of sending them to the AI', async () => {
    const sent = [];
    const originalCommand = Assistant.command;
    Assistant.command = (text) => sent.push(text);
    w.SpeechRecognition = fakeSR((rec) => setTimeout(() => {
      rec.onresult && rec.onresult({ results: { length: 1, 0: { isFinal: true, 0: { transcript: 'um' } } } });
    }, 10));
    Voice.open();
    await sleep(50);
    click(document.getElementById('voiceMic'));
    await sleep(80);
    expect(sent.length).toBe(0);
    Assistant.command = originalCommand;
    Voice.close();
    delete w.SpeechRecognition;
  });
});
