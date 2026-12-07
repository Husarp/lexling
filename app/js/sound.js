import { settings } from './store.js';

// Event presets from the sound mockup (owner, 2026-11-26).
const marimba = { wave: 'sine', length: .23, step: .11, attack: true, gain: .085, partials: [[4, .42, .35], [6.3, .15, .48]] };
const ticks = { wave: 'triangle', length: .035, step: .072, attack: true, gain: .052, partials: [] };
const score = { wave: 'sine', length: .04, step: .04, attack: true, gain: .018, partials: [] };
const wood = { wave: 'sine', length: .085, step: .10, attack: true, gain: .11, partials: [[2.7, .25, .24], [4.2, .12, .15]] };
const current = { wave: 'triangle', length: .06, step: .09, gain: .06, partials: [] };
const cues = {
  // Owner 2026-12-06 (turn-sound page, E): the old turn cue was harsh; a quiet, lower marimba.
  turn: ['volumeMoves', { ...marimba, attack: .006, gain: .04, length: .3, step: .12, partials: [[4, .2, .3]] }, [523, 659]],
  move: ['volumeMoves', marimba, [587, 494]],
  tile: ['volumeMoves', ticks, [360]],
  scorePoint: ['volumePoints', score, [585]],
  scoreFly: ['volumePoints', { ...score, length: .055 }, [494, 659]],
  scoreCount: ['volumePoints', { ...score, length: .05 }, [659, 784, 880]],
  tap: ['volumeButtons', current, [520]],
  accepted: ['volumeResults', marimba, [523, 659, 784]],
  rejected: ['volumeResults', marimba, [311, 294]],
  win: ['volumeResults', { ...current, length: .35 }, [523, 659, 784, 1047]],
  loss: ['volumeResults', { ...current, length: .28 }, [784, 622, 523]],
  achievement: ['volumeAchievements', wood, [430, 580, 720]],
};
const vibrations = { turn: [40, 80, 40], win: [180], loss: [60] };

let ctx, master, tapTimer;
const kindGains = new Map();
export function soundVolume(key = 'volume') {
  const value = settings[key];
  return Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : key === 'volume' ? 70 : 100;
}

export function syncSound() {
  if (master) master.gain.value = settings.sound ? soundVolume() / 100 : 0;
  for (const [key, gain] of kindGains) gain.gain.value = soundVolume(key) / 100;
}

function vibrate(pattern) {
  try {
    const cap = window.Capacitor;
    if (cap?.getPlatform?.() === 'android' && cap.isPluginAvailable?.('GameVibration')) {
      const native = cap.Plugins?.GameVibration ?? cap.registerPlugin('GameVibration');
      native.vibrate({ pattern }).catch(() => {});
    } else navigator.vibrate?.(pattern);
  } catch { /* vibration may be unavailable */ }
}

function synthesize(event, now, scheduled) {
  const [key, style, notes] = cues[event];
  const volume = soundVolume(key);
  if (!volume) return 0;
  if (!kindGains.has(key)) {
    const node = ctx.createGain();
    node.gain.value = volume / 100;
    node.connect(master);
    kindGains.set(key, node);
  }
  const kindGain = kindGains.get(key);
  let out = kindGain;
  if (scheduled) {
    if (!scheduled.has(key)) {
      const node = ctx.createGain();
      node.connect(kindGain);
      scheduled.set(key, node);
    }
    out = scheduled.get(key);
  }
  const { length, step, gain, wave, partials } = style;

  function tone(frequency, start, duration, peak, type) {
    const oscillator = ctx.createOscillator(), envelope = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    if (style.attack) {
      envelope.gain.setValueAtTime(.0001, start);
      envelope.gain.exponentialRampToValueAtTime(peak, start + (style.attack === true ? .002 : style.attack));
    } else envelope.gain.setValueAtTime(peak, start);
    envelope.gain.exponentialRampToValueAtTime(.0001, start + duration);
    oscillator.connect(envelope).connect(out);
    oscillator.start(start);
    oscillator.stop(start + duration);
  }

  notes.forEach((frequency, i) => {
    const start = now + i * step;
    tone(frequency, start, length, gain, wave);
    partials.forEach(([ratio, level, decay]) => tone(frequency * ratio, start, length * decay, gain * level, 'sine'));
  });
  return (notes.length - 1) * step + length;
}

function audio() {
  if (!settings.sound || !soundVolume()) return null;
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return null;
  if (!ctx) {
    ctx = new Audio();
    master = ctx.createGain();
    master.connect(ctx.destination);
  }
  syncSound();
  return ctx;
}

// The audio clock time that is heard at a performance.now() moment, past the output latency
// (owner 2026-12-06: the scoring sounds came late after the points they belong to).
function heardAt(at) {
  const stamp = ctx.getOutputTimestamp?.();
  if (stamp?.performanceTime > 0) return stamp.contextTime + (at - stamp.performanceTime) / 1000;
  return ctx.currentTime + (at - performance.now()) / 1000 - (ctx.outputLatency || ctx.baseLatency || 0);
}

// Plays cues at planned moments ({ event, at } with at on the performance.now() clock), in time with an
// animation. The returned function silences cues that have not sounded yet.
export function scheduleCues(list) {
  const scheduled = new Map();
  let stopped = false;
  try {
    if (!list.length || !audio()) return () => {};
    const play = () => {
      if (stopped || !settings.sound || document.hidden) return;
      // The next frame shows the change about one frame after the animation computed it.
      for (const { event, at } of list) synthesize(event, Math.max(ctx.currentTime + .005, heardAt(at + 16)), scheduled);
    };
    if (ctx.state === 'running') play();
    else ctx.resume().then(play).catch(() => {});
  } catch { /* audio may be unavailable */ }
  return () => {
    stopped = true;
    try {
      for (const node of scheduled.values()) node.gain.setTargetAtTime(0, ctx.currentTime, .01);
      if (scheduled.size) setTimeout(() => scheduled.forEach(node => node.disconnect()), 100);
    } catch { /* audio may be unavailable */ }
  };
}

export function playCue(event, then) {
  clearTimeout(tapTimer);
  const pattern = vibrations[then ?? event];
  if (settings.vibration && pattern) vibrate(pattern);
  try {
    if (!audio()) return;
    const play = () => {
      if (!settings.sound || document.hidden) return;
      const now = ctx.currentTime + .012, length = synthesize(event, now);
      if (then) synthesize(then, now + length + .02);
    };
    if (ctx.state === 'running') play();
    else {
      const requested = Date.now();
      ctx.resume().then(() => { if (Date.now() - requested < 500) play(); }).catch(() => {});
    }
  } catch { /* audio may be unavailable */ }
}

// A semantic cue from a click takes precedence over the ordinary control tap (owner, 2026-11-26).
export function queueTap() {
  clearTimeout(tapTimer);
  tapTimer = setTimeout(() => playCue('tap'), 0);
}

export function tilesMoveCue(before, after, seat) {
  const mine = p => seat < 0 ? !after.players[p].cpu : p === seat;
  const move = after.moves.slice(before.moves.length).findLast(m => m.kind !== 'resign' || m.p === before.turn);
  if (!after.over && !after.vote && before.turn !== after.turn && mine(after.turn)) return 'turn';
  if (move && !mine(move.p)) return 'move';
  return null;
}
