/* v2.15.0: note HTML is sanitized — pasted or imported rich text cannot carry
   script tags, inline event handlers (onerror/onclick) or javascript: URLs.
   Simulates a malicious note body being opened in the doc editor. */
import { describe, it, expect, beforeAll } from 'vitest';
import { bootApp } from './helpers/boot.js';
const boot = await bootApp();
const w = boot.dom.window;
const document = w.document;
const App = w.App;
const Store = w.Store;
globalThis.App = App;

const click = (el) => el && el.dispatchEvent(new w.Event('click', { bubbles: true, cancelable: true }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => { await sleep(30); });

describe('note HTML sanitizing (v2.15.0)', () => {
  it('opening a note with hostile HTML never puts live handlers in the editor', async () => {
    const saved = Store.saveNote({
      title: 'Sneaky doc',
      body: '<p onclick="evil()">hi</p><img src=x onerror="evil()"><script>window.__pwned=1</script><a href="javascript:evil()">link</a><strong>keep me</strong>',
      color: '#fff', pinned: false
    });
    expect(saved, 'note saved').toBeTruthy();
    App.go('notes');
    await sleep(30);
    click(document.querySelector('#notesGrid [data-act="open"]'));
    await sleep(30);
    const ed = document.getElementById('docBody');
    expect(ed, 'doc editor opens').toBeTruthy();
    const html = ed.innerHTML;
    expect(html).not.toMatch(/onerror|onclick/i);
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/javascript:/i);
    expect(html).toContain('keep me');
    expect(w.window.__pwned).toBeUndefined();
    const done = [...document.querySelectorAll('#modalRoot button')].find((b) => b.textContent.trim() === 'Done');
    click(done || document.querySelector('.modal-close'));
    await sleep(30);
  });

  it('saved note bodies are stored sanitized, and clean formatting survives', async () => {
    const clean = Store.saveNote({ title: 'Clean doc', body: '<p>hello <strong>world</strong></p><ul><li>list</li></ul>', color: '#fff', pinned: false });
    expect(clean.body).toContain('<strong>world</strong>');
    expect(clean.body).toContain('<li>list</li>');
  });
});
