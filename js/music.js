/* Momentum — original study music and gentle action sounds, synthesized in the browser. */
(function (global) {
  'use strict';

  const STYLES = [
    { id: 'reading-piano', label: 'Reading · mellow piano', detail: 'A soft, steady piano-like melody' },
    { id: 'math-groove', label: 'Math · mellow groove', detail: 'A gentle pulse with a clear tune' },
    { id: 'science-melody', label: 'Science · floating melody', detail: 'Slow, spacious notes and warm chords' },
    { id: 'writing-piano', label: 'Writing · soft piano', detail: 'A calm tune with room to think' },
    { id: 'creative-mallet', label: 'Creative · bright mallets', detail: 'Rounded, playful notes over warm chords' },
    { id: 'quiet-room', label: 'Any subject · quiet keys', detail: 'A very soft melody with no beat' }
  ];
  const ALIASES = {
    'soft-piano': 'reading-piano', 'rainy-piano': 'reading-piano', 'warm-lofi': 'math-groove',
    'reading-rain': 'reading-piano', 'math-pulse': 'math-groove', 'science-drift': 'science-melody',
    'writing-air': 'writing-piano', 'creative-keys': 'creative-mallet'
  };
  const CHORDS = [
    [130.81, 196.00, 261.63, 329.63], // C
    [110.00, 164.81, 220.00, 261.63], // Am
    [174.61, 220.00, 261.63, 349.23], // F
    [98.00, 196.00, 246.94, 293.66]   // G
  ];
  const SCALE = [261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25];
  const PROFILES = {
    'reading-piano': { tempo: 74, color: 'piano', chord: 0.020, melody: 0.050, bass: 0.020 },
    'math-groove': { tempo: 82, color: 'plucky', chord: 0.017, melody: 0.050, bass: 0.028 },
    'science-melody': { tempo: 64, color: 'pad', chord: 0.021, melody: 0.045, bass: 0.015 },
    'writing-piano': { tempo: 68, color: 'piano', chord: 0.017, melody: 0.044, bass: 0.016 },
    'creative-mallet': { tempo: 78, color: 'mallet', chord: 0.018, melody: 0.052, bass: 0.020 },
    'quiet-room': { tempo: 60, color: 'piano', chord: 0.010, melody: 0.025, bass: 0.010 }
  };
  // Original four-bar phrases. Null entries are rests, so the tune can breathe.
  const TUNES = {
    'reading-piano': [4, null, 3, 2, null, 1, 2, null, 4, null, 3, 2, 1, null, 2, null],
    'math-groove': [0, 0, 2, null, 3, 2, 0, null, 4, null, 3, 2, 5, 3, 2, null],
    'science-melody': [4, null, null, 2, 3, null, 4, null, 5, null, 4, 2, null, 1, 2, null],
    'writing-piano': [2, null, 4, 3, null, 2, 1, null, 2, null, 4, 5, 4, null, 2, null],
    'creative-mallet': [4, null, 5, 7, 5, null, 4, null, 2, null, 3, 4, 5, null, 4, null],
    'quiet-room': [4, null, null, null, 2, null, null, null, 4, null, null, null, 2, null, 1, null]
  };

  let audio = null, musicBus = null, sfxBus = null;
  let loop = null, playing = false, step = 0;
  let style = 'reading-piano', volume = 0.35, sfxEnabled = true, scene = 'home';

  function normalizeStyle(value) {
    const normalized = ALIASES[value] || value;
    return STYLES.some(item => item.id === normalized) ? normalized : 'reading-piano';
  }

  function updateButtons() {
    const button = global.document && global.document.getElementById('musicBtn');
    if (button) {
      button.innerHTML = '<span aria-hidden="true">' + (global.Icon ? global.Icon.svg('music', 14) : '') + '</span><span class="btn-label">' + (playing ? 'Music on' : 'Music') + '</span>';
      button.setAttribute('aria-label', playing ? 'Pause study music' : 'Play study music');
      button.setAttribute('aria-pressed', playing ? 'true' : 'false');
      button.title = playing ? 'Pause study music' : 'Play study music';
      button.classList.toggle('music-active', playing);
    }
    if (global.document) {
      global.document.querySelectorAll('[data-music-label]').forEach(el => { el.textContent = playing ? 'Pause study music' : 'Play study music'; });
      global.document.querySelectorAll('[data-music-status]').forEach(el => { el.textContent = playing ? 'Study music is playing' : 'Study music is paused'; });
    }
  }

  function ensureAudio() {
    if (audio) return true;
    const AudioContext = global.AudioContext || global.webkitAudioContext;
    if (!AudioContext) return false;
    audio = new AudioContext();
    musicBus = audio.createGain();
    musicBus.gain.value = 0.0001;
    musicBus.connect(audio.destination);
    sfxBus = audio.createGain();
    sfxBus.gain.value = 0.72;
    sfxBus.connect(audio.destination);
    return true;
  }

  function tone(frequency, when, peak, duration, wave, bus, character) {
    if (!audio || !bus || !Number.isFinite(frequency)) return;
    const oscillator = audio.createOscillator();
    const filter = audio.createBiquadFilter();
    const envelope = audio.createGain();
    oscillator.type = wave || 'sine';
    oscillator.frequency.setValueAtTime(frequency, when);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(character === 'pad' ? 1500 : (character === 'mallet' ? 2500 : 1900), when);
    const attack = character === 'pad' ? Math.min(0.2, duration * 0.18) : 0.012;
    envelope.gain.setValueAtTime(0.0001, when);
    envelope.gain.linearRampToValueAtTime(Math.max(peak, 0.0002), when + attack);
    if (character === 'pad') {
      envelope.gain.setTargetAtTime(Math.max(peak * 0.72, 0.0002), when + attack, Math.max(0.12, duration * 0.2));
      envelope.gain.setTargetAtTime(0.0001, when + duration * 0.58, Math.max(0.2, duration * 0.2));
    } else {
      envelope.gain.exponentialRampToValueAtTime(Math.max(peak * (character === 'plucky' ? 0.08 : 0.2), 0.0002), when + Math.min(duration * 0.42, 0.32));
      envelope.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    }
    oscillator.connect(filter);
    filter.connect(envelope);
    envelope.connect(bus);
    oscillator.start(when);
    oscillator.stop(when + duration + 0.04);
    oscillator.onended = () => { oscillator.disconnect(); filter.disconnect(); envelope.disconnect(); };
  }

  function note(frequency, when, level, duration, color) {
    const shape = color === 'piano' || color === 'plucky' ? 'triangle' : 'sine';
    tone(frequency, when, level, duration, shape, musicBus, color);
    // Soft upper partial gives piano and mallet notes a fuller, struck sound.
    if (color === 'piano' || color === 'mallet') {
      tone(frequency * (color === 'piano' ? 2 : 3), when + 0.002, level * (color === 'piano' ? 0.13 : 0.09), duration * 0.42, 'sine', musicBus, 'plucky');
    }
  }

  function tick() {
    if (!playing || !audio) return;
    const now = audio.currentTime + 0.035;
    const profile = PROFILES[style];
    const beat = Math.floor(step / 2) % 16;
    const eighth = step % 2;
    const bar = Math.floor(beat / 4);
    const chord = CHORDS[bar % CHORDS.length];
    const sceneLevel = scene === 'study' ? 0.94 : (scene === 'home' ? 0.82 : 0.88);

    if (beat % 4 === 0 && eighth === 0) {
      chord.slice(1, 4).forEach((frequency, index) => note(frequency, now + index * 0.045, profile.chord * sceneLevel, style === 'science-melody' ? 2.3 : 1.45, profile.color === 'pad' ? 'pad' : 'piano'));
      note(chord[0], now, profile.bass, 1.15, 'plucky');
    }

    const degree = TUNES[style][beat];
    if (degree != null && eighth === 0) {
      const octave = style === 'science-melody' && beat % 8 === 4 ? 2 : 1;
      const hold = style === 'quiet-room' ? 1.55 : (profile.color === 'pad' ? 1.35 : 0.78);
      note(SCALE[degree] * octave, now, profile.melody * sceneLevel, hold, profile.color);
    }

    // A little synthesized pulse makes math feel steady without a noisy loop.
    if (style === 'math-groove' && eighth === 0 && (beat % 4 === 0 || beat % 4 === 2)) {
      const bass = chord[0] * (beat % 4 === 0 ? 1 : 1.5);
      tone(bass, now, 0.024, 0.28, 'sine', musicBus, 'plucky');
      if (beat % 4 === 2) tone(620, now + 0.015, 0.009, 0.045, 'sine', musicBus, 'plucky');
    }
    step = (step + 1) % 32;
  }

  function startLoop() {
    if (loop) global.clearInterval(loop);
    tick();
    loop = global.setInterval(tick, 30000 / PROFILES[style].tempo);
  }

  async function start() {
    if (playing) return true;
    try {
      if (!ensureAudio()) {
        if (global.UI) UI.toast('warning', 'Study music is unavailable', 'This browser does not support built-in audio.');
        return false;
      }
      await audio.resume();
      playing = audio.state === 'running';
      if (!playing) { updateButtons(); return false; }
      step = 0;
      musicBus.gain.cancelScheduledValues(audio.currentTime);
      musicBus.gain.setValueAtTime(Math.max(musicBus.gain.value, 0.0001), audio.currentTime);
      musicBus.gain.linearRampToValueAtTime(volume * 0.55, audio.currentTime + 0.75);
      startLoop();
      updateButtons();
      return true;
    } catch (error) {
      playing = false;
      updateButtons();
      if (global.UI) UI.toast('warning', 'Study music could not start', 'Check that this browser can play sound.');
      return false;
    }
  }

  function stop() {
    if (loop) global.clearInterval(loop);
    loop = null;
    if (audio && musicBus) {
      const now = audio.currentTime;
      musicBus.gain.cancelScheduledValues(now);
      musicBus.gain.setValueAtTime(Math.max(musicBus.gain.value, 0.0001), now);
      musicBus.gain.linearRampToValueAtTime(0.0001, now + 0.35);
    }
    playing = false;
    updateButtons();
    return false;
  }

  async function toggle() { return playing ? stop() : start(); }

  function setStyle(next) {
    const chosen = normalizeStyle(next);
    if (chosen === style) return;
    style = chosen;
    if (playing) { step = 0; startLoop(); }
    updateButtons();
  }

  function setScene(next) {
    if (['home', 'planner', 'study'].includes(next)) scene = next;
  }

  function setVolume(next) {
    const value = Number(next);
    if (!Number.isFinite(value)) return;
    volume = Math.max(0, Math.min(1, value));
    if (audio && musicBus) musicBus.gain.setTargetAtTime(playing ? volume * 0.55 : 0.0001, audio.currentTime, 0.16);
  }

  function setSfxEnabled(next) { sfxEnabled = Boolean(next); }

  function sfx(name) {
    if (!sfxEnabled || !ensureAudio()) return;
    const patterns = {
      tap: [[740, 0, 0.024, 0.055]],
      complete: [[523.25, 0, 0.035, 0.17], [659.25, 0.075, 0.032, 0.18], [783.99, 0.15, 0.029, 0.24]],
      'study-start': [[440, 0, 0.026, 0.15], [554.37, 0.095, 0.029, 0.2], [659.25, 0.19, 0.03, 0.25]],
      'study-stop': [[659.25, 0, 0.026, 0.14], [554.37, 0.09, 0.024, 0.19]],
      'card-good': [[659.25, 0, 0.026, 0.14], [783.99, 0.075, 0.026, 0.19]],
      'card-try': [[392, 0, 0.018, 0.12], [349.23, 0.075, 0.015, 0.14]]
    };
    const pattern = patterns[name];
    if (!pattern) return;
    const play = () => {
      const startAt = audio.currentTime + 0.012;
      pattern.forEach(([frequency, offset, level, duration]) => tone(frequency, startAt + offset, level, duration, 'sine', sfxBus, 'plucky'));
    };
    if (audio.state === 'running') play();
    else audio.resume().then(play).catch(() => {});
  }

  function syncSettings() {
    const settings = global.Store && Store.get() && Store.get().settings;
    if (settings) {
      setStyle(settings.musicStyle || style);
      if (Number.isFinite(Number(settings.musicVolume))) setVolume(settings.musicVolume);
      setSfxEnabled(settings.soundEffects !== false);
    }
    updateButtons();
  }

  global.Music = {
    styles: STYLES.slice(), normalizeStyle, start, stop, toggle, setStyle, setScene, setVolume, setSfxEnabled, sfx,
    syncSettings, isPlaying: () => playing, currentStyle: () => style
  };
})(typeof window !== 'undefined' ? window : globalThis);
