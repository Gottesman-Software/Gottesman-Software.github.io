// Synthesised sound and music for Quantum Devil (Web Audio, no audio files).
// Each map division has its own original tune, and the map has a slower one. While the photon
// flies the rhythm section joins in and builds toward the detectors. A crackle plays while
// light is being lost, and short cues mark tuning, pickups, clicks and misses.

const MUTE_KEY = "quantum-devil-muted";
const VOLUME = 0.85;

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const HARMONIC_MINOR = [0, 2, 3, 5, 7, 8, 11];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const PENTATONIC = [0, 2, 4, 7, 9];

const pitch = (midi) => 440 * 2 ** ((midi - 69) / 12);

// Melodies are written as scale steps, one token per eighth note: a number starts a note, "-"
// holds it, "." rests and "|" marks the bars. Chords are semitones above the root, one per bar.
function compose({ scale, tune, ...song }) {
  const tokens = tune.split(/[\s|]+/).filter(Boolean);
  const melody = tokens.map((token) =>
    /^\d+$/.test(token) ? scale[token % scale.length] + 12 * Math.floor(token / scale.length) : null,
  );
  const holds = tokens.map((_, i) => {
    let length = 1;
    while (tokens[i + length] === "-") length += 1;
    return length;
  });
  return { ...song, melody, holds };
}

const SONGS = [
  // Africa
  compose({
    tempo: 112, root: 60, lead: "triangle", scale: MAJOR,
    chords: [[0, 4, 7], [5, 9, 12], [7, 11, 14], [5, 9, 12]],
    tune: `4 . 4 5 . 4 2 . | 3 . 3 5 . 3 0 . | 4 . 6 7 . 6 4 . | 5 4 3 . 2 . 0 -
           | 7 . 7 8 . 7 4 . | 5 . 7 5 . 3 5 - | 6 . 4 6 . 8 6 . | 5 - 4 3 5 - . .`,
  }),
  // Europe and the Middle East
  compose({
    tempo: 104, root: 57, lead: "square", scale: HARMONIC_MINOR,
    chords: [[0, 3, 7], [8, 12, 15], [5, 8, 12], [7, 11, 14]],
    tune: `0 2 4 - 2 4 7 - | 5 4 2 - 0 2 5 - | 3 5 7 - 5 3 5 - | 4 6 8 6 4 - . .
           | 7 - 9 8 7 - 4 . | 5 - 7 6 5 - 2 . | 3 4 5 7 5 4 3 5 | 4 - 6 - 8 - . .`,
  }),
  // Asia
  compose({
    tempo: 108, root: 62, lead: "triangle", scale: PENTATONIC,
    chords: [[0, 4, 7], [9, 12, 16], [5, 9, 12], [7, 11, 14]],
    tune: `0 . 2 3 5 . 3 . | 4 . 3 2 0 - . . | 5 . 4 3 . 4 2 . | 3 - 2 1 3 - . .
           | 5 6 7 - 6 5 3 . | 4 5 7 - 5 4 2 . | 4 . 5 4 2 . 4 5 | 3 . 1 . 3 - . .`,
  }),
  // Pacific
  compose({
    tempo: 118, root: 60, lead: "square", scale: MAJOR,
    chords: [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]],
    tune: `2 . 4 . 7 - 6 4 | 6 . 4 . 1 - . . | 5 . 7 . 9 - 8 7 | 5 - 4 3 0 - . .
           | 9 - 8 7 . 7 8 . | 8 - 6 4 . 4 6 . | 7 - 5 4 . 5 7 . | 5 7 8 5 3 - . .`,
  }),
  // Americas
  compose({
    tempo: 124, root: 57, lead: "sawtooth", scale: DORIAN,
    chords: [[0, 3, 7], [5, 9, 12], [10, 14, 17], [0, 3, 7]],
    tune: `0 . 0 2 . 4 . 3 | 3 . 3 5 . 4 . 2 | 1 . 3 . 6 . 5 3 | 4 . 2 . 0 - . .
           | 7 . 6 7 . 4 . 5 | 5 . 7 . 5 3 . . | 6 . 5 3 . 1 . 3 | 4 - 2 3 4 - . .`,
  }),
  // World map (always last)
  compose({
    tempo: 84, root: 60, lead: "triangle", scale: MAJOR,
    chords: [[0, 4, 7], [9, 12, 16], [5, 9, 12], [7, 11, 14]],
    tune: `4 - - - 2 - 4 - | 5 - - - 4 - 2 - | 3 - - - 5 - 7 - | 6 - 4 - 1 - . .
           | 7 - - - 4 - 2 - | 0 - 2 - 5 - - - | 5 - 4 - 3 - 0 - | 1 - - - 4 - . .`,
  }),
];

