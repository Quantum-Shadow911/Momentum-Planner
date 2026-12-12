/* Momentum — Notes & docs: rich-text documents with autosave, pinning and class links.
   v2.12.0: formatting toolbar (bold/italic/underline, font size, text color,
   highlight, lists, insert link, page break, clear formatting), safe HTML storage. */
(function (global) {
  'use strict';

  const H = s => Utils.escapeHtml(s || '');
  let saveTimer = null;
  let lastSavedSnapshot = '';

  function notes() { return Store.get().notes; }

  /* ---------- plain text <-> safe rich html ---------- */
  function looksLikeHtml(s) { return /<\/?(p|div|span|br|b|strong|i|em|u|ul|ol|li|h[1-6]|a|hr|font|blockquote|pre|s|strike)\b/i.test(s || ''); }

  function sanitizeHtml(html) {
    return Storage.sanitizeDocHtml(html);
  }

  function bodyToHtml(body) {
    const b = String(body || '');
    if (looksLikeHtml(b)) return sanitizeHtml(b);
    return H(b).replace(/\n/g, '<br>');
  }

  function htmlToText(html) {
    const d = document.createElement('div');
    d.innerHTML = String(html || '');
    d.querySelectorAll('.doc-pagebreak').forEach(pb => pb.replaceWith(document.createTextNode('\n\u2014\u2014 page break \u2014\u2014\n')));
    d.querySelectorAll('br').forEach(br => br.replaceWith(document.createTextNode('\n')));
    return d.textContent || '';
  }

  function wordCount(text) {
    const t = (text || '').trim();
    return t ? t.split(/\s+/).length : 0;
  }

  function timeAgo(iso) {
    if (!iso) return '';
    const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return mins + 'm ago';
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return hrs + 'h ago';
    return Utils.fmtDateSmart(iso.slice(0, 10));
  }

  /* ---------- writing coach: glows & grows ---------- */
  function gradePrompt(text) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    return 'You are a kind writing teacher for a middle-school student. Grade the writing below. Reply with ONLY JSON: {"score":"a short grade like 8/10 or B+","glows":["2-3 specific good things, quoting the student\u2019s own words"],"grows":["2-4 specific, concrete things to improve, with examples from the text"]}. Be encouraging but honest.\n\nWriting:\n' + clean.slice(0, 1400);
  }

  function parseGrade(reply) {
    const m = String(reply || '').match(/\{[\s\S]*\}/);
    if (!m) return null;
    let j;
    try { j = JSON.parse(m[0]); } catch (e) { return null; }
    if (!j || typeof j !== 'object') return null;
    const list = v => Array.isArray(v) ? v.map(x => String(x).trim()).filter(Boolean).slice(0, 5) : [];
    const glows = list(j.glows);
    const grows = list(j.grows);
    if (!glows.length && !grows.length) return null;
    return { score: String(j.score || '').slice(0, 24), glows, grows, offline: false };
  }

  function offlineGrade(text) {
    const clean = String(text || '');
    const report = (global.AI && AI.writingFeedback) ? AI.writingFeedback(clean) : { issues: [], wordCount: wordCount(clean) };
    const issues = report.issues || [];
    const grows = issues.map(i => (i.title ? i.title + ' \u2014 ' : '') + i.detail).slice(0, 4);
    const glows = [];
    const words = report.wordCount || wordCount(clean);
    if (words >= 60) glows.push('You wrote ' + words + ' words \u2014 you really developed your ideas.');
    const sents = clean.split(/(?:[.!?])\s+/).filter(s => s.trim());
    if (sents.length && sents.every(s => /^[A-Z"\u201c]/.test(s.trim()))) glows.push('Every sentence starts with a capital letter.');
    if (!issues.some(i => /punctuation/i.test(i.title))) glows.push('Your sentences end with the right punctuation.');
    if (!glows.length) glows.push('You got your ideas down in complete sentences.');
    const score = !issues.length ? 'Great' : issues.length <= 2 ? 'Good' : 'Keep going';
    return { score, glows: glows.slice(0, 3), grows, offline: true };
  }

  async function openGrader(title, text, noteId) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (wordCount(clean) < 20) {
      UI.toast('warning', 'Write a bit more first', 'The writing coach needs at least a few sentences to give real glows and grows.');
      return;
    }
    const canAsk = global.Assistant && Assistant.raw;
    const spinner = document.createElement('div');
    spinner.innerHTML = '<p class="muted small" style="margin:0 0 8px"><span data-icon="hourglass" data-size="12"></span> ' + (canAsk ? 'Reading your writing\u2026' : 'Checking your writing\u2026') + '</p>';
    UI.openModal({
      title: 'Writing coach' + (title ? ' \u2014 ' + H(title) : ''),
      body: spinner,
      buttons: [{ label: 'Cancel', class: 'btn-ghost', onClick: () => UI.closeModal() }]
    });
    let grade = null;
    if (canAsk) {
      try { grade = parseGrade(await Assistant.raw(gradePrompt(clean))); } catch (e) { grade = null; }
    }
    if (!grade) grade = offlineGrade(clean);
    const saved = Store.saveGrade({ noteId: noteId || null, title: title || 'Untitled', score: grade.score, glows: grade.glows, grows: grade.grows, offline: grade.offline === true, words: wordCount(clean) });
    const history = Store.get().grades.filter(g => !saved || g.id !== saved.id).filter(g => (noteId && g.noteId === noteId) || (!g.noteId && g.title === (title || 'Untitled'))).slice(0, 5);
    const li = arr => arr.map(x => '<li style="margin:4px 0">' + H(x) + '</li>').join('');
    const result = document.createElement('div');
    result.innerHTML = `
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px">
        <span class="badge" style="background:var(--accent-soft);color:var(--accent);font-size:15px;padding:4px 12px">${H(grade.score || 'Graded')}${grade.offline ? ' \u00b7 offline check' : ''}</span>
        <span class="muted small">${wordCount(clean)} words</span>
      </div>
      <div class="detail-section"><h4><span data-icon="circle-check" data-size="13"></span> Glows \u2014 what you did well</h4><ul style="margin:0;padding-left:18px;color:var(--text-2);line-height:1.6">${li(grade.glows)}</ul></div>
      <div class="detail-section"><h4><span data-icon="sprout" data-size="13"></span> Grows \u2014 what to improve</h4><ul style="margin:0;padding-left:18px;color:var(--text-2);line-height:1.6">${li(grade.grows.length ? grade.grows : ['Keep writing \u2014 the more you draft, the more specific the feedback gets.'])}</ul></div>
      ${grade.offline ? '<p class="muted small" style="margin:0">The AI isn\u2019t reachable right now, so this is the built-in writing check. Try again later for fuller coaching.</p>' : ''}
      ${history.length ? `<div class="detail-section"><h4><span data-icon="trending-up" data-size="13"></span> Previous check-ins</h4>${history.map(g => `<div class="muted small" style="margin:3px 0">${H(new Date(g.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric' }))} \u00b7 ${H(g.score || 'checked')} \u00b7 ${g.words} words</div>`).join('')}</div>` : '<p class="muted small" style="margin:8px 0 0">This is your first check-in for this doc \u2014 grade it again as you revise and watch the glows grow.</p>'}`;
    UI.openModal({
      title: 'Writing coach' + (title ? ' \u2014 ' + H(title) : ''),
      large: true,
      body: result,
      buttons: [{ label: 'Close', class: 'btn-primary', onClick: () => UI.closeModal() }]
    });
  }

  /* ---------- editor ---------- */
  function exec(cmd, val) {
    try {
      if (typeof document.execCommand !== 'function') return false;
      return document.execCommand(cmd, false, val || null);
    } catch (e) { return false; /* jsdom / unsupported: callers fall back */ }
  }

  function openEditor(noteId) {
    const state = Store.get();
    const existing = noteId ? state.notes.find(n => n.id === noteId) : null;
    const base = existing || {
      title: '', body: '', color: '#6366f1', pinned: false,
      classId: (state.classes[0] && state.classes[0].id) || null
    };
    let color = base.color;
    let classId = base.classId || null;
    let pinned = base.pinned === true;

    const body = document.createElement('div');
    body.innerHTML = `
      <input class="input" id="docTitle" placeholder="Document title" maxlength="200" value="${H(base.title)}" style="font-size:17px;font-weight:700;margin-bottom:10px">
      <div class="doc-toolbar" id="docToolbar" role="toolbar" aria-label="Formatting">
        <button type="button" class="tbtn" data-cmd="bold" title="Bold"><strong>B</strong></button>
        <button type="button" class="tbtn" data-cmd="italic" title="Italic"><em>I</em></button>
        <button type="button" class="tbtn" data-cmd="underline" title="Underline"><u>U</u></button>
        <select class="select tsel" id="docFontSize" title="Font size" aria-label="Font size">
          <option value="2">Small</option><option value="3" selected>Normal</option><option value="5">Large</option><option value="6">Huge</option>
        </select>
        <label class="tbtn tcolor" title="Text color"><span data-icon="palette" data-size="14"></span><input type="color" id="docColor" value="#1e293b"></label>
        <label class="tbtn tcolor" title="Highlight"><span data-icon="highlighter" data-size="14"></span><input type="color" id="docHilite" value="#fef08a"></label>
        <button type="button" class="tbtn" data-cmd="insertUnorderedList" title="Bullet list"><span data-icon="list" data-size="14"></span></button>
        <button type="button" class="tbtn" data-cmd="insertOrderedList" title="Numbered list">1.</button>
        <button type="button" class="tbtn" id="docGrade" title="AI writing coach: glows & grows"><span data-icon="sparkles" data-size="14"></span> Grade</button>
        <button type="button" class="tbtn" id="docLink" title="Insert a link"><span data-icon="link" data-size="14"></span> Link</button>
        <button type="button" class="tbtn" id="docPageBreak" title="Insert a page break"><span data-icon="file-text" data-size="14"></span> Page break</button>
        <button type="button" class="tbtn" data-cmd="removeFormat" title="Clear formatting"><span data-icon="eraser" data-size="14"></span></button>
        <button type="button" class="tbtn" data-cmd="undo" title="Undo"><span data-icon="rotate-ccw" data-size="14"></span></button>
        <button type="button" class="tbtn" data-cmd="redo" title="Redo"><span data-icon="rotate-cw" data-size="14"></span></button>
      </div>
      <div class="doc-editor input" id="docBody" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Document text" style="line-height:1.6">${bodyToHtml(base.body)}</div>
      <div class="row-wrap" style="margin-top:10px;align-items:center">
        <span class="small muted" id="docMeta">${wordCount(htmlToText(base.body))} words</span>
        <span class="small muted" id="docSaveState" style="color:var(--green)"></span>
        <span class="grow"></span>
        <div class="row-wrap" id="docColors">${['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#a855f7', '#ec4899', '#64748b'].map(c =>
          `<button type="button" data-c="${c}" style="width:22px;height:22px;border-radius:50%;background:${c};border:${c === color ? '3px solid var(--text)' : '2px solid var(--border)'}" aria-label="Color"></button>`).join('')}
        </div>
      </div>
      <div class="row-wrap" style="margin-top:8px">
        <label class="check-row" style="margin:0"><input type="checkbox" id="docPinned" ${pinned ? 'checked' : ''}> <span><span data-icon="pin" data-size="12"></span> Pin to top</span></label>
        ${state.classes.length ? `<select class="select" id="docClass" style="width:auto;max-width:220px"><option value="">No subject</option>${state.classes.map(c => `<option value="${H(c.id)}" ${c.id === classId ? 'selected' : ''}>${H(c.icon)} ${H(c.name)}</option>`).join('')}</select>` : ''}
      </div>
      <div class="form-error" id="docError"></div>`;

    let savedId = base.id || null;
    let closed = false;
    const editor = () => body.querySelector('#docBody');

    /* The toolbar lives outside the editor, so clicking it can drop the text
       selection — which made font size / color silently do nothing. Save the
       selection when the toolbar is touched and put it back before formatting. */
    let savedRange = null;
    function saveSel() {
      try {
        const sel = document.getSelection();
        if (sel && sel.rangeCount && editor().contains(sel.anchorNode)) savedRange = sel.getRangeAt(0).cloneRange();
      } catch (e) { /* best effort */ }
    }
    function restoreSel() {
      editor().focus();
      try {
        const sel = document.getSelection();
        if (savedRange && sel) { sel.removeAllRanges(); sel.addRange(savedRange); }
      } catch (e) { /* best effort */ }
    }
    function upgradeFontTags() {
      const map = { 1: 'x-small', 2: 'small', 3: 'medium', 4: 'large', 5: 'x-large', 6: 'xx-large', 7: 'xxx-large' };
      editor().querySelectorAll('font[size]').forEach(f => {
        const span = document.createElement('span');
        span.style.fontSize = map[f.getAttribute('size')] || 'medium';
        span.innerHTML = f.innerHTML;
        f.replaceWith(span);
      });
    }
    try { if (typeof document.execCommand === 'function') document.execCommand('styleWithCSS', false, true); } catch (e) { /* older engines */ }

    function collect() {
      return {
        id: savedId || undefined,
        title: body.querySelector('#docTitle').value,
        body: sanitizeHtml(editor().innerHTML),
        color,
        pinned,
        classId: (body.querySelector('#docClass') || {}).value || null
      };
    }

    function doSave(silent) {
      if (closed) return;
      const data = collect();
      if (!data.title.trim() && !htmlToText(data.body).trim()) return;
      const clean = Store.saveNote(data);
      if (clean) {
        savedId = clean.id;
        const badge = body.querySelector('#docSaveState');
        if (badge) { badge.textContent = 'Saved'; setTimeout(() => { if (badge) badge.textContent = ''; }, 1500); }
      }
    }

    function scheduleSave() {
      const meta = body.querySelector('#docMeta');
      if (meta) meta.textContent = wordCount(htmlToText(editor().innerHTML)) + ' words';
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(doSave, 600);
    }

    /* formatting toolbar */
    body.querySelector('#docToolbar').addEventListener('mousedown', e => {
      /* keep the text selection alive when clicking toolbar buttons — but
         still let the size dropdown and color pickers open */
      saveSel();
      if (e.target.closest('button')) e.preventDefault();
    });
    body.querySelector('#docToolbar').addEventListener('click', e => {
      const btn = e.target.closest('[data-cmd]');
      if (!btn) return;
      restoreSel();
      exec(btn.dataset.cmd);
      scheduleSave();
    });
    body.querySelector('#docFontSize').addEventListener('change', e => {
      restoreSel();
      exec('fontSize', e.target.value);
      upgradeFontTags();
      e.target.value = '3';
      scheduleSave();
    });
    body.querySelector('#docColor').addEventListener('input', e => {
      restoreSel();
      exec('foreColor', e.target.value);
      scheduleSave();
    });
    body.querySelector('#docHilite').addEventListener('input', e => {
      restoreSel();
      exec('hiliteColor', e.target.value);
      scheduleSave();
    });
    body.querySelector('#docLink').addEventListener('click', () => {
      const url = global.prompt ? global.prompt('Paste the link (URL):', 'https://') : null;
      if (!url || url === 'https://') return;
      editor().focus();
      const ok = exec('createLink', url);
      if (!ok) {
        editor().insertAdjacentHTML('beforeend', `<a href="${H(url)}">${H(url)}</a>`);
      }
      scheduleSave();
    });
    body.querySelector('#docGrade').addEventListener('click', async () => {
      doSave(true);
      const text = htmlToText(editor().innerHTML);
      /* v2.17.0: explicit confirmation before the document text leaves the device. */
      if (Store.get().settings.aiConfirmDocuments !== false) {
        const ok = await UI.confirmDialog({
          title: 'Grade this document with the AI?',
          message: 'The text of "' + (body.querySelector('#docTitle').value || 'Untitled') + '" will be sent to Velocity\u2019s external AI provider for feedback (Glows & Grows). Nothing is saved anywhere but this device. This can be turned off in Settings → AI privacy.',
          confirmLabel: 'Send for grading', danger: false
        });
        if (!ok) return;
      }
      openGrader(body.querySelector('#docTitle').value, text, noteId);
    });
    body.querySelector('#docPageBreak').addEventListener('click', () => {
      const PB = '<div class="doc-pagebreak" contenteditable="false"><span>Page break</span></div>';
      editor().focus();
      let placed = exec('insertHTML', PB);
      if (!placed) editor().insertAdjacentHTML('beforeend', PB);
      scheduleSave();
    });

    editor().addEventListener('input', scheduleSave);
    body.querySelector('#docTitle').addEventListener('input', () => {
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(doSave, 600);
    });
    body.querySelector('#docColors').addEventListener('click', e => {
      const b = e.target.closest('[data-c]');
      if (!b) return;
      color = b.dataset.c;
      body.querySelectorAll('#docColors [data-c]').forEach(x => {
        x.style.border = x.dataset.c === color ? '3px solid var(--text)' : '2px solid var(--border)';
      });
      doSave(true);
    });
    body.querySelector('#docPinned').addEventListener('change', e => { pinned = e.target.checked; doSave(true); });
    const clsSel = body.querySelector('#docClass');
    if (clsSel) clsSel.addEventListener('change', e => { classId = e.target.value || null; doSave(true); });

    UI.openModal({
      title: existing ? 'Edit document' : 'New document',
      large: true,
      body,
      buttons: [
        ...(existing ? [{ label: 'Delete', class: 'btn-ghost', onClick: async () => {
          const ok = await UI.confirmDialog({
            title: 'Delete document?',
            message: `\u201c${existing.title || 'Untitled'}\u201d will be moved to trash. You can restore it from Settings \u2192 Trash.`,
            confirmLabel: 'Delete', danger: true
          });
          if (!ok) return false;
          closed = true;
          Store.deleteNote(existing.id);
          UI.closeModal();
          UI.toast('info', 'Document deleted', 'Restore it from Settings \u2192 Trash.');
        } }] : []),
        { label: 'Done', class: 'btn-primary', onClick: () => { doSave(true); UI.closeModal(); } }
      ]
    });
    setTimeout(() => { const t = body.querySelector('#docTitle'); if (t && !existing) t.focus(); }, 80);
  }

  function render(host) {
    if (!host) return;
    const state = Store.get();
    const all = notes().slice().sort((a, b) =>
      (b.pinned === true) - (a.pinned === true) ||
      (b.updatedAt || '').localeCompare(a.updatedAt || ''));

    host.innerHTML = `
      <div class="page-head">
        <div><h2>Notes & docs</h2><div class="sub">Your documents \u2014 essays, lists, brain dumps. They save as you type, and the toolbar does fonts, colors, links and page breaks.</div></div>
        <div class="row"><button class="btn btn-primary" id="newDoc"><span data-icon="plus" data-size="14"></span> New document</button></div>
      </div>
      <div class="notes-grid" id="notesGrid"></div>`;

    host.querySelector('#newDoc').addEventListener('click', () => openEditor(null));

    const grid = host.querySelector('#notesGrid');
    if (!all.length) {
      grid.innerHTML = `<div class="empty" style="grid-column:1/-1"><span class="empty-icon" data-icon="book-open" data-size="22"></span>No documents yet.<br>Write your first essay draft, reading notes, or a master plan.</div>`;
      return;
    }

    all.forEach(n => {
      const cls = state.classes.find(c => c.id === n.classId);
      const text = htmlToText(n.body).trim();
      const preview = text.slice(0, 140);
      const card = document.createElement('div');
      card.className = 'card note-card' + (n.pinned ? ' note-pinned' : '');
      card.style.borderTop = '3px solid ' + (n.color || '#6366f1');
      card.innerHTML = `
        <div class="proj-head">
          <div class="grow">
            <div class="proj-name">${n.pinned ? '<span data-icon="pin" data-size="12"></span> ' : ''}${H(n.title || 'Untitled')}</div>
            <div class="muted small">${cls ? `${H(cls.icon)} ${H(cls.name)} \u00b7 ` : ''}edited ${H(timeAgo(n.updatedAt))}</div>
          </div>
          <div class="task-actions">
            <button class="icon-btn" data-act="pin" title="${n.pinned ? 'Unpin' : 'Pin to top'}"><span data-icon="pin" data-size="14"></span></button>
            <button class="icon-btn" data-act="delete" title="Delete"><span data-icon="trash-2" data-size="14"></span></button>
          </div>
        </div>
        ${preview ? `<div class="muted" style="margin:8px 0;line-height:1.5">${H(preview)}${text.length > 140 ? '\u2026' : ''}</div>` : '<div class="muted small" style="margin:8px 0;font-style:italic">Empty document</div>'}
        <div class="spread"><span class="small muted">${wordCount(text)} words</span><button class="btn btn-sm" data-act="open">Open \u2192</button></div>`;
      card.addEventListener('click', e => {
        if (e.target.closest('[data-act]')) return;
        openEditor(n.id);
      });
      card.querySelector('[data-act="open"]').addEventListener('click', e => { e.stopPropagation(); openEditor(n.id); });
      card.querySelector('[data-act="pin"]').addEventListener('click', e => {
        e.stopPropagation();
        Store.saveNote({ ...n, pinned: !n.pinned });
      });
      card.querySelector('[data-act="delete"]').addEventListener('click', async e => {
        e.stopPropagation();
        const ok = await UI.confirmDialog({
          title: 'Delete document?',
          message: `\u201c${n.title || 'Untitled'}\u201d will be moved to trash. You can restore it from Settings \u2192 Trash.`,
          confirmLabel: 'Delete', danger: true
        });
        if (ok) {
          Store.deleteNote(n.id);
          UI.toast('info', 'Document deleted', 'Restore it from Settings \u2192 Trash.');
        }
      });
      grid.appendChild(card);
    });
  }

  global.Views = global.Views || {};
  global.Views.notes = { title: 'Notes & docs', render, openEditor, gradePrompt, parseGrade, offlineGrade };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.Views.notes;
})(typeof window !== 'undefined' ? window : globalThis);
