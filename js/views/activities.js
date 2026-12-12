/* Momentum — Activities & Events: real events (practice, meetings, performances)
   and your own important dates, in one editable place. They appear in the
   calendar but are not to-do items. */
(function (global) {
  'use strict';

  function isActivity(e) { return e.kind !== 'key-date'; }
  function kindBadge(e) {
    return isActivity(e)
      ? '<span class="badge" style="background:var(--green-soft);color:var(--green)"><span data-icon="star" data-size="12"></span>Event</span>'
      : '<span class="badge" style="background:var(--accent-soft);color:var(--accent)"><span data-icon="pin" data-size="12"></span>Important date</span>';
  }

  function render(host) {
    const state = Store.get();
    const today = Utils.todayStr();
    const upcoming = Priority.upcomingEvents(state, 30);
    const pastAll = state.events.filter(e => e.date < today);
    const past = pastAll.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);

    host.innerHTML = `
      <div class="page-head">
        <div><h2>Clubs &amp; events</h2><div class="sub">Keep track of practices, club meetings, important dates, and other plans — everything here can be edited.</div></div>
        <div class="row">
          <button class="btn" id="newKeyDate"><span data-icon="pin" data-size="14"></span> Important date</button>
          <button class="btn btn-primary" id="newEvent"><span data-icon="plus" data-size="15"></span> New event</button>
        </div>
      </div>
      <div id="eventsBody"></div>
      ${past.length ? `<div class="detail-section" style="margin-top:24px">
        <button class="link-btn" id="pastToggle"> Past events (${pastAll.length})</button>
        <div id="pastArea" style="margin-top:10px"></div></div>` : ''}
    `;
    host.querySelector('#newEvent').addEventListener('click', () => openEventEditor());
    host.querySelector('#newKeyDate').addEventListener('click', () => openEventEditor(null, { kind: 'key-date' }));

    const body = host.querySelector('#eventsBody');
    if (!upcoming.length) {
      body.innerHTML = `<div class="empty"><span class="empty-icon" data-icon="star" data-size="22"></span>No upcoming events or important dates in the next 30 days.<br>Add soccer practice, club meetings, picture day, appointments…</div>`;
    } else {
      let lastDate = null;
      upcoming.forEach(e => {
        if (e.date !== lastDate) {
          lastDate = e.date;
          const head = document.createElement('div');
          head.className = 'agenda-day-head';
          const n = Utils.daysUntil(e.date, today);
          const rel = n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : Utils.DOW[Utils.parseDate(e.date).getDay()];
          head.innerHTML = `<span class="agd-date">${H(Utils.fmtDate(e.date, { long: true }))}</span><span class="agd-rel">${H(rel)}</span>`;
          body.appendChild(head);
        }
        body.appendChild(eventRow(e, host));
      });
    }

    const pastToggle = host.querySelector('#pastToggle');
    if (pastToggle) {
      pastToggle.addEventListener('click', () => {
        const area = host.querySelector('#pastArea');
        if (area.innerHTML) { area.innerHTML = ''; pastToggle.textContent = `▸ Past events (${pastAll.length})`; return; }
        past.forEach(e => area.appendChild(eventRow(e, host)));
        pastToggle.textContent = `▾ Past events (${pastAll.length})`;
      });
    }
  }

  function eventRow(e, host) {
    const row = document.createElement('div');
    row.className = 'task-item';
    row.style.borderLeft = `3px solid ${e.color}`;
    const dur = e.time && e.endTime ? Utils.fmtDuration(Math.max(0, Utils.minutesOf(e.endTime) - Utils.minutesOf(e.time))) : '';
    row.innerHTML = `
      <div style="font-size:20px">${H(e.icon)}</div>
      <div class="task-main">
        <div class="task-title">${H(e.title)}</div>
        <div class="task-meta">
          ${kindBadge(e)}
          ${H(Priority.recurrenceLabel(e))}
          ${e.time ? `<span class="meta-txt"><span data-icon="clock" data-size="12"></span>${H(Utils.fmtTime(e.time))}${e.endTime ? '–' + H(Utils.fmtTime(e.endTime)) : ''}${dur ? ' (' + H(dur) + ')' : ''}</span>` : ''}
          ${e.location ? `<span class="meta-txt"><span data-icon="pin" data-size="12"></span>${H(e.location)}</span>` : ''}
          ${e.notes ? `<span class="meta-txt"><span data-icon="pencil" data-size="12"></span>${H(e.notes.slice(0, 60))}</span>` : ''}
        </div>
      </div>
      <div class="task-actions">
        <button class="icon-btn" data-act="edit" title="Edit event"><span data-icon="pencil" data-size="15"></span></button>
        <button class="icon-btn" data-act="delete" title="Delete event"><span data-icon="trash-2" data-size="15"></span></button>
      </div>`;
    row.querySelector('[data-act="edit"]').addEventListener('click', () => openEventEditor(e.id));
    row.querySelector('[data-act="delete"]').addEventListener('click', async () => {
      const ok = await UI.confirmDialog({ title: 'Delete event?', message: `“${e.title}” will be moved to trash.`, confirmLabel: 'Delete', danger: true });
      if (ok) { Store.deleteEvent(e.id); UI.toast('info', 'Event deleted', 'Restore it from Settings → Trash.'); }
    });
    return row;
  }

  function openEventEditor(eventId, opts) {
    const state = Store.get();
    const e = eventId ? Store.getEvent(eventId) : null;
    const kind = e ? (e.kind || 'activity') : ((opts && opts.kind) === 'key-date' ? 'key-date' : 'activity');
    const isKey = kind === 'key-date';
    const base = e || {
      title: '', date: Utils.todayStr(), time: null, endTime: null, location: '',
      icon: isKey ? '📌' : '⭐', color: isKey ? '#6366f1' : '#10b981', categoryId: (state.categories[0] && state.categories[0].id) || null, notes: ''
    };

    function readEventRecurrence() {
      const rec = UI.buildRecurrence(document);
      if (rec.type !== 'custom') return rec.type ? { type: rec.type, interval: 1 } : { type: 'none', interval: 1 };
      return rec;
    }

    UI.openModal({
      title: isKey ? (e ? 'Edit important date' : 'New important date') : (e ? 'Edit event' : 'New event'),
      body: `
        <div class="field-row">
          <div class="field"><label>${isKey ? 'Important date *' : 'Event *'}</label><input class="input" id="evTitle" maxlength="200" value="${H(base.title)}" placeholder="${isKey ? 'e.g. Picture day, semester ends' : 'e.g. Soccer practice'}"></div>
          <div class="field"><label>Icon</label><select class="select" id="evIcon">
            ${['⭐', '⚽', '🎵', '🎭', '🏆', '🤝', '📌', '🏥', '✈️', '🎂'].map(i => `<option ${i === base.icon ? 'selected' : ''}>${i}</option>`).join('')}
          </select></div>
        </div>
        <div class="field-row-3">
          <div class="field"><label>Date *</label><input class="input" type="date" id="evDate" value="${H(base.date)}"></div>
          <div class="field"><label>Start time</label><input class="input" type="time" id="evTime" value="${H(base.time || '')}"></div>
          <div class="field"><label>End time</label><input class="input" type="time" id="evEnd" value="${H(base.endTime || '')}"></div>
        </div>
        <div class="field-row">
          <div class="field"><label>Location</label><input class="input" id="evLoc" maxlength="120" value="${H(base.location)}" placeholder="e.g. Main field"></div>
          <div class="field"><label>Repeats</label><select class="select" id="evRec" name="recurrenceType">
            <option value="" ${!base.recurrence || base.recurrence.type === 'none' ? 'selected' : ''}>Does not repeat</option>
            <option value="weekly" ${base.recurrence && base.recurrence.type === 'weekly' ? 'selected' : ''}>Every week</option>
            <option value="biweekly" ${base.recurrence && base.recurrence.type === 'biweekly' ? 'selected' : ''}>Every 2 weeks</option>
            <option value="daily" ${base.recurrence && base.recurrence.type === 'daily' ? 'selected' : ''}>Every day</option>
            <option value="weekdays" ${base.recurrence && base.recurrence.type === 'weekdays' ? 'selected' : ''}>Every weekday</option>
            <option value="monthly" ${base.recurrence && base.recurrence.type === 'monthly' ? 'selected' : ''}>Every month</option>
            <option value="custom" ${base.recurrence && base.recurrence.type === 'custom' ? 'selected' : ''}>Custom…</option>
          </select></div>
        </div>
        <div class="field" id="recCustomRow" style="display:none">
          <label>Custom repeat</label>
          <div class="field-row">
            <div class="field"><label>Every</label><input class="input" type="number" min="1" max="52" name="recurrenceInterval" value="${base.recurrence && base.recurrence.interval ? base.recurrence.interval : 1}"></div>
            <div class="field"><label>Unit</label><select class="select" name="recurrenceUnit">
              <option value="day" ${base.recurrence && base.recurrence.unit === 'day' ? 'selected' : ''}>day(s) \u2014 every 3 days</option>
              <option value="week" ${!base.recurrence || !base.recurrence.unit || base.recurrence.unit === 'week' ? 'selected' : ''}>week(s) \u2014 every 2 weeks</option>
              <option value="month" ${base.recurrence && base.recurrence.unit === 'month' ? 'selected' : ''}>month(s) \u2014 every 3 months</option>
            </select></div>
          </div>
          <div class="row-wrap" id="recDows" style="margin-top:6px">
            ${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((d, i) => `<label class="check-row" style="display:inline-flex;margin-right:8px"><input type="checkbox" value="${i}" ${base.recurrence && base.recurrence.type === 'custom' && Array.isArray(base.recurrence.weekdays) && base.recurrence.weekdays.includes(i) ? 'checked' : ''}> ${d}</label>`).join('')}
          </div>
          <p class="muted small" style="margin:6px 0 0">Pick weekdays for weekly repeats \u2014 or leave all unticked to repeat on the same weekday as the event date.</p>
        </div>
        <div class="field-row">
          <div class="field"><label>Category</label><select class="select" id="evCat">
            <option value="">None</option>
            ${state.categories.map(c => `<option value="${H(c.id)}" ${base.categoryId === c.id ? 'selected' : ''}>${H(c.icon)} ${H(c.name)}</option>`).join('')}
          </select></div>
        </div>
        <div class="field"><label>Notes</label><textarea class="textarea" id="evNotes" placeholder="What to bring, who's going…">${H(base.notes)}</textarea></div>
        <div class="form-error" id="evError"></div>`,
      buttons: [
        { label: 'Cancel', class: 'btn-ghost', onClick: () => UI.closeModal() },
        {
          label: e ? 'Save changes' : (isKey ? 'Add date' : 'Create event'), class: 'btn-primary',
          onClick: () => {
            const title = document.getElementById('evTitle').value.trim();
            const date = document.getElementById('evDate').value;
            if (!title) { document.getElementById('evError').textContent = 'Please enter an event name.'; return false; }
            if (!date) { document.getElementById('evError').textContent = 'Please pick a date.'; return false; }
            Store.saveEvent({
              id: eventId || undefined, title, date,
              time: document.getElementById('evTime').value || null,
              endTime: document.getElementById('evEnd').value || null,
              location: document.getElementById('evLoc').value.trim(),
              icon: document.getElementById('evIcon').value,
              categoryId: document.getElementById('evCat').value || null,
              recurrence: readEventRecurrence(),
              notes: document.getElementById('evNotes').value,
              color: e ? e.color : base.color,
              kind
            });
            UI.toast('success', e ? (isKey ? 'Important date updated' : 'Event updated') : (isKey ? 'Important date added' : 'Event created'), title);
            UI.closeModal();
          }
        }
      ],
      onOpen: (backdrop, mbody) => {
        const recSel = mbody.querySelector('#evRec');
        const unitSel = mbody.querySelector('[name="recurrenceUnit"]');
        const customRow = mbody.querySelector('#recCustomRow');
        const dows = mbody.querySelector('#recDows');
        const sync = () => {
          if (!recSel || !customRow) return;
          const isCustom = recSel.value === 'custom';
          customRow.style.display = isCustom ? '' : 'none';
          if (dows && unitSel) dows.style.display = unitSel.value === 'week' ? '' : 'none';
        };
        if (recSel) recSel.addEventListener('change', sync);
        if (unitSel) unitSel.addEventListener('change', sync);
        sync();
      }
    });
  }

  global.Views = global.Views || {};
  global.Views.activities = { title: 'Clubs & events', render, openEventEditor };
})(typeof window !== 'undefined' ? window : globalThis);