export function createSound() {
  let context = null;
  let master = null;
  let muted = false;
  try {
    muted = window.localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    // Storage can be blocked; sound then starts switched on.
  }

  function ensure() {
    if (!context) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return null;
      context = new AudioContextClass();
      master = context.createGain();
      master.gain.value = muted ? 0 : VOLUME;
      // Keeps the mix from clipping when several sounds land together.
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -10;
      limiter.ratio.value = 8;
      master.connect(limiter).connect(context.destination);
    }
    if (context.state === "suspended") context.resume().catch(() => {});
    return context;
  }

  function tone({ from, to = from, type = "sine", length = 0.2, gain = 0.2, delay = 0 }) {
    const audio = ensure();
    if (!audio) return;
    const start = audio.currentTime + delay;
    const oscillator = audio.createOscillator();
    const envelope = audio.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, start);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + length);
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(gain, start + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + length);
    oscillator.connect(envelope).connect(master);
    oscillator.start(start);
    oscillator.stop(start + length + 0.05);
  }

  function noiseBuffer(audio, seconds) {
    const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * seconds), audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  function burst({ frequency = 1200, length = 0.25, gain = 0.2 }) {
    const audio = ensure();
    if (!audio) return;
    const source = audio.createBufferSource();
    source.buffer = noiseBuffer(audio, length);
    const filter = audio.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = frequency;
    const envelope = audio.createGain();
    envelope.gain.setValueAtTime(gain, audio.currentTime);
    envelope.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + length);
    source.connect(filter).connect(envelope).connect(master);
    source.start();
  }

  // --- Music -------------------------------------------------------------------------------
  // A small step sequencer: bass, arpeggio, lead melody and drums, scheduled slightly ahead.
  let player = null;

  function voice(frequency, start, length, { type, gain, filter = 4000, echo = 0, glide = 0 }) {
    const oscillator = context.createOscillator();
    const low = context.createBiquadFilter();
    const envelope = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(glide ? frequency * glide : frequency, start);
    if (glide) oscillator.frequency.exponentialRampToValueAtTime(frequency, start + 0.05);
    low.type = "lowpass";
    low.frequency.value = filter;
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(gain, start + 0.012);
    envelope.gain.exponentialRampToValueAtTime(gain * 0.55, start + length * 0.5);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + length);
    oscillator.connect(low).connect(envelope).connect(player.out);
    if (echo) envelope.connect(player.echo);
    oscillator.start(start);
    oscillator.stop(start + length + 0.03);
  }

  function drum(kind, start, gain) {
    if (kind === "kick") {
      const oscillator = context.createOscillator();
      const envelope = context.createGain();
      oscillator.frequency.setValueAtTime(130, start);
      oscillator.frequency.exponentialRampToValueAtTime(42, start + 0.12);
      envelope.gain.setValueAtTime(gain, start);
      envelope.gain.exponentialRampToValueAtTime(0.0001, start + 0.2);
      oscillator.connect(envelope).connect(player.out);
      oscillator.start(start);
      oscillator.stop(start + 0.22);
      return;
    }
    const source = context.createBufferSource();
    source.buffer = player.noise;
    const filter = context.createBiquadFilter();
    filter.type = kind === "hat" ? "highpass" : "bandpass";
    filter.frequency.value = kind === "hat" ? 7500 : 1700;
    const envelope = context.createGain();
    const length = kind === "hat" ? 0.045 : 0.13;
    envelope.gain.setValueAtTime(gain, start);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + length);
    source.connect(filter).connect(envelope).connect(player.out);
    source.start(start, Math.random() * 0.2, length + 0.02);
  }

  // One step is an eighth note; 64 steps make the whole tune (phrase A, then phrase B).
  function playStep(step, start, eighth) {
    const { song, mode, tension } = player;
    const drive = mode === "drive";
    const bar = Math.floor(step / 8) % 4;
    const beat = step % 8;
    const chord = song.chords[bar];
    const note = song.melody[step % song.melody.length];

    if (note !== null) {
      const held = song.holds[step % song.melody.length] * eighth * 0.96;
      const frequency = pitch(song.root + 12 + note);
      voice(frequency, start, held, { type: song.lead, gain: mode === "map" ? 0.1 : 0.15, filter: 2600 + 2600 * tension, echo: 1, glide: drive ? 0.97 : 0 });
      // The last stretch doubles the tune an octave up.
      if (drive && tension > 0.6) voice(frequency * 2, start, held * 0.7, { type: "triangle", gain: 0.05, echo: 1 });
    }

    const bassBeats = drive ? [0, 3, 4, 6] : [0, 4];
    if (bassBeats.includes(beat)) {
      const up = beat === 6 ? 12 : 0;
      voice(pitch(song.root - 12 + chord[0] + up), start, eighth * (drive ? 0.9 : 3), { type: "triangle", gain: drive ? 0.26 : 0.17, filter: 900 });
    }

    const tones = [...chord, chord[0] + 12];
    const pluck = (at, index) =>
      voice(pitch(song.root + 12 + tones[index % tones.length]), at, eighth * 0.7, { type: "sine", gain: drive ? 0.05 : 0.07, echo: 1 });
    if (drive) {
      pluck(start, step * 2);
      pluck(start + eighth / 2, step * 2 + 1);
    } else if (beat % 2 === 0) pluck(start, beat / 2);

    if (drive) {
      if (beat === 0 || beat === 4 || (tension > 0.5 && beat === 3)) drum("kick", start, 0.5);
      if (beat === 2 || beat === 6) drum("clap", start, 0.16);
      if (beat % 2 === 1 || tension > 0.35) drum("hat", start, 0.07);
      if (tension > 0.75) drum("hat", start + eighth / 2, 0.06);
    } else if (mode === "calm" && beat % 2 === 0) drum("hat", start, 0.03);
  }

  function startMusic(index, mode) {
    const audio = ensure();
    if (!audio) return;
    const song = SONGS[mode === "map" ? SONGS.length - 1 : index % (SONGS.length - 1)];
    // Launching keeps the tune going and only adds the rhythm section.
    if (player && player.song === song) {
      if (player.mode !== mode) player.tension = 0;
      player.mode = mode;
      return;
    }
    stopMusic();

    const out = audio.createGain();
    out.gain.value = 0;
    out.gain.setTargetAtTime(1, audio.currentTime, 0.15);
    out.connect(master);
    const echo = audio.createDelay(1);
    echo.delayTime.value = (60 / song.tempo) * 0.75;
    const feedback = audio.createGain();
    feedback.gain.value = 0.3;
    const wet = audio.createGain();
    wet.gain.value = 0.28;
    echo.connect(feedback).connect(echo);
    echo.connect(wet).connect(out);

    // Crackle and a falling whine, silent until light is being lost.
    const crackle = audio.createBufferSource();
    crackle.buffer = noiseBuffer(audio, 1.5);
    crackle.loop = true;
    const crackleFilter = audio.createBiquadFilter();
    crackleFilter.type = "bandpass";
    crackleFilter.frequency.value = 2400;
    crackleFilter.Q.value = 0.8;
    const lossGain = audio.createGain();
    lossGain.gain.value = 0;
    crackle.connect(crackleFilter).connect(lossGain);
    const whine = audio.createOscillator();
    whine.type = "square";
    whine.frequency.value = 330;
    const whineGain = audio.createGain();
    whineGain.gain.value = 0.18;
    whine.connect(whineGain).connect(lossGain);
    lossGain.connect(out);
    crackle.start();
    whine.start();

    const current = {
      song, mode, out, echo, lossGain, whine, nodes: [crackle, whine],
      noise: noiseBuffer(audio, 0.5), tension: 0, losing: false, step: 0, next: audio.currentTime + 0.12, timer: 0,
    };
    player = current;
    const schedule = () => {
      if (player !== current || !context) return;
      // After a hidden tab or a pause, carry on from now instead of catching up.
      if (current.next < context.currentTime - 0.3) current.next = context.currentTime + 0.05;
      while (current.next < context.currentTime + 0.2) {
        const push = current.mode === "drive" ? 1 + 0.14 * current.tension : 1;
        const eighth = 60 / (song.tempo * push) / 2;
        playStep(current.step, current.next, eighth);
        current.step = (current.step + 1) % 64;
        current.next += eighth;
      }
    };
    schedule();
    current.timer = window.setInterval(schedule, 40);
  }

  function stopMusic() {
    if (!player) return;
    const { out, nodes, timer } = player;
    player = null;
    window.clearInterval(timer);
    out.gain.cancelScheduledValues(context.currentTime);
    out.gain.setTargetAtTime(0, context.currentTime, 0.08);
    window.setTimeout(() => {
      nodes.forEach((node) => node.stop());
      out.disconnect();
    }, 600);
  }

  return {
    get muted() {
      return muted;
    },
    setMuted(next) {
      muted = next;
      try {
        window.localStorage.setItem(MUTE_KEY, next ? "1" : "0");
      } catch {
        // See above.
      }
      if (master) master.gain.setTargetAtTime(next ? 0 : VOLUME, context.currentTime, 0.03);
    },
    // Called from a click or key press, so the browser allows audio to start.
    unlock: ensure,
    // mode: "map" on the world map, "calm" before launch, "drive" while the photon flies.
    music: startMusic,
    stop: stopMusic,
    // Freezes the music while the game is paused.
    hold(paused) {
      if (!context) return;
      (paused ? context.suspend() : context.resume()).catch(() => {});
    },
    // tension: 0 at the start of a circuit, 1 at the detectors.
    tension(value) {
      if (player) player.tension = value;
    },
    losing(active) {
      if (!player || player.losing === active) return;
      player.losing = active;
      const now = context.currentTime;
      player.lossGain.gain.setTargetAtTime(active ? 0.32 : 0, now, active ? 0.02 : 0.08);
      if (active) {
        player.whine.frequency.cancelScheduledValues(now);
        player.whine.frequency.setValueAtTime(360, now);
        player.whine.frequency.exponentialRampToValueAtTime(90, now + 0.9);
      }
    },
    launch() {
      tone({ from: 110, to: 520, type: "triangle", length: 0.35, gain: 0.22 });
      burst({ frequency: 900, length: 0.3, gain: 0.12 });
    },
    step() {
      tone({ from: 620, to: 880, type: "triangle", length: 0.07, gain: 0.16 });
    },
    pickup() {
      tone({ from: 880, length: 0.12, gain: 0.2 });
      tone({ from: 1320, length: 0.2, gain: 0.2, delay: 0.08 });
    },
    hit() {
      burst({ frequency: 3200, length: 0.05, gain: 0.3 });
      [523.25, 659.25, 783.99, 1046.5].forEach((frequency, i) => {
        tone({ from: frequency, type: "triangle", length: 0.32, gain: 0.22, delay: 0.06 + i * 0.09 });
      });
    },
    miss() {
      tone({ from: 220, to: 45, type: "sawtooth", length: 0.7, gain: 0.3 });
      burst({ frequency: 300, length: 0.5, gain: 0.3 });
    },
    dispose() {
      stopMusic();
      const closing = context;
      context = null;
      master = null;
      if (closing) window.setTimeout(() => closing.close().catch(() => {}), 800);
    },
  };
}
