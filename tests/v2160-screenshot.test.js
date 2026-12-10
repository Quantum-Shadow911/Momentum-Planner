/* v2.16.0/v2.16.1: assignments from a Google Classroom screenshot - the API
   routes image messages to a vision model (Groq's qwen/qwen3.8-27b; the old
   llama-4-scout default was shut down 2026-07-17), the Velocity chat turns
   the reply into an editable preview that saves real tasks, several
   screenshots can be read in one go, and server error reasons are shown. */
import { describe, it, expect, vi, afterEach } from 'vitest';

const chat = (await import('../api/chat.js')).default;
const boot = await (await import('./helpers/boot.js')).bootApp();
const w = boot.dom.window;
const document = w.document;
const Store = w.Store;
const Utils = w.Utils;
const Assistant = w.Assistant;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* v2.17.0 adds an "ask before sending a screenshot" confirmation (default ON);
   these tests exercise the pipeline itself and turn the prompt off. The
   confirmation behavior has its own tests in v2170-privacy.test.js. */
Store.updateSettings({ aiConfirmScreenshots: false });

function fakeRes() {
  const out = { headers: {}, status: 0, body: null };
  return {
    out,
    setHeader(k, v) { out.headers[k] = v; },
    status(c) { out.status = c; return { json(b) { out.body = b; } }; },
    end() {}
  };
}
function fakeReq(body, ip) {
  return { method: 'POST', headers: { origin: 'https://quantum-shadow911.github.io', 'x-forwarded-for': ip || '10.0.0.1' }, body };
}
afterEach(() => {
  delete process.env.GROQ_API_KEY;
  delete process.env.OPENAI_API_KEY;
  vi.restoreAllMocks();
});

describe('v2.16.0 screenshot API mode', () => {
  it('routes an image message to a vision model with image_url content', async () => {
    process.env.GROQ_API_KEY = 'groq-key';
    const calls = [];
    global.fetch = vi.fn(async (url, opts) => {
      calls.push({ url, body: JSON.parse(opts.body) });
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '[{"title":"Worksheet 4.3","due":"2026-12-10","missing":false}]' } }] }) };
    });
    const dataUrl = 'data:image/png;base64,' + 'A'.repeat(200);
    const res = fakeRes();
    await chat(fakeReq({ messages: [{ role: 'user', content: 'read my classroom' }], image: dataUrl, maxTokens: 1500 }), res);
    expect(res.out.status).toBe(200);
    expect(calls[0].body.model).toMatch(/qwen|vision/i);
    expect(calls[0].body.messages[0].content).toContain('screenshot');
    const last = calls[0].body.messages[calls[0].body.messages.length - 1];
    expect(Array.isArray(last.content)).toBe(true);
    expect(last.content[0].text).toContain('read my classroom');
    expect(last.content[1].image_url.url).toBe(dataUrl);
    expect(calls[0].body.reasoning_effort).toBe('low');
  });

  it('rejects a broken image with a clear 400', async () => {
    process.env.GROQ_API_KEY = 'groq-key';
    const res = fakeRes();
    await chat(fakeReq({ messages: [{ role: 'user', content: 'hi' }], image: 'not-an-image' }), res);
    expect(res.out.status).toBe(400);
    expect(res.out.body.error).toContain('image could not be read');
  });

  it('allows a large body only when an image is present', async () => {
    process.env.GROQ_API_KEY = 'groq-key';
    const junk = 'x'.repeat(13000);
    const textOnly = fakeRes();
    await chat(fakeReq({ messages: [{ role: 'user', content: 'hi' }], junk }), textOnly);
    expect(textOnly.out.status).toBe(413);
    const withImage = fakeRes();
    global.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '[]' } }] }) }));
    await chat(fakeReq({ messages: [{ role: 'user', content: 'hi' }], junk, image: 'data:image/jpeg;base64,' + 'B'.repeat(300) }, '10.0.0.9'), withImage);
    expect(withImage.out.status).toBe(200);
  });
});

