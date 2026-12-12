/* Momentum — v2.16.6: the voice coach, listening pass. Picks the most
   human-sounding installed voice (natural/neural voices first), never records
   over its own speech, keeps spoken replies under 12 seconds (185-char
   sentence-boundary trim + a hard 12s cancel timer), and strips emojis,
   symbols and markdown so it never reads "full stop" or 📌 aloud. The mic now
   survives its own aborts and hiccups: only real permission/hardware errors
   disable it, the button retries, half-second noise and echo bleed is
   discarded instead of sent, and the mic waits a full second after the AI
   stops talking so it never cuts you off. Lives behind a 🎤 button in Study
   Studio. */
(function (global) {
  'use strict';

  const SPEAK_CHAR_LIMIT = 185;
  const SPEAK_HARD_STOP_MS = 12000;

  let active = false;
  let handsFree = false;
  let listening = false;
  let micBroken = false;
  let muted = false;
  let rec = null;
  let lastSeenText = null;
  let autoTimer = null;
  let hardStop = null;
  let chosenVoice = null;
  let recStartedAt = 0;

  function win() { return global.window || global; }

  function recognitionSupported() {
    const w = win();
    return !!(w.SpeechRecognition || w.webkitSpeechRecognition);
  }

  function synthesisSupported() {
    const w = win();
    return typeof w.speechSynthesis !== 'undefined' && typeof w.SpeechSynthesisUtterance !== 'undefined';
  }

  function el(id) { return document.getElementById(id); }

  function setStatus(text) {
    const host = el('voiceStatus');
    if (host) host.textContent = text || 'Tap the mic and just talk.';
  }

  function stopSpeaking() {
    try { if (synthesisSupported()) win().speechSynthesis.cancel(); } catch (_) { /* not speaking */ }
    if (hardStop) { clearTimeout(hardStop); hardStop = null; }
  }

  function speakingNow() {
    if (!synthesisSupported()) return false;
    try { return !!(win().speechSynthesis.speaking || win().speechSynthesis.pending); } catch (_) { return false; }
  }

  function scoreVoice(voice) {
    const name = String(voice.name || '');
    let score = 0;
    if (/natural|neural|enhanced|premium/i.test(name)) score += 6;
    if (/google us english|google uk english/i.test(name)) score += 5;
    if (/samantha|aria|jenny|guy|ava|allison|susan|serena|karen|moira|tessa|daniel|fiona|zira|libby|sonia|amelie|joanna|salli|kendra/i.test(name)) score += 4;
    if (/siri|apple/i.test(name)) score += 3;
    if (/google/i.test(name)) score += 2;
    if (voice.localService) score += 1;
    return score;
  }

  function pickVoice(force) {
    if (!synthesisSupported()) return null;
    try {
      const voices = win().speechSynthesis.getVoices() || [];
      if (!voices.length) return null;
      if (!force && chosenVoice && voices.some(v => v.voiceURI === chosenVoice.voiceURI)) return chosenVoice;
      const english = voices.filter(v => /^en/i.test(String(v.lang || '')));
      const pool = english.length ? english : voices;
      let best = null;
      let bestScore = -1;
      for (const voice of pool) {
        const s = scoreVoice(voice);
        if (s > bestScore) { best = voice; bestScore = s; }
      }
      chosenVoice = best;
      return best;
    } catch (_) { return null; }
  }

  function cleanSpeech(text) {
    let out = String(text == null ? '' : text);
    out = out.replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{2190}-\u{21FF}\u{FE0F}\u{200D}\u{20E3}\u{2705}\u{274C}\u{2757}]/gu, ' ');
    out = out.replace(/[*_#`>|~]/g, ' ');
    out = out.replace(/\.\.\./g, ', ');
    out = out.replace(/[·—–]/g, ', ');
    out = out.replace(/\s+/g, ' ');
    return out.trim();
  }

  function trimForSpeech(text, limit) {
    const clean = String(text == null ? '' : text).trim();
    if (clean.length <= limit) return clean;
    const sentences = clean.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) || [clean];
    let out = '';
    for (const sentence of sentences) {
      if (out && (out + sentence).length > limit) break;
      if (!out && sentence.length > limit) break;
      out += sentence;
    }
    if (!out) {
      const words = clean.split(' ');
      for (const word of words) {
        if (out && (out + ' ' + word).length > limit) break;
        out = out ? out + ' ' + word : word;
      }
    }
    return out.trim();
  }

  function speechText(text) {
    return trimForSpeech(cleanSpeech(text), SPEAK_CHAR_LIMIT);
  }

  function stopListeningHard() {
    listening = false;
    try { if (rec) rec.abort(); } catch (_) { /* already stopped */ }
  }

  function maybeAutoListen(delay) {
    if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }
    if (!active || !handsFree || micBroken || listening) return;
    autoTimer = setTimeout(() => {
      autoTimer = null;
      if (!active || !handsFree || micBroken || listening) return;
      if (speakingNow()) { maybeAutoListen(600); return; }
      startRec();
    }, delay || 800);
  }

  function speak(text) {
    stopListeningHard();
    if (hardStop) { clearTimeout(hardStop); hardStop = null; }
    const spoken = speechText(text);
    if (muted || !synthesisSupported() || !spoken) { maybeAutoListen(500); return; }
    stopSpeaking();
    try {
      const w = win();
      const voice = pickVoice();
      const utterance = new w.SpeechSynthesisUtterance(spoken);
      utterance.rate = 1.05;
      utterance.pitch = 1;
      if (voice) utterance.voice = voice;
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        if (hardStop) { clearTimeout(hardStop); hardStop = null; }
        maybeAutoListen(1000);
      };
      utterance.onend = finish;
      utterance.onerror = finish;
      hardStop = setTimeout(() => {
        try { w.speechSynthesis.cancel(); } catch (_) { /* done */ }
        finish();
      }, SPEAK_HARD_STOP_MS);
      w.speechSynthesis.speak(utterance);
    } catch (_) { maybeAutoListen(500); }
  }

  function startRec() {
    if (listening || micBroken || !recognitionSupported()) return false;
    if (speakingNow()) { maybeAutoListen(600); return false; }
    const w = win();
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
          const elapsed = Date.now() - recStartedAt;
          const words = done.split(/\s+/).filter(Boolean).length;
          if (speakingNow() || done.length < 2 || (elapsed < 700 && words < 2)) {
            listening = false;
            maybeAutoListen(300);
          } else {
            stopListeningHard();
            send(done);
          }
        }
      };
      rec.onerror = event => {
        const code = event && event.error ? String(event.error) : '';
        listening = false;
        if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture') {
          micBroken = true;
          setStatus('The mic did not work. Check permission, or type below instead.');
        } else {
          setStatus(code === 'no-speech' ? 'I didn\u2019t catch that - try again.' : 'The mic hiccupped. Trying again\u2026');
          maybeAutoListen(700);
        }
        refresh();
      };
      rec.onend = () => {
        if (listening) { listening = false; refresh(); }
      };
      rec.start();
      recStartedAt = Date.now();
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
    stopListeningHard();
    stopSpeaking();
    setStatus('💭 Thinking…');
    refresh();
    if (typeof Assistant !== 'undefined' && Assistant.command) Assistant.command(clean, { voice: true });
  }

  function micLabel() {
    if (micBroken) return ['mic', 'Try mic again'];
    return handsFree ? ['square', 'Stop hands-free'] : ['mic', 'Start talking'];
  }

  function refresh() {
    const mic = el('voiceMic');
    if (mic) {
      const micLbl = micLabel();
      mic.innerHTML = '<span data-icon="' + micLbl[0] + '" data-size="14"></span> ' + micLbl[1];
      if (global.Icon) global.Icon.hydrate(mic);
    }
    const mute = el('voiceMute');
    if (mute) {
      mute.innerHTML = '<span data-icon="' + (muted ? 'volume-x' : 'volume-2') + '" data-size="14"></span> Voice ' + (muted ? 'off' : 'on');
      if (global.Icon) global.Icon.hydrate(mute);
    }
  }

  function toggleMic() {
    if (micBroken) {
      micBroken = false;
      if (!startRec()) {
        micBroken = true;
        setStatus('The mic still did not work. Check the permission, or type below instead.');
        refresh();
      }
      return;
    }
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
    chosenVoice = null;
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
        <button class="btn btn-primary" id="voiceMic" type="button"><span data-icon="mic" data-size="15"></span> Start talking</button>
        <button class="btn" id="voiceMute" type="button"><span data-icon="volume-2" data-size="14"></span> Voice on</button>
      </div>
      <form id="voiceForm" class="assistant-composer">
        <textarea class="textarea" id="voiceInput" rows="1" maxlength="500" aria-label="Type to Velocity" placeholder="Or type here instead…"></textarea>
        <button class="btn btn-primary" type="submit">Send</button>
      </form>
      <div class="muted small assistant-private-note">Speech recognition runs in your browser, but your voice transcripts are sent as text to Velocity\u2019s external AI provider for a reply — the same as typing in the chat. Nothing is recorded to a server; see Settings → AI privacy.</div>`;
    UI.openModal({
      title: 'Talk to Velocity', body, large: true,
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
    if (synthesisSupported()) {
      try {
        win().speechSynthesis.onvoiceschanged = () => pickVoice(true);
        pickVoice(true);
      } catch (_) { /* voice picking optional */ }
    }
    refresh();
    if (typeof Assistant !== 'undefined') {
      if (!Assistant.lastReply()) Assistant.command('help', { voice: true });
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
    if (hardStop) { clearTimeout(hardStop); hardStop = null; }
    if (pollInterval) { clearInterval(pollInterval); pollInterval = null; }
  }

  global.Voice = {
    open,
    close,
    recognitionSupported,
    synthesisSupported,
    send,
    speechText,
    state: () => ({ active, handsFree, listening, muted, micBroken })
  };
})(typeof window !== 'undefined' ? window : globalThis);
