/* Momentum — shared utilities (browser global + testable) */
(function (global) {
  'use strict';

  const DAY_MS = 86400000;
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const MONTHS_SHORT = MONTHS.map(m => m.slice(0, 3));
  const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const DOW_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  function uid(prefix) {
    return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  function todayStr() {
    return toDateStr(new Date());
  }

  function toDateStr(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function parseDate(str) {
    if (!str) return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str));
    if (!m) return null;
    const y = Number(m[1]), mo = Number(m[2]), day = Number(m[3]);
    if (mo < 1 || mo > 12 || day < 1 || day > 31) return null;
    const d = new Date(y, mo - 1, day);
    if (isNaN(d.getTime()) || d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== day) return null;
    return d;
  }

  function addDays(str, n) {
    const d = parseDate(str);
    if (!d) return null;
    d.setDate(d.getDate() + n);
    return toDateStr(d);
  }

  function addMonths(str, n) {
    const d = parseDate(str);
    if (!d) return null;
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + n);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, last));
    return toDateStr(d);
  }

  function diffDays(a, b) {
    const da = parseDate(a), db = parseDate(b);
    if (!da || !db) return null;
    return Math.round((da - db) / DAY_MS);
  }

  function daysUntil(str, from) {
    return diffDays(str, from || todayStr());
  }

  function sameDay(a, b) {
    return a && b && a === b;
  }

  function startOfWeek(str, weekStartsOn) {
    const d = parseDate(str);
    if (!d) return null;
    const shift = (d.getDay() - weekStartsOn + 7) % 7;
    d.setDate(d.getDate() - shift);
    return toDateStr(d);
  }

  function fmtDate(str, opts) {
    const d = parseDate(str);
    if (!d) return '—';
    opts = opts || {};
    if (opts.short) return `${DOW_SHORT[d.getDay()]}, ${MONTHS_SHORT[d.getMonth()]} ${d.getDate()}`;
    if (opts.long) return `${DOW[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
    return `${MONTHS_SHORT[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
  }

  function fmtDateSmart(str) {
    if (!str) return '';
    const n = daysUntil(str);
    if (n === 0) return 'Today';
    if (n === 1) return 'Tomorrow';
    if (n === -1) return 'Yesterday';
    if (n > 1 && n <= 6) return DOW_SHORT[parseDate(str).getDay()] + ', ' + MONTHS_SHORT[parseDate(str).getMonth()] + ' ' + parseDate(str).getDate();
    return fmtDate(str);
  }

  function fmtTime(t) {
    if (!t) return '';
    const m = /^([01]?\d|2[0-9]):([0-5]\d)$/.exec(t);
    if (!m) return t;
    let h = Number(m[1]);
    const min = m[2];
    const ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${h}:${min} ${ap}`;
  }

  function minutesOf(t) {
    if (!t) return null;
    const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(t);
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  }

  function hhmm(mins) {
    mins = ((Math.round(mins) % 1440) + 1440) % 1440;
    return String(Math.floor(mins / 60)).padStart(2, '0') + ':' + String(mins % 60).padStart(2, '0');
  }

  function fmtDuration(mins) {
    if (mins == null || isNaN(mins)) return '—';
    mins = Math.round(mins);
    if (mins < 60) return mins + 'm';
    const h = Math.floor(mins / 60), m = mins % 60;
    return m ? `${h}h ${m}m` : `${h}h`;
  }

  function relDayLabel(str) {
    const n = daysUntil(str);
    if (n === 0) return 'Today';
    if (n === 1) return 'Tomorrow';
    if (n === -1) return 'Yesterday';
    if (n < 0) return `${Math.abs(n)} day${Math.abs(n) === 1 ? '' : 's'} overdue`;
    if (n <= 6) return DOW[parseDate(str).getDay()];
    return `in ${n} days`;
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function debounce(fn, ms) {
    let t;
    return function () {
      clearTimeout(t);
      const args = arguments, self = this;
      t = setTimeout(() => fn.apply(self, args), ms);
    };
  }

  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

  function greeting(hour) {
    if (hour < 5) return 'Burning the midnight oil';
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  }

  function monthLabel(year, monthIdx) {
    return `${MONTHS[monthIdx]} ${year}`;
  }

  function isWindows() { return navigator.platform && /win/i.test(navigator.platform); }

  /* ---------- v2.11.0: natural-language quick add ----------
     Turns "math test friday !!" into { title, dueDate, priority, time }.
     Words it understands: today, tonight, tomorrow, next week, "in N days",
     weekday names (fri / friday), "at 5pm", urgent / !! / p1 (high),
     p3 / low (low). Everything else stays in the title. */
  function parseQuickTask(raw, todayStr) {
    const base = (typeof todayStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(todayStr))
      ? todayStr
      : toDateStr(new Date());
    let text = String(raw || '').trim();
    const out = { title: '', dueDate: null, time: null, priority: 'medium' };

    /* priority */
    if (/(^|\s)(!!|urgent|p1)(\s|$)/i.test(text)) out.priority = 'high';
    else if (/(^|\s)(p3|low priority)(\s|$)/i.test(text)) out.priority = 'low';
    if (/(^|\s)(!!|urgent|p1)(\s|$)/i.test(text)) text = text.replace(/(^|\s)(!!|urgent|p1)(?=\s|$)/ig, '');
    else if (/(^|\s)(p3|low priority)(\s|$)/i.test(text)) text = text.replace(/(^|\s)(p3|low priority)(?=\s|$)/ig, '');
    else if (/\s!$/.test(text) && !/\s!!$/.test(text)) { out.priority = 'high'; text = text.replace(/\s!$/, ''); }

    /* time: "at 5pm", "at 17:00", "5:30 pm" */
    const tm = text.match(/\bat\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i)
            || text.match(/\b(\d{1,2})(?::(\d{2}))\s*(am|pm)\b/i);
    if (tm) {
      let hh = parseInt(tm[1], 10);
      const mm = tm[2] ? parseInt(tm[2], 10) : 0;
      const ap = tm[3] ? tm[3].toLowerCase() : null;
      if (ap === 'pm' && hh < 12) hh += 12;
      if (ap === 'am' && hh === 12) hh = 0;
      /* bare hour with no am/pm: 1-7 means the evening (7 = 7pm for homework),
         8-11 means the morning (9 = 9am class), 12 means noon */
      if (!ap && hh >= 1 && hh <= 7) hh += 12;
      if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
        out.time = (hh < 10 ? '0' + hh : '' + hh) + ':' + (mm < 10 ? '0' + mm : '' + mm);
        text = text.replace(tm[0], '');
      }
    }

    /* dates */
    const D = DOW.map(d => d.toLowerCase());
    const S = DOW_SHORT.map(d => d.toLowerCase().replace('.', ''));
    let dateFound = null;
    const tl = text.toLowerCase();
    if (/\b(today|tonight)\b/.test(tl)) { dateFound = base; text = text.replace(/\b(today|tonight)\b/i, ''); }
    else if (/\btomorrow\b/.test(tl)) { dateFound = addDays(base, 1); text = text.replace(/\btomorrow\b/i, ''); }
    else if (/\bnext week\b/.test(tl)) { dateFound = addDays(base, 7); text = text.replace(/\bnext week\b/i, ''); }
    else {
      const inDays = tl.match(/\bin\s+(\d{1,2})\s+days?\b/);
      if (inDays) { dateFound = addDays(base, parseInt(inDays[1], 10)); text = text.replace(/\bin\s+\d{1,2}\s+days?\b/i, ''); }
    }
    if (!dateFound) {
      for (let i = 0; i < 7; i++) {
        const re = new RegExp('\\b' + D[i] + '|' + S[i] + '\\b', 'i');
        const m = text.match(new RegExp('(^|\\s)(' + D[i] + '|' + S[i] + ')(?=\\s|$)', 'i'));
        if (m) {
          const cur = parseDate(base).getDay();
          let delta = (i - cur + 7) % 7;
          if (delta === 0 && !/\b(today|tonight)\b/i.test(tl)) delta = 7; /* "friday" said on a friday means next friday */
          dateFound = addDays(base, delta);
          text = text.replace(m[0].trim() === text.trim() ? m[0] : new RegExp('(^|\\s)(' + D[i] + '|' + S[i] + ')(?=\\s|$)', 'i'), ' ');
          break;
        }
      }
    }
    if (dateFound) out.dueDate = dateFound;

    out.title = text.replace(/\s{2,}/g, ' ').replace(/\s+([,.!?])/g, '$1').trim();
    if (!out.title) out.title = String(raw || '').trim();
    return out;
  }

  /* ---------- v2.11.0: transfer code (move your planner to another device) ---------- */
  function encodeTransferCode(state) {
    const json = JSON.stringify(state);
    return 'MOMENTUM1.' + btoa(unescape(encodeURIComponent(json)));
  }
  function decodeTransferCode(code) {
    const c = String(code || '').trim();
    if (!c.startsWith('MOMENTUM1.')) return null;
    try {
      const json = decodeURIComponent(escape(atob(c.slice('MOMENTUM1.'.length))));
      const data = JSON.parse(json);
      if (!data || typeof data !== 'object' || !Array.isArray(data.tasks)) return null;
      return data;
    } catch (e) { return null; }
  }

  /* ---------- v2.11.0: daily quote (changes every day, deterministic) ---------- */
  const DASH_QUOTES = [
    ['Small steps, every day.', '📅'],
    ['You do not have to do it all — just the next thing.', '➡️'],
    ['Future-you is watching. Make them proud.', '👏'],
    ['Hard things get easy when they get routine.', '🔁'],
    ['Five focused minutes beats an hour of "later".', '⏱️'],
    ['Write it down. Then it is not floating in your head.', '✍️'],
    ['Done is better than perfect — started beats done.', '🚀'],
    ['Your calendar is your camera for the future.', '📸'],
    ['A little every day becomes a lot by June.', '🌱'],
    ['Confusion is the feeling before understanding.', '💡'],
    ['Rest is part of the work, not a reward for it.', '🛏'],
    ['You cannot edit a blank page.', '✏️'],
    ['The best time to start was yesterday. Second best: now.', '⏰'],
    ['Organized is not a personality — it is a habit.', '🧹'],
    ['One task at a time. That is the whole trick.', '🎯'],
    ['Momentum is built, not found.', '🔥'],
    ['Ask the question. It is never as scary as the not-knowing.', '🙋'],
    ['Difficult takes a while — that is what makes it worth it.', '🧩'],
    ['Compare yourself to yesterday-you, not to anyone else.', '🪜'],
    ['Finish the small thing now and feel taller all day.', '💪'],
    ['Every expert was once a beginner who kept going.', '🌟'],
    ['Plan the work, then work the plan.', '📝'],
    ['You have survived 100% of your hardest days.', '🌗'],
    ['Curiosity first, grades follow.', '🔭'],
    ['A messy desk, a messy mind. Ten tidy minutes help.', '🧷'],
    ['Say no to good things so you can say yes to the right ones.', '👍'],
    ['Water, sleep, movement — the original study hacks.', '💧'],
    ['Progress hides inside boring repetitions.', '🔀'],
    ['Your effort today is your evidence tomorrow.', '🧾'],
    ['Keep the promise you made to yourself this morning.', '🧽'],
    ['Break it down until step one is easy.', '🪟'],
    ['Learning is suppose to feel a little wobbly.', '🤸']
  ];
  function quoteOfDay(dateStr) {
    const d = dateStr ? parseDate(dateStr) : new Date();
    const days = Math.floor(d.getTime() / 86400000);
    const q = DASH_QUOTES[((days % DASH_QUOTES.length) + DASH_QUOTES.length) % DASH_QUOTES.length];
    return { text: q[0], icon: q[1] };
  }

  const Utils = {
    DAY_MS, MONTHS, MONTHS_SHORT, DOW, DOW_SHORT,
    uid, todayStr, toDateStr, parseDate, addDays, addMonths, diffDays, daysUntil,
    sameDay, startOfWeek, fmtDate, fmtDateSmart, fmtTime, minutesOf, hhmm, fmtDuration,
    relDayLabel, escapeHtml, debounce, clamp, greeting, monthLabel, isWindows,
    parseQuickTask, encodeTransferCode, decodeTransferCode, quoteOfDay
  };

  global.Utils = Utils;
  global.H = Utils.escapeHtml;
  if (typeof module !== 'undefined' && module.exports) module.exports = Utils;
})(typeof window !== 'undefined' ? window : globalThis);