describe('v2.16.0 screenshot parsing and preview', () => {
  it('parses the model reply into clean drafts and drops junk', () => {
    const reply = 'Sure! Here is what I found:\n```json\n'
      + '[{"title":"Worksheet 4.3","className":"Math 7","due":"2026-12-10","missing":false},'
      + '{"title":"","due":"2026-12-11"},'
      + '{"title":"Lab report","className":"","due":"soon","missing":true}]'
      + '\n```';
    const drafts = Assistant.parseScreenshotReply(reply);
    expect(drafts).toHaveLength(2);
    expect(drafts[0]).toEqual({ title: 'Worksheet 4.3', className: 'Math 7', dueDate: '2026-12-10', missing: false });
    expect(drafts[1].title).toBe('Lab report');
    expect(drafts[1].dueDate).toBe(null);
    expect(drafts[1].missing).toBe(true);
    expect(Assistant.parseScreenshotReply('no json here at all')).toEqual([]);
    expect(Assistant.parseScreenshotReply(null)).toEqual([]);
  });

  it('matches screenshot class names to saved classes', () => {
    const state = Store.get();
    const astro = Store.saveClass({ name: 'Astronomy 101', icon: '\\ud83c\udf0c' });
    const art = Store.saveClass({ name: 'Studio Art', icon: '\\ud83c\udfa8' });
    expect(Assistant.matchClass(state, 'Astronomy 101').id).toBe(astro.id);
    expect(Assistant.matchClass(state, 'astronomy').id).toBe(astro.id);
    expect(Assistant.matchClass(state, 'studio art').id).toBe(art.id);
    expect(Assistant.matchClass(state, 'Quantum Physics 12')).toBe(null);
    expect(Assistant.matchClass(state, '')).toBe(null);
  });

  it('end to end: a screenshot reply opens the preview and saves tasks', async () => {
    const today = Utils.todayStr();
    const tomorrow = Utils.addDays(today, 1);
    const marine = Store.saveClass({ name: 'Marine Biology', icon: '\\ud83d\udc1a' });
    const calls = [];
    global.fetch = vi.fn(async (url, opts) => {
      calls.push({ url: String(url), body: JSON.parse(opts.body) });
      return {
        ok: true,
        status: 200,
        json: async () => ({ reply: '[{"title":"Worksheet 4.3","className":"Marine Bio","due":"' + tomorrow + '","missing":false},{"title":"Lab report","className":"","due":null,"missing":true}]' })
      };
    });
    Assistant.open();
    await sleep(30);
    const file = new w.File(['PNGDATA'], 'classroom.png', { type: 'image/png' });
    const shotFile = document.getElementById('assistantShotFile');
    expect(shotFile, 'file input exists in the chat').toBeTruthy();
    Object.defineProperty(shotFile, 'files', { value: [file], configurable: true });
    shotFile.dispatchEvent(new w.Event('change', { bubbles: true }));
    await sleep(2400);
    const modal = document.getElementById('modalRoot');
    expect(modal.textContent).toContain('Assignments from your screenshot');
    const checks = [...modal.querySelectorAll('.shot-check')];
    expect(checks).toHaveLength(2);
    expect(calls[0].url).toContain('/api/chat');
    expect(calls[0].body.image).toMatch(/^data:image\/png;base64,/);
    expect(calls[0].body.maxTokens).toBe(1500);
    const classSelect = modal.querySelector('[data-shot-class="0"]');
    expect(classSelect.value).toBe(marine.id);
    const apply = [...modal.querySelectorAll('button')].find(b => b.textContent === 'Add to my list');
    expect(apply).toBeTruthy();
    apply.click();
    await sleep(30);
    const tasks = Store.get().tasks;
    const ws = tasks.find(t => t.title === 'Worksheet 4.3');
    const lab = tasks.find(t => t.title === 'Lab report');
    expect(ws, 'worksheet saved').toBeTruthy();
    expect(ws.dueDate).toBe(tomorrow);
    expect(ws.classId).toBe(marine.id);
    expect(lab, 'lab saved').toBeTruthy();
    expect(lab.dueDate).toBe(null);
    expect(lab.classId).toBe(null);
  });
  it('shows the server’s real reason when the vision model fails', async () => {
    Assistant.open();
    await sleep(30);
    global.fetch = vi.fn(async () => ({ ok: false, status: 502, json: async () => ({ error: 'model_not_found: the vision model was shut down' }) }));
    const file = new w.File(['PNG'], 'shot.png', { type: 'image/png' });
    const input = document.getElementById('assistantShotFile');
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new w.Event('change', { bubbles: true }));
    await sleep(2400);
    expect(document.getElementById('assistantTranscript').textContent).toContain('model_not_found');
  });

  it('reads several screenshots in one go and merges the unique finds', async () => {
    const marine = Store.get().classes.find(c => c.name === 'Marine Biology');
    let call = 0;
    global.fetch = vi.fn(async () => {
      call++;
      const items = call === 1
        ? '[{"title":"Poster draft","className":"Marine Bio","due":null,"missing":false},{"title":"Lab report","className":"","due":null,"missing":false}]'
        : '[{"title":"Lab report","className":"","due":null,"missing":false},{"title":"Field notes","className":"Marine Bio","due":null,"missing":true}]';
      return { ok: true, status: 200, json: async () => ({ reply: items }) };
    });
    Assistant.open();
    await sleep(30);
    const f1 = new w.File(['P1'], 'one.png', { type: 'image/png' });
    const f2 = new w.File(['P2'], 'two.png', { type: 'image/png' });
    const input = document.getElementById('assistantShotFile');
    expect(input.hasAttribute('multiple'), 'file input accepts several files').toBe(true);
    Object.defineProperty(input, 'files', { value: [f1, f2], configurable: true });
    input.dispatchEvent(new w.Event('change', { bubbles: true }));
    await sleep(4400);
    const modal = document.getElementById('modalRoot');
    expect(modal.textContent).toContain('Assignments from your screenshot');
    /* 'Lab report' is skipped: the e2e test above already saved it with the
       same (empty) due date, and the second screenshot's copy is a dupe. */
    expect(modal.querySelectorAll('.shot-check')).toHaveLength(2);
    const apply = [...modal.querySelectorAll('button')].find(b => b.textContent === 'Add to my list');
    apply.click();
    await sleep(30);
    const titles = Store.get().tasks.map(t => t.title);
    expect(titles).toContain('Poster draft');
    expect(titles).toContain('Field notes');
    expect(titles.filter(t => t === 'Lab report')).toHaveLength(1);
  });

  it('keeps the picked files even though the input is cleared right after', async () => {
    global.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ reply: '[{"title":"Checklist quiz","className":"","due":null,"missing":false}]' }) }));
    Assistant.open();
    await sleep(30);
    const input = document.getElementById('assistantShotFile');
    const real = new w.File(['PNG'], 'real.png', { type: 'image/png' });
    let selected = [real];
    Object.defineProperty(input, 'files', { configurable: true, get: () => selected });
    Object.defineProperty(input, 'value', { configurable: true, get: () => '', set: () => { selected = []; } });
    input.dispatchEvent(new w.Event('change', { bubbles: true }));
    await sleep(2400);
    const modal = document.getElementById('modalRoot');
    expect(modal.querySelectorAll('.shot-check')).toHaveLength(1);
    expect(modal.querySelector('[data-shot-title="0"]').value).toBe('Checklist quiz');
  });
  it('reads a screenshot dropped onto the chat window', async () => {
    global.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ reply: '[{"title":"Dropped quiz","className":"","due":null,"missing":false}]' }) }));
    Assistant.open();
    await sleep(30);
    const dialog = document.querySelector('.assistant-dialog');
    expect(dialog, 'chat body is the drop target').toBeTruthy();
    expect(document.getElementById('assistantDropHint').textContent).toContain('drag');
    const file = new w.File(['PNG'], 'dropped.png', { type: 'image/png' });
    const drop = new w.Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', { value: { files: [file] } });
    dialog.dispatchEvent(drop);
    await sleep(2400);
    const modal = document.getElementById('modalRoot');
    expect(modal.querySelectorAll('.shot-check')).toHaveLength(1);
    expect(modal.querySelector('[data-shot-title="0"]').value).toBe('Dropped quiz');
  });

  it('reads a screenshot pasted into the message box', async () => {
    global.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ reply: '[{"title":"Pasted quiz","className":"","due":null,"missing":false}]' }) }));
    Assistant.open();
    await sleep(30);
    const input = document.getElementById('assistantInput');
    const file = new w.File(['PNG'], 'pasted.png', { type: 'image/png' });
    const paste = new w.Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(paste, 'clipboardData', { value: { files: [file] } });
    input.dispatchEvent(paste);
    await sleep(2400);
    const modal = document.getElementById('modalRoot');
    expect(modal.querySelectorAll('.shot-check')).toHaveLength(1);
    expect(modal.querySelector('[data-shot-title="0"]').value).toBe('Pasted quiz');
  });
});
