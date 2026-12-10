// Synthesised sound for Quantum Devil (Web Audio, no audio files).
// A low drone and a heartbeat build suspense as the photon nears the detectors, a crackle
// plays while light is being lost, and short cues mark tuning, pickups, clicks and misses.

const MUTE_KEY = "quantum-devil-muted";

export function createSound() {
  let context = null;
  let master = null;
  let muted = false;
  let suspense = null;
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
      master.gain.value = muted ? 0 : 0.55;
      master.connect(context.destination);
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

  function stopSuspense() {
    if (!suspense) return;
    const audio = context;
    const { nodes, out, timer } = suspense;
    suspense = null;
    window.clearTimeout(timer.id);
    out.gain.setTargetAtTime(0, audio.currentTime, 0.12);
    window.setTimeout(() => {
      nodes.forEach((node) => {
        try {
          node.stop();
        } catch {
          // Already stopped.
        }
      });
      out.disconnect();
    }, 700);
  }

  function startSuspense() {
    const audio = ensure();
    if (!audio) return;
    stopSuspense();
    const out = audio.createGain();
    out.gain.value = 0;
    out.gain.setTargetAtTime(1, audio.currentTime, 0.4);
    out.connect(master);

    // Drone: two detuned saws through a low-pass that opens as tension rises.
    const filter = audio.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 180;
    filter.Q.value = 6;
    const droneGain = audio.createGain();
    droneGain.gain.value = 0.16;
    const a = audio.createOscillator();
    const b = audio.createOscillator();
    a.type = "sawtooth";
    b.type = "sawtooth";
    a.frequency.value = 55;
    b.frequency.value = 55.7;
    a.connect(filter);
    b.connect(filter);
    filter.connect(droneGain).connect(out);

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

    const nodes = [a, b, crackle, whine];
    nodes.forEach((node) => node.start());

    const timer = { id: 0 };
    const state = { nodes, out, filter, a, b, lossGain, whine, timer, tension: 0, losing: false };
    suspense = state;
    const beat = () => {
      if (suspense !== state) return;
      tone({ from: 62, to: 38, length: 0.16, gain: 0.5 });
      tone({ from: 58, to: 36, length: 0.14, gain: 0.32, delay: 0.17 });
      timer.id = window.setTimeout(beat, 1050 - 760 * state.tension);
    };
    timer.id = window.setTimeout(beat, 500);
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
      if (master) master.gain.setTargetAtTime(next ? 0 : 0.55, context.currentTime, 0.03);
    },
    // Called from a click or key press, so the browser allows audio to start.
    unlock: ensure,
    start: startSuspense,
    stop: stopSuspense,
    // tension: 0 at the start of a circuit, 1 at the detectors.
    tension(value) {
      if (!suspense || Math.abs(value - suspense.tension) < 0.02) return;
      suspense.tension = value;
      const now = context.currentTime;
      suspense.filter.frequency.setTargetAtTime(180 + 900 * value * value, now, 0.2);
      suspense.a.frequency.setTargetAtTime(55 + 27 * value, now, 0.3);
      suspense.b.frequency.setTargetAtTime(55.7 + 28.5 * value, now, 0.3);
    },
    losing(active) {
      if (!suspense || suspense.losing === active) return;
      suspense.losing = active;
      const now = context.currentTime;
      suspense.lossGain.gain.setTargetAtTime(active ? 0.32 : 0, now, active ? 0.02 : 0.08);
      if (active) {
        suspense.whine.frequency.cancelScheduledValues(now);
        suspense.whine.frequency.setValueAtTime(360, now);
        suspense.whine.frequency.exponentialRampToValueAtTime(90, now + 0.9);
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
      stopSuspense();
      const closing = context;
      context = null;
      master = null;
      if (closing) window.setTimeout(() => closing.close().catch(() => {}), 800);
    },
  };
}
