/* Momentum — Focus Shield: block distracting websites while studying.
   Timed blocks + repeating schedules. A web page can't reach into other apps,
   so the shield (1) covers Momentum with a full-screen reminder, (2) nags you
   when you switch to another tab mid-session, and (3) gives you a copy-ready
   list for Screen Time / parental controls if you want device-level blocking. */
(function (global) {
  'use strict';

  let ticker = null;
  let overlayEl = null;
  let leftDuringSession = false;

  function blocker() {
    const b = Store.get().settings.blocker;
    return (b && typeof b === 'object') ? b : { sites: [], schedules: [], until: 0 };
  }

  function toMin(t) { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); }

  function scheduleActiveNow(s, day, mins) {
    if (!s || !Array.isArray(s.days) || !s.days.includes(day)) return false;
    const a = toMin(s.start), b = toMin(s.end);
    return a < b ? (mins >= a && mins < b) : (mins >= a || mins < b); /* supports overnight ranges */
  }

  function status() {
    const b = blocker();
    const now = new Date();
    const day = now.getDay(), mins = now.getHours() * 60 + now.getMinutes();
    const timedLeft = b.until > Date.now() ? Math.ceil((b.until - Date.now()) / 60000) : 0;
    const sched = (b.schedules || []).find(s => scheduleActiveNow(s, day, mins)) || null;
    return {
      active: timedLeft > 0 || !!sched,
      timedLeft,
      schedule: sched,
      siteCount: (b.sites || []).length,
      sites: (b.sites || []).slice()
    };
  }

  function blockFor(minutes) {
    const mins = Math.max(1, Math.min(720, Math.round(Number(minutes) || 0)));
    if (!mins) return null;
    const b = blocker();
    Store.updateSettings({ blocker: { sites: b.sites || [], schedules: b.schedules || [], until: Date.now() + mins * 60000 } });
    leftDuringSession = false;
    ensureTicker();
    ensureOverlay(); /* raise the shield instantly — don't wait for the next tick */
    return mins;
  }

  function stop() {
    const b = blocker();
    Store.updateSettings({ blocker: { sites: b.sites || [], schedules: b.schedules || [], until: 0 } });
    removeOverlay();
  }

  function addSite(rawSite) {
    const b = blocker();
    const site = Storage.cleanSite(rawSite);
    if (!site) return null;
    const sites = (b.sites || []).slice();
    if (sites.includes(site)) return site;
    if (sites.length >= 100) return null;
    sites.push(site);
    Store.updateSettings({ blocker: { sites, schedules: b.schedules || [], until: b.until || 0 } });
    return site;
  }

  function removeSite(site) {
    const b = blocker();
    const sites = (b.sites || []).filter(x => x !== site);
    Store.updateSettings({ blocker: { sites, schedules: b.schedules || [], until: b.until || 0 } });
  }

  function addSchedule(days, start, end) {
    const b = blocker();
    const clean = Storage.normalizeBlocker({ schedules: [{ days, start, end }] }, {});
    if (!clean.schedules.length) return null;
    const schedules = (b.schedules || []).concat(clean.schedules);
    Store.updateSettings({ blocker: { sites: b.sites || [], schedules, until: b.until || 0 } });
    return clean.schedules[0];
  }

  function removeSchedule(id) {
    const b = blocker();
    const schedules = (b.schedules || []).filter(s => s.id !== id);
    Store.updateSettings({ blocker: { sites: b.sites || [], schedules, until: b.until || 0 } });
  }

  /* Example packs — one tap fills the list with typical focus-stealers.
     Every site can be removed by clicking its chip in Study Studio. */
  const EXAMPLE_PACKS = {
    social: ['tiktok.com', 'instagram.com', 'snapchat.com', 'x.com', 'twitter.com', 'facebook.com', 'reddit.com'],
    video: ['youtube.com', 'netflix.com', 'twitch.tv', 'disneyplus.com'],
    games: ['roblox.com', 'discord.com', 'steampowered.com', 'epicgames.com', 'chess.com'],
    everything: [
      'tiktok.com', 'instagram.com', 'snapchat.com', 'x.com', 'twitter.com', 'facebook.com', 'reddit.com',
      'youtube.com', 'netflix.com', 'twitch.tv', 'disneyplus.com',
      'roblox.com', 'discord.com', 'steampowered.com', 'epicgames.com', 'chess.com'
    ]
  };

  function addSites(list) {
    const before = (blocker().sites || []).length;
    (list || []).forEach(s => addSite(s));
    return (blocker().sites || []).length - before;
  }

  function addPack(key) { return addSites(EXAMPLE_PACKS[key] || []); }

  /* Open the macOS Screen Time pane for the user (falls back to plain
     System Settings on versions that don't recognize the pane id). */
  function openSystemSettings() {
    try { window.location.href = 'x-apple.systempreferences:com.apple.Screen-Time-Preferences'; return true; }
    catch (e) { return false; }
  }

  function removeOverlay() {
    if (overlayEl) { overlayEl.remove(); overlayEl = null; }
  }

  /* Copy the blocked-sites list to the clipboard (with a legacy fallback),
     ready to paste into Screen Time / parental controls. */
  function sitesText() { return (blocker().sites || []).join('\n'); }

  async function copySites() {
    const text = sitesText();
    if (!text) return false;
    try {
      if (global.navigator && navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) { /* fall through to legacy path */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  function clock(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(total / 60), s = total % 60;
    return m + ':' + String(s).padStart(2, '0');
  }

  function buildOverlay(st) {
    const el = document.createElement('div');
    el.className = 'shield-overlay';
    el.innerHTML = `
      <div class="shield-box">
        <div class="shield-icon">🛡️</div>
        <h2>Focus Shield is on</h2>
        <p class="shield-sub">These sites are off-limits while you study:</p>
        <div class="shield-sites">${st.sites.slice(0, 12).map(s => `<span class="badge badge-overdue">🚫 ${Utils.escapeHtml(s)}</span>`).join(' ')}</div>
        <div class="shield-timer" id="shieldTimer"></div>
        <p class="shield-why">You picked this block yourself — future-you says thanks. 💪</p>
        <div class="row-wrap" style="justify-content:center">
          <button class="btn btn-ghost" id="shieldCopy">📋 Copy site list</button>
          <button class="btn btn-ghost" id="shieldOff">Turn off shield</button>
        </div>
        <div class="small muted" style="margin-top:10px">The shield covers Momentum so you can't ignore it. To block these sites in other apps too, copy the list into Screen Time on your Mac or phone.</div>
      </div>`;
    let armed = false;
    el.querySelector('#shieldCopy').addEventListener('click', async () => {
      const btn = el.querySelector('#shieldCopy');
      const ok = await copySites();
      btn.textContent = ok ? '✅ Copied!' : 'Select & copy manually';
      setTimeout(() => { if (btn.isConnected) btn.textContent = '📋 Copy site list'; }, 2500);
    });
    el.querySelector('#shieldOff').addEventListener('click', () => {
      const btn = el.querySelector('#shieldOff');
      if (!armed) {
        armed = true;
        btn.textContent = 'Really turn off? Click again';
        setTimeout(() => { armed = false; if (btn.isConnected) btn.textContent = 'Turn off shield'; }, 4000);
        return;
      }
      stop();
      UI.toast('info', 'Shield off', 'No judgement — come back when you\u2019re ready.');
    });
    return el;
  }

  function ensureOverlay() {
    const st = status();
    if (!st.active) { removeOverlay(); return; }
    if (!overlayEl || !overlayEl.isConnected) {
      overlayEl = buildOverlay(st);
      document.body.appendChild(overlayEl);
    }
    const t = document.getElementById('shieldTimer');
    if (t) {
      if (st.timedLeft > 0) t.textContent = '⏳ ' + clock((blocker().until || 0) - Date.now()) + ' left';
      else if (st.schedule) t.textContent = '🗓️ Scheduled until ' + st.schedule.end;
    }
  }

  function ensureTicker() {
    if (ticker) return;
    ticker = setInterval(() => {
      const st = status();
      if (st.active) ensureOverlay();
      else removeOverlay();
    }, 1000);
  }

  function start() {
    ensureTicker();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && status().active) leftDuringSession = true;
      if (document.visibilityState === 'visible' && leftDuringSession && status().active) {
        leftDuringSession = false;
        UI.toast('warning', 'Welcome back 👋', 'The shield stayed on while you were away. Sites are still blocked.');
      }
    });
    window.addEventListener('beforeunload', e => {
      if (status().active) { e.preventDefault(); e.returnValue = ''; }
    });
    if (status().active) ensureOverlay();
  }

  global.Blocker = {
    status, blockFor, stop, addSite, removeSite, addSchedule, removeSchedule,
    start, ensureTicker, copySites, sitesText, addSites, addPack, EXAMPLE_PACKS, openSystemSettings, _scheduleActiveNow: scheduleActiveNow
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.Blocker;
})(typeof window !== 'undefined' ? window : globalThis);
