/* Momentum — reminders: in-app toasts always; browser notifications only with
   explicit permission. Covers tasks (due dates), events & important dates, and
   a once-a-day morning digest. Nothing is faked: if permission is missing, the
   UI says so. */
(function (global) {
  'use strict';

  let timer = null;
  const notifySupport = typeof global.Notification !== 'undefined';

  function notificationState() {
    if (!notifySupport) return 'unsupported';
    return global.Notification.permission; // 'default' | 'granted' | 'denied'
  }

  async function requestPermission() {
    if (!notifySupport) return 'unsupported';
    try {
      return await global.Notification.requestPermission();
    } catch (e) {
      return notificationState();
    }
  }

  function taskKey(t, mins) {
    return `${t.id}|${t.dueDate || ''}|${t.time || ''}|${mins}`;
  }

  function eventKey(e, mins) {
    return `${e.id}|${e.date}|${e.time || ''}|${mins}`;
  }

  function taskDateTime(t) {
    if (!t.dueDate) return null;
    const d = Utils.parseDate(t.dueDate);
    if (!d) return null;
    const mins = Utils.minutesOf(t.time);
    if (mins != null) d.setMinutes(mins);
    else d.setMinutes(23, 59, 999); // end of day
    return d;
  }

  function eventDateTime(e) {
    if (!e.date) return null;
    const d = Utils.parseDate(e.date);
    if (!d) return null;
    const mins = Utils.minutesOf(e.time);
    if (mins != null) d.setMinutes(mins);
    else d.setHours(8, 0, 0, 0); // all-day events remind in the morning
    return d;
  }

  function deliver(key, title, msg, onClick, kind) {
    if (global.UI) {
      global.UI.toast(kind || 'warning', title, msg, onClick);
    }
    const settings = Store.get().settings;
    if (settings.browserNotifications && notificationState() === 'granted') {
      try {
        const n = new global.Notification(title, { body: msg, tag: key, silent: false });
        n.onclick = () => { global.focus(); n.close(); if (onClick) onClick(); };
      } catch (e) { /* notifications can fail silently on mobile browsers */ }
    }
  }

  function checkTasks(state, now) {
    const settings = state.settings;
    state.tasks.forEach(t => {
      if (t.status === 'completed') return;
      const when = taskDateTime(t);
      if (!when) return;
      const times = (t.reminders && t.reminders.length) ? t.reminders : [settings.reminderDefault];
      times.forEach(minsBefore => {
        const fireAt = when.getTime() - minsBefore * 60000;
        const key = taskKey(t, minsBefore);
        if (t.notified.includes(key)) return;
        if (now >= fireAt && now - fireAt < 12 * 3600000) {
          t.notified.push(key);
          const overdue = now > when.getTime();
          const msg = overdue
            ? `Was due ${Utils.fmtDateSmart(t.dueDate)}${t.time ? ' at ' + Utils.fmtTime(t.time) : ''}`
            : `Due ${Utils.fmtDateSmart(t.dueDate)}${t.time ? ' at ' + Utils.fmtTime(t.time) : ''} — in ${Utils.fmtDuration(Math.max(0, Math.round((when.getTime() - now) / 60000)))}`;
          deliver(key, '⏰ ' + t.title, msg, () => {
            if (global.App) global.App.openTask(t.id);
          }, overdue ? 'danger' : 'warning');
        }
      });
    });
  }

  function checkEvents(state, now) {
    const minsBefore = state.settings.eventReminderDefault;
    state.events.forEach(e => {
      if (!e.notified) e.notified = [];
      const when = eventDateTime(e);
      if (!when) return;
      const key = eventKey(e, minsBefore);
      if (e.notified.includes(key)) return;
      const fireAt = when.getTime() - minsBefore * 60000;
      if (now >= fireAt && now - fireAt < 12 * 3600000) {
        e.notified.push(key);
        const isKey = e.kind === 'key-date';
        const icon = isKey ? '📌' : '⭐';
        const until = now <= when.getTime()
          ? `starts ${e.time ? 'at ' + Utils.fmtTime(e.time) + ' ' : ''}— in ${Utils.fmtDuration(Math.max(0, Math.round((when.getTime() - now) / 60000)))}`
          : `${e.time ? 'was at ' + Utils.fmtTime(e.time) + ' ' : ''}— happening now`;
        const msg = `${Utils.fmtDateSmart(e.date)} · ${until}${e.location ? ' · ' + e.location : ''}`;
        deliver(key, icon + ' ' + e.title, msg, () => {
          if (global.App) global.App.go('activities');
        });
      }
    });
  }

  function digestParts(state, today) {
    const dueToday = state.tasks.filter(t => t.status !== 'completed' && t.dueDate === today);
    const overdue = state.tasks.filter(t => t.status !== 'completed' && t.dueDate && t.dueDate < today);
    const eventsToday = state.events.filter(e => e.date === today);
    const sessionsToday = (state.tasks || []).flatMap(t => (t.sessions || []).filter(s => s.date === today && !s.done));
    const cardsDue = ((state.settings.studyCards) || []).filter(c => c.dueDate <= today).length;
    return { dueToday, overdue, eventsToday, sessionsToday, cardsDue };
  }

  function digestText(parts) {
    const bits = [];
    if (parts.overdue.length) bits.push(`${parts.overdue.length} overdue`);
    if (parts.dueToday.length) bits.push(`${parts.dueToday.length} due today`);
    if (parts.eventsToday.length) bits.push(`${parts.eventsToday.length} event${parts.eventsToday.length === 1 ? '' : 's'}`);
    if (parts.sessionsToday.length) bits.push(`${parts.sessionsToday.length} study session${parts.sessionsToday.length === 1 ? '' : 's'}`);
    if (parts.cardsDue) bits.push(`${parts.cardsDue} card${parts.cardsDue === 1 ? '' : 's'} to review`);
    return bits.length ? bits.join(' · ') : 'Nothing due today — a great day to get ahead!';
  }

  function checkDigest(state, now) {
    if (state.settings.dailyDigest === false) return;
    const today = Utils.todayStr();
    if (state.settings.digestDate === today) return;
    state.settings.digestDate = today;
    const parts = digestParts(state, today);
    const msg = digestText(parts);
    deliver('digest|' + today, '🌅 Your day at Momentum', msg, () => {
      if (global.App) global.App.go('daily');
    });
  }

  function check(state) {
    const now = Date.now();
    checkTasks(state, now);
    checkEvents(state, now);
    checkDigest(state, now);
    Store.persist();
  }

  function start() {
    if (timer) return;
    check(Store.get());
    timer = setInterval(() => check(Store.get()), 30000);
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  const Reminders = { start, stop, check, notificationState, requestPermission, digestParts, digestText };
  global.Reminders = Reminders;
  if (typeof module !== 'undefined' && module.exports) module.exports = Reminders;
})(typeof window !== 'undefined' ? window : globalThis);
