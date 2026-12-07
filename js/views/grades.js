/* Momentum — Grades: log scores per class, averages and letter grades. */
(function (global) {
  'use strict';

  const H = s => Utils.escapeHtml(s || '');
  const KIND_ICONS = { test: '📄', quiz: '❓', homework: '📝', project: '🏗️', other: '⭐' };

  /* Standard letter scale */
  function letterFor(pct) {
    if (pct >= 97) return 'A+';
    if (pct >= 93) return 'A';
    if (pct >= 90) return 'A-';
    if (pct >= 87) return 'B+';
    if (pct >= 83) return 'B';
    if (pct >= 80) return 'B-';
    if (pct >= 77) return 'C+';
    if (pct >= 73) return 'C';
    if (pct >= 70) return 'C-';
    if (pct >= 67) return 'D+';
    if (pct >= 63) return 'D';
    if (pct >= 60) return 'D-';
    return 'F';
  }

  function toneFor(pct) {
    if (pct >= 90) return 'tone-green';
    if (pct >= 80) return 'tone-accent';
    if (pct >= 70) return '';
    return 'tone-red';
  }

  function grades() { return Store.get().grades || []; }

  function classAvg(gv, classId) {
    const list = gv.filter(g => g.classId === classId);
    if (!list.length) return null;
    const pts = list.reduce((s, g) => s + g.score, 0);
    const max = list.reduce((s, g) => s + g.max, 0);
    if (!max) return null;
    return Math.round((pts / max) * 1000) / 10;
  }

  function openEditor(gradeId, presetClassId) {
    const state = Store.get();
    const existing = gradeId ? grades().find(g => g.id === gradeId) : null;
    const base = existing || {
      title: '', score: '', max: 100, date: Utils.todayStr(), kind: 'other',
      classId: presetClassId || (state.classes[0] && state.classes[0].id) || null
    };

    const body = document.createElement('div');
    body.innerHTML = `
      <div class="field"><label>What was it? *</label><input class="input" id="grTitle" maxlength="200" value="${H(base.title)}" placeholder="e.g. Chapter 4 Test"></div>
      <div class="field-row-3">
        <div class="field"><label>Score *</label><input class="input" id="grScore" type="number" min="0" step="0.5" value="${H(base.score)}" placeholder="e.g. 87"></div>
        <div class="field"><label>Out of</label><input class="input" id="grMax" type="number" min="1" step="0.5" value="${H(base.max)}" placeholder="100"></div>
        <div class="field"><label>Date</label><input class="input" id="grDate" type="date" value="${H(base.date)}"></div>
      </div>
      <div class="field-row-3">
        <div class="field"><label>Class</label><select class="select" id="grClass"><option value="">No class</option>${state.classes.map(c => `<option value="${H(c.id)}" ${c.id === base.classId ? 'selected' : ''}>${H(c.icon)} ${H(c.name)}</option>`).join('')}</select></div>
        <div class="field"><label>Type</label><select class="select" id="grKind">${['test', 'quiz', 'homework', 'project', 'other'].map(k => `<option value="${k}" ${k === base.kind ? 'selected' : ''}>${KIND_ICONS[k]} ${k[0].toUpperCase() + k.slice(1)}</option>`).join('')}</select></div>
      </div>
      <div class="form-error" id="grError"></div>`;

    UI.openModal({
      title: existing ? '✏️ Edit score' : '＋ Add a score',
      body,
      buttons: [
        { label: 'Cancel', class: 'btn-ghost', onClick: () => UI.closeModal() },
        {
          label: existing ? 'Save changes' : 'Add score', class: 'btn-primary',
          onClick: () => {
            const title = body.querySelector('#grTitle').value.trim();
            const score = Number(body.querySelector('#grScore').value);
            const max = Number(body.querySelector('#grMax').value) || 100;
            const err = body.querySelector('#grError');
            if (!title) { err.textContent = 'Please enter what this score was for.'; return false; }
            if (!Number.isFinite(score) || score < 0) { err.textContent = 'Please enter the score you got (a number).'; return false; }
            if (score > max) { err.textContent = 'The score can\u2019t be bigger than the total points.'; return false; }
            UI.closeModal();
            Store.saveGrade({
              id: gradeId || undefined, title, score, max,
              date: body.querySelector('#grDate').value || Utils.todayStr(),
              kind: body.querySelector('#grKind').value,
              classId: body.querySelector('#grClass').value || null
            });
            UI.toast('success', existing ? 'Score updated' : 'Score added', title);
          }
        }
      ]
    });
  }

  function render(host) {
    if (!host) return;
    const state = Store.get();
    const gv = grades();

    host.innerHTML = `
      <div class="page-head">
        <div><h2>Grades</h2><div class="sub">Log your scores and watch your averages climb. 📈</div></div>
        <div class="row"><button class="btn btn-primary" id="newGrade">＋ Add a score</button></div>
      </div>
      <div id="gradesBody"></div>`;

    host.querySelector('#newGrade').addEventListener('click', () => openEditor(null, null));
    const wrap = host.querySelector('#gradesBody');

    if (!state.classes.length) {
      wrap.innerHTML = `<div class="empty"><span class="empty-icon">🏫</span>Add your classes first, then your scores will turn into averages here.</div>`;
      return;
    }

    /* Overall summary */
    const overall = classAvg(gv, null) === null ? null : null; /* overall = weighted across all graded items */
    let overallPct = null;
    if (gv.length) {
      const pts = gv.reduce((s, g) => s + g.score, 0);
      const max = gv.reduce((s, g) => s + g.max, 0);
      if (max) overallPct = Math.round((pts / max) * 1000) / 10;
    }

    const head = document.createElement('div');
    head.className = 'grid grid-3';
    head.style.marginBottom = '16px';
    head.innerHTML = `
      <div class="stat"><span class="stat-label">Graded items</span><span class="stat-value">${gv.length}</span><span class="stat-sub">logged so far</span></div>
      <div class="stat"><span class="stat-label">Overall average</span><span class="stat-value ${overallPct === null ? '' : toneFor(overallPct)}">${overallPct === null ? '—' : overallPct + '%'}</span><span class="stat-sub">${overallPct === null ? 'add a score to start' : 'letter ' + letterFor(overallPct)}</span></div>
      <div class="stat"><span class="stat-label">Best class</span><span class="stat-value tone-green">${(() => {
        const avgs = state.classes.map(c => ({ c, a: classAvg(gv, c.id) })).filter(x => x.a !== null);
        return avgs.length ? `${H(avgs.sort((x, y) => y.a - x.a)[0].c.icon)} ${avgs.sort((x, y) => y.a - x.a)[0].a}%` : '—';
      })()}</span><span class="stat-sub">keep it up!</span></div>`;
    wrap.appendChild(head);

    const grid = document.createElement('div');
    grid.className = 'grid grid-2';

    state.classes.forEach(c => {
      const list = gv.filter(g => g.classId === c.id).sort((a, b) => b.date.localeCompare(a.date));
      const avg = classAvg(gv, c.id);
      const card = document.createElement('div');
      card.className = 'card';
      card.innerHTML = `
        <div class="card-title">
          <span><span class="dot" style="background:${H(c.color)}"></span> ${H(c.icon)} ${H(c.name)}</span>
          <span class="row" style="gap:8px">
            ${avg !== null ? `<span class="badge ${avg >= 90 ? 'badge-done' : avg >= 70 ? 'badge-cat' : 'badge-overdue'}">${avg}% · ${letterFor(avg)}</span>` : '<span class="badge">no scores yet</span>'}
            <button class="btn btn-sm btn-primary" data-add>＋</button>
          </span>
        </div>
        <div class="avg-track" style="margin-bottom:10px"><div class="progress ${avg !== null && avg >= 90 ? 'green' : ''}"><div style="width:${avg === null ? 0 : Math.min(100, avg)}%"></div></div></div>
        <div class="grade-list" data-list></div>`;
      card.querySelector('[data-add]').addEventListener('click', () => openEditor(null, c.id));
      const listHost = card.querySelector('[data-list]');
      if (!list.length) {
        listHost.innerHTML = `<div class="muted small">No scores for this class yet. Add test, quiz and homework scores to see the average.</div>`;
      } else {
        list.forEach(g => {
          const pct = Math.round((g.score / g.max) * 1000) / 10;
          const row = document.createElement('div');
          row.className = 'task-item';
          row.innerHTML = `
            <div class="task-main">
              <div class="task-title">${KIND_ICONS[g.kind] || '⭐'} ${H(g.title)}</div>
              <div class="task-meta">
                <span class="meta-txt">📅 ${H(Utils.fmtDateSmart(g.date))}</span>
                <span class="meta-txt">${H(g.score)} / ${H(g.max)}</span>
                <span class="badge ${pct >= 90 ? 'badge-done' : pct >= 70 ? 'badge-cat' : 'badge-overdue'}">${pct}% · ${letterFor(pct)}</span>
              </div>
            </div>
            <div class="task-actions">
              <button class="icon-btn" data-edit title="Edit">✏️</button>
              <button class="icon-btn" data-del title="Delete">🗑️</button>
            </div>`;
          row.querySelector('[data-edit]').addEventListener('click', () => openEditor(g.id, null));
          row.querySelector('[data-del]').addEventListener('click', async () => {
            const ok = await UI.confirmDialog({ title: 'Delete score?', message: `“${g.title}” (${g.score}/${g.max}) will be removed.`, confirmLabel: 'Delete', danger: true });
            if (ok) { Store.deleteGrade(g.id); UI.toast('info', 'Score removed', ''); }
          });
          listHost.appendChild(row);
        });
      }
      grid.appendChild(card);
    });
    wrap.appendChild(grid);

    /* Unassigned scores */
    const loose = gv.filter(g => !g.classId || !state.classes.some(c => c.id === g.classId));
    if (loose.length) {
      const card = document.createElement('div');
      card.className = 'card';
      card.style.marginTop = '16px';
      card.innerHTML = `<div class="card-title"><span>📦 Scores without a class</span></div><div class="grade-list" data-loose></div>`;
      const lh = card.querySelector('[data-loose]');
      loose.forEach(g => {
        const pct = Math.round((g.score / g.max) * 1000) / 10;
        const row = document.createElement('div');
        row.className = 'task-item';
        row.innerHTML = `<div class="task-main"><div class="task-title">${KIND_ICONS[g.kind] || '⭐'} ${H(g.title)}</div><div class="task-meta"><span class="meta-txt">${H(g.score)}/${H(g.max)}</span><span class="badge badge-cat">${pct}% · ${letterFor(pct)}</span></div></div><div class="task-actions"><button class="icon-btn" data-del title="Delete">🗑️</button></div>`;
        row.querySelector('[data-del]').addEventListener('click', async () => {
          const ok = await UI.confirmDialog({ title: 'Delete score?', message: `“${g.title}” will be removed.`, confirmLabel: 'Delete', danger: true });
          if (ok) Store.deleteGrade(g.id);
        });
        lh.appendChild(row);
      });
      wrap.appendChild(card);
    }
  }

  global.Views = global.Views || {};
  global.Views.grades = { title: 'Grades', render, openEditor, letterFor, classAvg };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.Views.grades;
})(typeof window !== 'undefined' ? window : globalThis);
