/* Momentum — study timer: track actual time spent per assignment (refresh-safe) */
(function (global) {
  'use strict';

  /* Timer state is stored per account so switching accounts never shows
     another person's running timer. */
  function timerKey() {
    let pid = '';
    try { pid = (global.Storage && Storage.profileId && Storage.profileId()) || ''; } catch (e) { pid = ''; }
    return 'momentum.timer.v1' + (pid ? '.' + pid : '');
  }
  let current = null;
  let tickListeners = new Set();
  let tickInterval = null;

  function load() {
    try {
      const raw = global.localStorage.getItem(timerKey());
      if (!raw) return null;
      const t = JSON.parse(raw);
      if (!t || (!t.taskId && !t.title)) return null;
      return t;
    } catch (e) { return null; }
  }

  function persist() {
    try {
      if (current) global.localStorage.setItem(timerKey(), JSON.stringify(current));
      else global.localStorage.removeItem(timerKey());
    } catch (e) { /* best effort */ }
  }

  function elapsedSec() {
    if (!current) return 0;
    let ms = current.accumulatedMs || 0;
    if (current.running && current.startedAt) ms += Date.now() - current.startedAt;
    return Math.floor(ms / 1000);
  }

  function emitTick() {
    tickListeners.forEach(fn => {
      try { fn(status()); } catch (e) { /* listener error */ }
    });
  }

  function startTicker() {
    if (tickInterval) clearInterval(tickInterval);
    tickInterval = setInterval(emitTick, 1000);
  }

  function stopTicker() {
    if (tickInterval) { clearInterval(tickInterval); tickInterval = null; }
  }

  function start(taskId, title) {
    /* Quiet focus (no assignment) is allowed: pass a falsy taskId. */
    const t = taskId ? Store.getTask(taskId) : null;
    if (taskId && !t) return null;
    current = { taskId: t ? taskId : null, startedAt: Date.now(), accumulatedMs: 0, running: true, title: (t && t.title) || title || 'Focus block' };
    persist();
    startTicker();
    emitTick();
    return status();
  }

  /* Record every real stretch of work into the day log so the planned-vs-actual
     timeline shows what truly happened, not the estimate. Best-effort: the
     timer itself must never fail because of logging. */
  function recordSegment() {
    if (!current || !current.running || !current.startedAt || !current.taskId) return;
    try {
      if (global.Store && Store.logFocusInterval) {
        Store.logFocusInterval(current.taskId, new Date(current.startedAt).toISOString(), new Date(Date.now()).toISOString());
      }
    } catch (e) { /* ignore */ }
  }

  function pause() {
    if (!current || !current.running) return status();
    recordSegment();
    current.accumulatedMs = (current.accumulatedMs || 0) + (Date.now() - current.startedAt);
    current.running = false;
    current.startedAt = null;
    persist();
    emitTick();
    return status();
  }

  function resume() {
    if (!current || current.running) return status();
    current.running = true;
    current.startedAt = Date.now();
    persist();
    startTicker();
    emitTick();
    return status();
  }

  function toggle() {
    if (!current) return null;
    return current.running ? pause() : resume();
  }

  function cancel() {
    current = null;
    persist();
    stopTicker();
    emitTick();
  }

  /* Commit tracked minutes to the task's actual time spent. */
  function finish() {
    if (!current) return null;
    recordSegment();
    const mins = Math.max(1, Math.round(elapsedSec() / 60));
    const taskId = current.taskId;
    const title = current.title;
    const exists = !!(taskId && Store.getTask(taskId));
    cancel();
    if (exists) Store.addSpentTime(taskId, mins);
    return { taskId, title, minutes: mins, committed: exists };
  }

  function status() {
    if (!current) return { active: false };
    return {
      active: true,
      taskId: current.taskId,
      title: current.title,
      running: !!current.running,
      elapsedSec: elapsedSec()
    };
  }

  function onTick(fn) {
    tickListeners.add(fn);
    return () => tickListeners.delete(fn);
  }

  /* Restore a timer that survived a page refresh. */
  function init() {
    current = load();
    if (current && current.running) startTicker();
    return status();
  }

  const Timer = { init, start, pause, resume, toggle, cancel, finish, status, onTick, elapsedSec };

  global.Timer = Timer;
  if (typeof module !== 'undefined' && module.exports) module.exports = Timer;
})(typeof window !== 'undefined' ? window : globalThis);
