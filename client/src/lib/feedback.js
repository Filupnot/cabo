// Haptics and synthesized sounds (no audio assets).

const MUTE_KEY = 'cabo.muted';
let muted = localStorage.getItem(MUTE_KEY) === '1';
let ctx = null;
let hapticSwitch = null;

export const isMuted = () => muted;
export function setMuted(value) {
  muted = value;
  localStorage.setItem(MUTE_KEY, value ? '1' : '0');
}

// Safari only allows audio after a user gesture; unlock it on the first touch.
function unlock() {
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') ctx.resume();
}
addEventListener('pointerdown', unlock, { passive: true });

/**
 * iOS Safari has no Vibration API, but toggling an `<input switch>` (iOS 18+)
 * plays the system haptic. Elsewhere fall back to navigator.vibrate.
 */
export function haptic() {
  if (muted) return;
  if (navigator.vibrate) {
    navigator.vibrate(15);
    return;
  }
  if (!hapticSwitch) {
    hapticSwitch = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    hapticSwitch.append(input);
    hapticSwitch.style.display = 'none';
    document.body.append(hapticSwitch);
  }
  hapticSwitch.click();
}

function tone(freq, { at = 0, dur = 0.12, type = 'sine', vol = 0.12, to } = {}) {
  if (muted || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur);
}

export const sound = {
  turn: () => {
    tone(660, { dur: 0.12 });
    tone(990, { at: 0.11, dur: 0.2 });
  },
  card: () => tone(1800, { dur: 0.05, type: 'triangle', vol: 0.06, to: 900 }),
  snap: () => {
    tone(700, { dur: 0.07, type: 'square', vol: 0.06 });
    tone(1400, { at: 0.07, dur: 0.14, type: 'square', vol: 0.06 });
  },
  fail: () => tone(220, { dur: 0.35, type: 'sawtooth', vol: 0.08, to: 110 }),
  cabo: () => [523, 659, 784].forEach((f, i) => tone(f, { at: i * 0.09, dur: 0.18, type: 'triangle' })),
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, { at: i * 0.12, dur: 0.3, type: 'triangle' })),
};
