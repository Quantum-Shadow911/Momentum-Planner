/* Momentum — original, locally generated study soundscapes. Audio starts on click. */
(function (global) {
  'use strict';

  const STYLES = [
    { id: 'reading-rain', label: 'Reading · soft rain', detail: 'Smooth, melody-free rain texture' },
    { id: 'math-pulse', label: 'Math · steady pulse', detail: 'A gentle, even low pulse' },
    { id: 'science-drift', label: 'Science · slow orbit', detail: 'Soft chords that change slowly' },
    { id: 'writing-air', label: 'Writing · quiet air', detail: 'A very soft, melody-free sound bed' },
    { id: 'creative-keys', label: 'Creative · drifting keys', detail: 'Sparse original notes with long pauses' },
    { id: 'quiet-room', label: 'Any subject · quiet room', detail: 'Barely-there low room tone' }
  ];
  const ALIASES = { 'soft-piano': 'creative-keys', 'rainy-piano': 'reading-rain', 'warm-lofi': 'math-pulse' };
  const CHORDS = [
    [196.00, 246.94, 293.66, 392.00],
    [174.61, 220.00, 261.63, 329.63],
    [220.00, 261.63, 329.63, 392.00],
    [196.00, 233.08, 293.66, 349.23],
    [164.81, 196.00, 246.94, 329.63]
  ];
  const PROFILE = {
    'reading-rain': { noise: 0.22, cutoff: 1150, notes: 'none' },
    'math-pulse': { noise: 0.035, cutoff: 520, notes: 'pulse' },
    'science-drift': { noise: 0.06, cutoff: 850, notes: 'pad' },
    'writing-air': { noise: 0.10, cutoff: 700, notes: 'none' },
    'creative-keys': { noise: 0.055, cutoff: 950, notes: 'keys' },
    'quiet-room': { noise: 0.025, cutoff: 360, notes: 'none' }
  };

  let audio = null, master = null, noise = null, noiseFilter = null, noiseLevel = null;
  let loop = null, playing = false, step = 0;
  let style = 'reading-rain', volume = 0.30;

  function normalizeStyle(value) {
    const normalized = ALIASES[value] || value;
    return STYLES.some(item => item.id === normalized) ? normalized : 'reading-rain';
  }

  function updateButtons() {
    const button = global.document && global.document.getElementById('musicBtn');
    if (button) {
      button.innerHTML = '<span aria-hidden="true">' + (playing ? '♫' : '♪') + '</span><span class="btn-label">' + (playing ? 'Music on' : 'Music') + '</span>';
      button.setAttribute('aria-label', playing ? 'Pause study sound' : 'Play study sound');
      button.setAttribute('aria-pressed', playing ? 'true' : 'false');
      button.title = playing ? 'Pause study sound' : 'Play study sound';
      button.classList.toggle('music-active', playing);
    }
    if (global.document) {
      global.document.querySelectorAll('[data-music-label]').forEach(el => { el.textContent = playing ? 'Pause sound' : 'Play study sound'; });
      global.document.querySelectorAll('[data-music-status]').forEach(el => { el.textContent = playing ? 'Sound is playing' : 'Sound is paused'; });
    }
  }

  function ensureAudio() {
    if (audio) return true;
    const AudioContext = global.AudioContext || global.webkitAudioContext;
    if (!AudioContext) return false;
    audio = new AudioContext();
    master = audio.createGain();
    master.gain.value = 0;
    master.connect(audio.destination);
    return true;
  }

  function makeTone(frequency, when, peak, duration, wave) {
    if (!audio || !master) return;
    const oscillator = audio.createOscillator();
    const filter = audio.createBiquadFilter();
    const envelope = audio.createGain();
    oscillator.type = wave || 'sine';
    oscillator.frequency.setValueAtTime(frequency, when);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(760, when);
    envelope.gain.setValueAtTime(0.0001, when);
    envelope.gain.linearRampToValueAtTime(peak, when + Math.min(1.8, duration * 0.32));
    envelope.gain.setTargetAtTime(0.0001, when + duration * 0.45, duration * 0.2);
    oscillator.connect(filter);
    filter.connect(envelope);
    envelope.connect(master);
    oscillator.start(when);
    oscillator.stop(when + duration + 1);
    oscillator.onended = () => { oscillator.disconnect(); filter.disconnect(); envelope.disconnect(); };
  }

  function tick() {
    if (!playing || !audio) return;
    const now = audio.currentTime + 0.04;
    const profile = PROFILE[style];
    if (profile.notes === 'pulse') {
      // A soft rounded throb, not a drumbeat or melody.
      const f = step % 4 === 0 ? 110 : 82.41;
      makeTone(f, now, 0.018, 0.75, 'sine');
    } else if (profile.notes === 'pad' && step % 4 === 0) {
      const chord = CHORDS[Math.floor(step / 4) % CHORDS.length];
      chord.slice(0, 3).forEach((frequency, i) => makeTone(frequency, now + i * 0.16, 0.012, 11, 'sine'));
    } else if (profile.notes === 'keys' && step % 3 === 0) {
      const chord = CHORDS[Math.floor(step / 3) % CHORDS.length];
      const note = chord[(step / 3) % 4];
      makeTone(note, now, 0.025, 4.2, 'triangle');
      if (step % 6 === 0) makeTone(note * 1.5, now + 0.24, 0.008, 5.2, 'sine');
    }
    step += 1;
  }

  function startTexture() {
    if (!audio || noise) return;
    const seconds = 12;
    const buffer = audio.createBuffer(1, Math.floor(audio.sampleRate * seconds), audio.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < data.length; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.10;
      b6 = white * 0.115926;
    }
    const profile = PROFILE[style];
    noise = audio.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    noiseFilter = audio.createBiquadFilter();
    noiseFilter.type = 'lowpass';
    noiseFilter.frequency.value = profile.cutoff;
    noiseLevel = audio.createGain();
    noiseLevel.gain.value = profile.noise;
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseLevel);
    noiseLevel.connect(master);
    noise.start();
  }

  function stopTexture() {
    if (!noise) return;
    const oldNoise = noise, oldFilter = noiseFilter, oldLevel = noiseLevel;
    noise = null; noiseFilter = null; noiseLevel = null;
    try {
      const now = audio.currentTime;
      oldLevel.gain.cancelScheduledValues(now);
      oldLevel.gain.setValueAtTime(Math.max(oldLevel.gain.value, 0.0001), now);
      oldLevel.gain.linearRampToValueAtTime(0.0001, now + 0.25);
      oldNoise.stop(now + 0.28);
      oldNoise.onended = () => { oldNoise.disconnect(); oldFilter.disconnect(); oldLevel.disconnect(); };
    } catch (error) { try { oldNoise.disconnect(); oldFilter.disconnect(); oldLevel.disconnect(); } catch (ignored) {} }
  }

  async function start() {
    if (playing) return true;
    try {
      if (!ensureAudio()) {
        if (global.UI) UI.toast('warning', 'Study sound is unavailable', 'This browser does not support built-in audio.');
        return false;
      }
      await audio.resume();
      playing = audio.state === 'running';
      if (!playing) { updateButtons(); return false; }
      step = 0;
      const now = audio.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), now);
      master.gain.linearRampToValueAtTime(volume * 0.55, now + 1.4);
      startTexture();
      tick();
      loop = global.setInterval(tick, 2600);
      updateButtons();
      return true;
    } catch (error) {
      playing = false;
      updateButtons();
      if (global.UI) UI.toast('warning', 'Study sound could not start', 'Check that this browser can play sound.');
      return false;
    }
  }

  function stop() {
    if (loop) global.clearInterval(loop);
    loop = null;
    if (audio && master) {
      const now = audio.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), now);
      master.gain.linearRampToValueAtTime(0.0001, now + 0.45);
      stopTexture();
    }
    playing = false;
    updateButtons();
    global.setTimeout(() => { if (!playing && audio && audio.state === 'running') audio.suspend().catch(() => {}); }, 550);
    return false;
  }

  async function toggle() { return playing ? stop() : start(); }

  function setStyle(next) {
    const chosen = normalizeStyle(next);
    if (chosen === style) return;
    style = chosen;
    if (playing) {
      stopTexture();
      global.setTimeout(() => { if (playing) { startTexture(); tick(); } }, 300);
    }
    updateButtons();
  }

  function setVolume(next) {
    const value = Number(next);
    if (!Number.isFinite(value)) return;
    volume = Math.max(0, Math.min(1, value));
    if (audio && master) master.gain.setTargetAtTime(playing ? volume * 0.55 : 0.0001, audio.currentTime, 0.18);
  }

  function syncSettings() {
    const settings = global.Store && Store.get() && Store.get().settings;
    if (settings) {
      setStyle(settings.musicStyle || style);
      if (Number.isFinite(Number(settings.musicVolume))) setVolume(settings.musicVolume);
    }
    updateButtons();
  }

  global.Music = {
    styles: STYLES.slice(), normalizeStyle, start, stop, toggle, setStyle, setVolume,
    syncSettings, isPlaying: () => playing, currentStyle: () => style
  };
})(typeof window !== 'undefined' ? window : globalThis);
