/* Momentum — gentle, local study soundscapes. Audio only starts after a click. */
(function (global) {
  'use strict';

  const STYLES = [
    { id: 'soft-piano', label: 'Soft piano', detail: 'Slow, warm piano notes' },
    { id: 'rainy-piano', label: 'Rainy window', detail: 'Piano with a soft rain sound' },
    { id: 'warm-lofi', label: 'Cozy lo-fi', detail: 'Mellow notes with a gentle low pulse' }
  ];
  const CHORDS = [
    [261.63, 329.63, 392.00, 523.25],
    [220.00, 261.63, 329.63, 440.00],
    [174.61, 220.00, 261.63, 349.23],
    [196.00, 246.94, 293.66, 392.00]
  ];
  const MELODY = [0, 2, 1, 2, 3, 2, 1, 2];
  let audio = null;
  let master = null;
  let noise = null;
  let noiseFilter = null;
  let noiseLevel = null;
  let loop = null;
  let playing = false;
  let step = 0;
  let style = 'rainy-piano';
  let volume = 0.35;

  function styleIsValid(value) {
    return STYLES.some(item => item.id === value);
  }

  function updateButtons() {
    const button = global.document && global.document.getElementById('musicBtn');
    if (button) {
      button.innerHTML = '<span aria-hidden="true">' + (playing ? '♫' : '♪') + '</span><span class="btn-label">' + (playing ? 'Music on' : 'Music') + '</span>';
      button.setAttribute('aria-label', playing ? 'Pause study music' : 'Start study music');
      button.setAttribute('aria-pressed', playing ? 'true' : 'false');
      button.title = playing ? 'Pause study music' : 'Start study music';
      button.classList.toggle('music-active', playing);
    }
    if (global.document) {
      global.document.querySelectorAll('[data-music-label]').forEach(el => {
        el.textContent = playing ? 'Pause music' : 'Play study music';
      });
      global.document.querySelectorAll('[data-music-status]').forEach(el => {
        el.textContent = playing ? 'Music is playing' : 'Music is paused';
      });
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

  function playNote(frequency, when, strength) {
    if (!audio || !master) return;
    const oscillator = audio.createOscillator();
    const tone = audio.createBiquadFilter();
    const envelope = audio.createGain();
    oscillator.type = style === 'warm-lofi' ? 'triangle' : 'sine';
    oscillator.frequency.setValueAtTime(frequency, when);
    tone.type = 'lowpass';
    tone.frequency.setValueAtTime(style === 'warm-lofi' ? 1000 : 1700, when);
    envelope.gain.setValueAtTime(0.0001, when);
    envelope.gain.linearRampToValueAtTime(strength || 0.11, when + 0.12);
    envelope.gain.exponentialRampToValueAtTime(0.0001, when + 2.9);
    oscillator.connect(tone);
    tone.connect(envelope);
    envelope.connect(master);
    oscillator.start(when);
    oscillator.stop(when + 3);
    oscillator.onended = () => {
      oscillator.disconnect();
      tone.disconnect();
      envelope.disconnect();
    };
  }

  function tick() {
    if (!playing || !audio) return;
    const chord = CHORDS[Math.floor(step / MELODY.length) % CHORDS.length];
    const note = chord[MELODY[step % MELODY.length]];
    const now = audio.currentTime + 0.04;
    playNote(note, now, 0.12);
    if (step % 2 === 0) playNote(note * 1.5, now + 0.12, 0.035);
    if (style === 'warm-lofi' && step % 4 === 0) {
      playNote(chord[0] / 2, now, 0.045);
    }
    step += 1;
  }

  function startRain() {
    if (!audio || !master || noise) return;
    const seconds = 6;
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
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    noise = audio.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    noiseFilter = audio.createBiquadFilter();
    noiseFilter.type = 'lowpass';
    noiseFilter.frequency.value = 1050;
    noiseLevel = audio.createGain();
    noiseLevel.gain.value = style === 'rainy-piano' ? 0.7 : 0.24;
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseLevel);
    noiseLevel.connect(master);
    noise.start();
  }

  function stopRain() {
    if (!noise) return;
    const oldNoise = noise;
    const oldFilter = noiseFilter;
    const oldLevel = noiseLevel;
    noise = null;
    noiseFilter = null;
    noiseLevel = null;
    try {
      const now = audio.currentTime;
      oldLevel.gain.cancelScheduledValues(now);
      oldLevel.gain.setValueAtTime(Math.max(oldLevel.gain.value, 0.0001), now);
      oldLevel.gain.linearRampToValueAtTime(0.0001, now + 0.3);
      oldNoise.stop(now + 0.32);
      oldNoise.onended = () => {
        oldNoise.disconnect();
        oldFilter.disconnect();
        oldLevel.disconnect();
      };
    } catch (error) {
      try { oldNoise.disconnect(); oldFilter.disconnect(); oldLevel.disconnect(); } catch (ignored) {}
    }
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
      if (!playing) {
        if (global.UI) UI.toast('warning', 'Study music could not start', 'Check that this browser can play sound.');
        updateButtons();
        return false;
      }
      step = 0;
      const now = audio.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), now);
      master.gain.linearRampToValueAtTime(volume * 0.75, now + 0.8);
      if (style !== 'soft-piano') startRain();
      tick();
      loop = global.setInterval(tick, 1450);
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
    if (audio && master) {
      const now = audio.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), now);
      master.gain.linearRampToValueAtTime(0.0001, now + 0.35);
      stopRain();
    }
    playing = false;
    updateButtons();
    global.setTimeout(() => {
      if (!playing && audio && audio.state === 'running') audio.suspend().catch(() => {});
    }, 450);
    return false;
  }

  async function toggle() {
    return playing ? stop() : start();
  }

  function setStyle(next) {
    if (!styleIsValid(next) || next === style) return;
    style = next;
    if (playing) {
      if (style === 'soft-piano') stopRain();
      else if (noise && noiseLevel) {
        noiseLevel.gain.setTargetAtTime(style === 'rainy-piano' ? 0.7 : 0.24, audio.currentTime, 0.25);
      } else startRain();
      step = 0;
    }
    updateButtons();
  }

  function setVolume(next) {
    const value = Number(next);
    if (!Number.isFinite(value)) return;
    volume = Math.max(0, Math.min(1, value));
    if (audio && master) {
      master.gain.setTargetAtTime(playing ? volume * 0.75 : 0.0001, audio.currentTime, 0.12);
    }
  }

  function syncSettings() {
    const settings = global.Store && Store.get() && Store.get().settings;
    if (settings) {
      if (styleIsValid(settings.musicStyle)) setStyle(settings.musicStyle);
      if (Number.isFinite(Number(settings.musicVolume))) setVolume(settings.musicVolume);
    }
    updateButtons();
  }

  function isPlaying() { return playing; }
  function currentStyle() { return style; }

  global.Music = {
    styles: STYLES.slice(),
    start,
    stop,
    toggle,
    setStyle,
    setVolume,
    syncSettings,
    isPlaying,
    currentStyle
  };
})(typeof window !== 'undefined' ? window : globalThis);
