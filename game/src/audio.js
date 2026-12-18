// Emberfall Duel — all sound is synthesised with WebAudio; no audio files.
// A soft pentatonic pluck for cards, a low thud for hits, a chime arpeggio
// for victory. The context is created lazily on the first user gesture so
// autoplay policies never block the title screen.

let ctx = null;
let muted = false;

function ensure() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, { type = 'sine', dur = 0.22, vol = 0.16, slide = 0, delay = 0 } = {}) {
  const ac = ensure();
  if (!ac || muted) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
  osc.connect(gain).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

const SCALE = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

export const sfx = {
  get muted() { return muted; },
  toggle() { muted = !muted; if (!muted) tone(880, { dur: 0.12 }); return muted; },
  deal() { tone(392, { type: 'triangle', dur: 0.1, vol: 0.07 }); },
  play(combo = 1) {
    const note = SCALE[Math.min(combo - 1, SCALE.length - 1)];
    tone(note, { type: 'triangle', dur: 0.28, vol: 0.15 });
    tone(note * 2, { dur: 0.18, vol: 0.05 });
  },
  hit(big = false) {
    tone(big ? 130 : 175, { type: 'sawtooth', dur: 0.24, vol: 0.13, slide: -70 });
    tone(72, { dur: 0.3, vol: 0.16, slide: -25 });
  },
  guard() { tone(330, { type: 'triangle', dur: 0.2, vol: 0.1 }); tone(495, { dur: 0.24, vol: 0.07, delay: 0.05 }); },
  heal() { [659.25, 783.99, 987.77].forEach((f, i) => tone(f, { dur: 0.3, vol: 0.09, delay: i * 0.07 })); },
  deny() { tone(196, { type: 'square', dur: 0.14, vol: 0.06 }); },
  turn() { tone(440, { type: 'triangle', dur: 0.16, vol: 0.09 }); tone(660, { type: 'triangle', dur: 0.2, vol: 0.09, delay: 0.09 }); },
  win() { [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => tone(f, { type: 'triangle', dur: 0.5, vol: 0.14, delay: i * 0.13 })); },
  lose() { [392, 349.23, 311.13, 261.63].forEach((f, i) => tone(f, { type: 'triangle', dur: 0.55, vol: 0.13, delay: i * 0.17 })); },
};
