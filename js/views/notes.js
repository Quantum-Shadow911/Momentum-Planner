/* Momentum — Notes & docs: personal documents with autosave, pinning and class links. */
(function (global) {
  'use strict';

  const H = s => Utils.escapeHtml(s || '');
  let saveTimer = null;
  let lastSavedSnapshot = '';

  function notes() { return Store.get().notes; }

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
      <textarea class="input" id="docBody" rows="14" placeholder="Start typing… everything saves automatically." style="line-height:1.6;resize:vertical">${H(base.body)}</textarea>
      <div class="row-wrap" style="margin-top:10px;align-items:center">
        <span class="small muted" id="docMeta">${wordCount(base.body)} words</span>
        <span class="small muted" id="docSaveState" style="color:var(--green)"></span>
        <span class="grow"></span>
        <div class="row-wrap" id="docColors">${['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#a855f7', '#ec4899', '#64748b'].map(c =>
          `<button type="button" data-c="${c}" style="width:22px;height:22px;border-radius:50%;background:${c};border:${c === color ? '3px solid var(--text)' : '2px solid var(--border)'}" aria-label="Color"></button>`).join('')}
        </div>
      </div>
      <div class="row-wrap" style="margin-top:8px">
        <label class="check-row" style="margin:0"><input type="checkbox" id="docPinned" ${pinned ? 'checked' : ''}> <span>📌 Pin to top</span></label>
        ${state.classes.length ? `<select class="select" id="docClass" style="width:auto;max-width:220px"><option value="">No subject</option>${state.classes.map(c => `<option value="${H(c.id)}" ${c.id === classId ? 'selected' : ''}>${H(c.icon)} ${H(c.name)}</option>`).join('')}</select>` : ''}
      </div>
      <div class="form-error" id="docError"></div>`;

    let savedId = base.id || null;
    let closed = false;

    function collect() {
      return {
        id: savedId || undefined,
        title: body.querySelector('#docTitle').value,
        body: body.querySelector('#docBody').value,
        color,
        pinned,
        classId: (body.querySelector('#docClass') || {}).value || null
      };
    }

    function doSave(silent) {
      if (closed) return;
      const data = collect();
      if (!data.title.trim() && !data.body.trim()) return;
      const clean = Store.saveNote(data);
      if (clean) {
        savedId = clean.id;
        const badge = body.querySelector('#docSaveState');
        if (badge) { badge.textContent = '✓ Saved'; setTimeout(() => { if (badge) badge.textContent = ''; }, 1500); }
      }
    }

    body.querySelector('#docBody').addEventListener('input', () => {
      const meta = body.querySelector('#docMeta');
      if (meta) meta.textContent = wordCount(body.querySelector('#docBody').value) + ' words';
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(doSave, 600);
    });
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
      title: existing ? '📄 Edit document' : '📄 New document',
      large: true,
      body,
      buttons: [
        ...(existing ? [{ label: '🗑️ Delete', class: 'btn-ghost', onClick: async () => {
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
      ],
      onCloseForce: () => { closed = true; doSave(true); }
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
        <div><h2>Notes & docs</h2><div class="sub">Your documents — essays, lists, brain dumps. They save as you type.</div></div>
        <div class="row"><button class="btn btn-primary" id="newDoc">＋ New document</button></div>
      </div>
      <div class="notes-grid" id="notesGrid"></div>`;

    host.querySelector('#newDoc').addEventListener('click', () => openEditor(null));

    const grid = host.querySelector('#notesGrid');
    if (!all.length) {
      grid.innerHTML = `<div class="empty" style="grid-column:1/-1"><span class="empty-icon">📓</span>No documents yet.<br>Write your first essay draft, reading notes, or a master plan.</div>`;
      return;
    }

    all.forEach(n => {
      const cls = state.classes.find(c => c.id === n.classId);
      const preview = (n.body || '').trim().slice(0, 140);
      const card = document.createElement('div');
      card.className = 'card note-card' + (n.pinned ? ' note-pinned' : '');
      card.style.borderTop = '3px solid ' + (n.color || '#6366f1');
      card.innerHTML = `
        <div class="proj-head">
          <div class="grow">
            <div class="proj-name">${n.pinned ? '📌 ' : ''}${H(n.title || 'Untitled')}</div>
            <div class="muted small">${cls ? `${H(cls.icon)} ${H(cls.name)} · ` : ''}edited ${H(timeAgo(n.updatedAt))}</div>
          </div>
          <div class="task-actions">
            <button class="icon-btn" data-act="pin" title="${n.pinned ? 'Unpin' : 'Pin to top'}">${n.pinned ? '📍' : '📌'}</button>
            <button class="icon-btn" data-act="delete" title="Delete">🗑️</button>
          </div>
        </div>
        ${preview ? `<div class="muted" style="margin:8px 0;line-height:1.5">${H(preview)}${(n.body || '').length > 140 ? '…' : ''}</div>` : '<div class="muted small" style="margin:8px 0;font-style:italic">Empty document</div>'}
        <div class="spread"><span class="small muted">${wordCount(n.body)} words</span><button class="btn btn-sm" data-act="open">Open →</button></div>`;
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
          message: `“${n.title || 'Untitled'}” will be moved to trash. You can restore it from Settings → Trash.`,
          confirmLabel: 'Delete', danger: true
        });
        if (ok) {
          Store.deleteNote(n.id);
          UI.toast('info', 'Document deleted', 'Restore it from Settings → Trash.');
        }
      });
      grid.appendChild(card);
    });
  }

  global.Views = global.Views || {};
  global.Views.notes = { title: 'Notes & docs', render, openEditor };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.Views.notes;
})(typeof window !== 'undefined' ? window : globalThis);
