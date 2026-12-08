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

  function bodyToHtml(body) {
    const b = String(body || '');
    if (looksLikeHtml(b)) return b;
    return H(b).replace(/\n/g, '<br>');
  }

  function htmlToText(html) {
    const d = document.createElement('div');
    d.innerHTML = String(html || '');
    d.querySelectorAll('.doc-pagebreak').forEach(pb => pb.replaceWith(document.createTextNode('\n\u2014\u2014 page break \u2014\u2014\n')));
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
        <label class="tbtn tcolor" title="Text color">\ud83c\udfa8<input type="color" id="docColor" value="#1e293b"></label>
        <label class="tbtn tcolor" title="Highlight">\ud83d\udd8d\ufe0f<input type="color" id="docHilite" value="#fef08a"></label>
        <button type="button" class="tbtn" data-cmd="insertUnorderedList" title="Bullet list">\u2022\u2009\u2630</button>
        <button type="button" class="tbtn" data-cmd="insertOrderedList" title="Numbered list">1.</button>
        <button type="button" class="tbtn" id="docLink" title="Insert a link">\ud83d\udd17 Link</button>
        <button type="button" class="tbtn" id="docPageBreak" title="Insert a page break">\ud83d\udcc4 Page break</button>
        <button type="button" class="tbtn" data-cmd="removeFormat" title="Clear formatting">\u2715\u1d3d</button>
        <button type="button" class="tbtn" data-cmd="undo" title="Undo">\u21b6</button>
        <button type="button" class="tbtn" data-cmd="redo" title="Redo">\u21b7</button>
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
        <label class="check-row" style="margin:0"><input type="checkbox" id="docPinned" ${pinned ? 'checked' : ''}> <span>\ud83d\udccc Pin to top</span></label>
        ${state.classes.length ? `<select class="select" id="docClass" style="width:auto;max-width:220px"><option value="">No subject</option>${state.classes.map(c => `<option value="${H(c.id)}" ${c.id === classId ? 'selected' : ''}>${H(c.icon)} ${H(c.name)}</option>`).join('')}</select>` : ''}
      </div>
      <div class="form-error" id="docError"></div>`;

    let savedId = base.id || null;
    let closed = false;
    const editor = () => body.querySelector('#docBody');

    function collect() {
      return {
        id: savedId || undefined,
        title: body.querySelector('#docTitle').value,
        body: editor().innerHTML,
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
        if (badge) { badge.textContent = '\u2713 Saved'; setTimeout(() => { if (badge) badge.textContent = ''; }, 1500); }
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
      /* keep the text selection alive when clicking toolbar buttons */
      if (e.target.closest('button, select, input')) e.preventDefault();
    });
    body.querySelector('#docToolbar').addEventListener('click', e => {
      const btn = e.target.closest('[data-cmd]');
      if (!btn) return;
      editor().focus();
      exec(btn.dataset.cmd);
      scheduleSave();
    });
    body.querySelector('#docFontSize').addEventListener('change', e => {
      editor().focus();
      exec('fontSize', e.target.value);
      e.target.value = '3';
      scheduleSave();
    });
    body.querySelector('#docColor').addEventListener('input', e => {
      editor().focus();
      exec('foreColor', e.target.value);
      scheduleSave();
    });
    body.querySelector('#docHilite').addEventListener('input', e => {
      editor().focus();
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
      title: existing ? '\ud83d\udcc4 Edit document' : '\ud83d\udcc4 New document',
      large: true,
      body,
      buttons: [
        ...(existing ? [{ label: '\ud83d\uddd1\ufe0f Delete', class: 'btn-ghost', onClick: async () => {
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
        <div class="row"><button class="btn btn-primary" id="newDoc">\uff0b New document</button></div>
      </div>
      <div class="notes-grid" id="notesGrid"></div>`;

    host.querySelector('#newDoc').addEventListener('click', () => openEditor(null));

    const grid = host.querySelector('#notesGrid');
    if (!all.length) {
      grid.innerHTML = `<div class="empty" style="grid-column:1/-1"><span class="empty-icon">\ud83d\udcd3</span>No documents yet.<br>Write your first essay draft, reading notes, or a master plan.</div>`;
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
            <div class="proj-name">${n.pinned ? '\ud83d\udccc ' : ''}${H(n.title || 'Untitled')}</div>
            <div class="muted small">${cls ? `${H(cls.icon)} ${H(cls.name)} \u00b7 ` : ''}edited ${H(timeAgo(n.updatedAt))}</div>
          </div>
          <div class="task-actions">
            <button class="icon-btn" data-act="pin" title="${n.pinned ? 'Unpin' : 'Pin to top'}">${n.pinned ? '\ud83d\udccd' : '\ud83d\udccc'}</button>
            <button class="icon-btn" data-act="delete" title="Delete">\ud83d\uddd1\ufe0f</button>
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
  global.Views.notes = { title: 'Notes & docs', render, openEditor };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.Views.notes;
})(typeof window !== 'undefined' ? window : globalThis);
