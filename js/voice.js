/* Momentum — v2.16.4: the voice coach. Talk to Velocity hands-free: it listens
   with the browser's speech recognition, thinks with the same AI as the chat,
   speaks its reply back, and shows the same check-before-saving draft cards so
   it can really add tasks, events and classes - not just chat. Lives behind a
   🎤 button in Study Studio. */
(function (global) {
  'use strict';

  const H = value => Utils.escapeHtml(String(value == null ? '' : value));
  let active = false;
  let handsFree = false;
  let listening = false;
  let micBroken = false;
  let muted = false;
  let rec = null;
  let lastSeenText = null;
  let autoTimer = null;

  function recognitionSupported() {
    const w = global.window || global;
    return !!(w.SpeechRecognition || w.webkitSpeechRecognition);
  }

  function synthesisSupported() {
    const w = global.window || global;
    return typeof w.speechSynthesis !== 'undefined' && typeof w.SpeechSynthesisUtterance !== 'undefined';
  }

  function el(id) { return document.getElementById(id); }

  function setStatus(text) {
    const host = el('voiceStatus');
    if (host) host.textContent = text || 'Tap the mic and just talk.';
  }

  function stopSpeaking() {
    try { if (synthesisSupported()) (global.window || global).speechSynthesis.cancel(); } catch (_) { /* not speaking */ }
  }

  function maybeAutoListen(delay) {
    if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }
    if (!active || !handsFree || micBroken || listening) return;
    autoTimer = setTimeout(() => {
      autoTimer = null;
      if (active && handsFree && !listening) startRec();
    }, delay || 800);
  }

  function speak(text) {
    if (muted || !synthesisSupported()) { maybeAutoListen(500); return; }
    stopSpeaking();
    try {
      const w = global.window || global;
      const utterance = new w.SpeechSynthesisUtterance(String(text).slice(0, 600));
      utterance.rate = 1.02;
      utterance.pitch = 1;
      utterance.onend = () => maybeAutoListen(400);
      utterance.onerror = () => maybeAutoListen(400);
      w.speechSynthesis.speak(utterance);
    } catch (_) { maybeAutoListen(500); }
  }

  function startRec() {
    if (listening || micBroken || !recognitionSupported()) return false;
    const w = global.window || global;
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    try {
      rec = new SR();
      rec.lang = (w.navigator && w.navigator.language) || 'en-US';
      rec.interimResults = true;
      rec.continuous = false;
      rec.onresult = event => {
        let finalText = '';
        let interim = '';
        for (let i = 0; i < event.results.length; i++) {
          const res = event.results[i];
          if (res.isFinal) finalText += res[0].transcript;
          else interim += res[0].transcript;
        }
        if (interim.trim()) setStatus('🎤 ' + interim.trim());
        const done = finalText.trim();
        if (done) {
          listening = false;
          send(done);
        }
      };
      rec.onerror = () => {
        micBroken = true;
        listening = false;
        setStatus('The mic did not work. Check permission, or type below instead.');
        refresh();
      };
      rec.onend = () => {
        if (listening) { listening = false; refresh(); }
      };
      rec.start();
      listening = true;
      setStatus('🎤 Listening… (tap the mic to stop hands-free)');
      refresh();
      return true;
    } catch (_) {
      listening = false;
      return false;
    }
  }

  function stopListening() {
    listening = false;
    try { if (rec) rec.stop(); } catch (_) { /* already stopped */ }
  }

  function send(text) {
    const clean = String(text || '').trim();
    if (!clean || !active) return;
    setStatus('💭 Thinking…');
    refresh();
    if (typeof Assistant !== 'undefined' && Assistant.command) Assistant.command(clean);
  }

  function micLabel() {
    if (micBroken) return '🎤 Mic unavailable';
    return handsFree ? '⏹ Stop hands-free' : '🎤 Start talking';
  }

  function refresh() {
    const mic = el('voiceMic');
    if (mic) {
      mic.textContent = micLabel();
      mic.disabled = micBroken;
    }
    const mute = el('voiceMute');
    if (mute) mute.textContent = muted ? '🔇 Voice off' : '🔊 Voice on';
  }

  function toggleMic() {
    if (micBroken) return;
    if (handsFree) {
      handsFree = false;
      stopListening();
      stopSpeaking();
      if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }
      setStatus('Hands-free off. Tap the mic to talk again.');
      refresh();
      return;
    }
    handsFree = true;
    if (!startRec()) {
      handsFree = false;
      setStatus('This browser cannot listen yet. Chrome or Safari work best - or just type below.');
      refresh();
    }
  }

  function toggleMute() {
    muted = !muted;
    if (muted) stopSpeaking();
    refresh();
  }

  function poll() {
    if (!active || typeof Assistant === 'undefined' || !Assistant.lastReply) return;
    const last = Assistant.lastReply();
    if (!last) return;
    if (last.busy) { setStatus('💭 Thinking…'); return; }
    if (last.text && last.text !== lastSeenText) {
      lastSeenText = last.text;
      setStatus('Done. What else?');
      speak(last.text);
      refresh();
    } else if (listening) {
      setStatus('🎤 Listening… (tap the mic to stop hands-free)');
    }
  }

  function open() {
    if (active) return;
    active = true;
    handsFree = false;
    micBroken = false;
    muted = false;
    lastSeenText = null;
    const last = (typeof Assistant !== 'undefined' && Assistant.lastReply) ? Assistant.lastReply() : null;
    if (last && !last.busy) lastSeenText = last.text;

    const body = document.createElement('div');
    body.className = 'assistant-dialog';
    body.innerHTML = `
      <p class="assistant-intro">Talk to Velocity: say things like "What's due this week?", "Add a task: read chapter 4 for science due Friday" or "Break down my essay". It speaks back and shows a preview before anything is saved - tap the card to confirm.</p>
      <div class="voice-status" id="voiceStatus">Tap the mic and just talk.</div>
      <div id="voiceTranscript" class="assistant-transcript" role="log" aria-live="polite"></div>
      <div class="row" style="justify-content:center;gap:10px">
        <button class="btn btn-primary" id="voiceMic" type="button">🎤 Start talking</button>
        <button class="btn" id="voiceMute" type="button">🔊 Voice on</button>
      </div>
      <form id="voiceForm" class="assistant-composer">
        <textarea class="textarea" id="voiceInput" rows="1" maxlength="500" aria-label="Type to Velocity" placeholder="Or type here instead…"></textarea>
        <button class="btn btn-primary" type="submit">Send</button>
      </form>
      <div class="muted small assistant-private-note">Speech recognition runs in your browser; your words are sent to the AI service only as text, same as typing.</div>`;
    UI.openModal({
      title: '🎤 Talk to Velocity', body, large: true,
      buttons: [{ label: 'Close', class: 'btn-ghost', onClick: () => close() }]
    });

    el('voiceMic').addEventListener('click', toggleMic);
    el('voiceMute').addEventListener('click', toggleMute);
    el('voiceForm').addEventListener('submit', event => {
      event.preventDefault();
      const input = el('voiceInput');
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      send(text);
    });
    if (!recognitionSupported()) {
      micBroken = true;
      setStatus('This browser cannot listen yet. Chrome or Safari work best - or just type below.');
    }
    refresh();
    if (typeof Assistant !== 'undefined') {
      if (!Assistant.lastReply()) Assistant.command('help');
    }
    pollTimerStart();
  }

  let pollInterval = null;
  function pollTimerStart() {
    if (pollInterval) clearInterval(pollInterval);
    pollInterval = setInterval(poll, 350);
  }

  function close() {
    active = false;
    handsFree = false;
    listening = false;
    stopListening();
    stopSpeaking();
    if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }
    if (pollInterval) { clearInterval(pollInterval); pollInterval = null; }
  }

  global.Voice = {
    open,
    close,
    recognitionSupported,
    synthesisSupported,
    send,
    state: () => ({ active, handsFree, listening, muted, micBroken })
  };
})(typeof window !== 'undefined' ? window : globalThis);
