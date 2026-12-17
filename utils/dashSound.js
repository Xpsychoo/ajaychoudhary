/* Synthesized sound effects for Data Dash: Web Audio only, nothing to download. */

let ctx = null;
let master = null;
let noiseBuf = null;
let muted = false;

const VOLUME = 0.55;

export const setDashMuted = (value) => {
    muted = Boolean(value);
    if (master) master.gain.value = muted ? 0 : VOLUME;
};

/** Creates (or wakes) the audio graph. Call it from a key press or tap so browsers allow sound. */
export const unlockDashAudio = () => {
    if (typeof window === 'undefined') return;
    if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = muted ? 0 : VOLUME;
        master.connect(ctx.destination);
        noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.8), ctx.sampleRate);
        const data = noiseBuf.getChannelData(0);
        for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
};

const ready = () => ctx && !muted && ctx.state === 'running';

const tone = ({ type = 'sine', f0, f1 = f0, dur = 0.15, vol = 0.1, at = 0, attack = 0.005 }) => {
    const t = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.03);
};

const noise = ({ dur = 0.2, vol = 0.1, freq = 1200, to, q = 1, type = 'bandpass', at = 0 }) => {
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(freq, t);
    if (to) filter.frequency.exponentialRampToValueAtTime(to, t + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(gain).connect(master);
    src.start(t);
    src.stop(t + dur + 0.03);
};

const sfx = (fn) => (...args) => {
    if (ready()) fn(...args);
};

export const dashSfx = {
    start: sfx(() => [523, 659, 784, 1047].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.16, vol: 0.06, at: i * 0.07 }))),
    bit: sfx((combo = 0) => {
        const f = 880 * 2 ** (Math.min(combo, 16) / 24);
        tone({ type: 'triangle', f0: f, f1: f * 1.5, dur: 0.09, vol: 0.045 });
        tone({ type: 'sine', f0: f * 2, dur: 0.07, vol: 0.02, at: 0.03 });
    }),
    jump: sfx(() => tone({ type: 'square', f0: 280, f1: 720, dur: 0.15, vol: 0.03 })),
    slide: sfx(() => noise({ dur: 0.26, vol: 0.09, freq: 2600, to: 450, q: 0.8 })),
    lane: sfx(() => tone({ type: 'sine', f0: 640, f1: 520, dur: 0.05, vol: 0.03 })),
    wall: sfx(() => tone({ type: 'square', f0: 150, f1: 90, dur: 0.08, vol: 0.035 })),
    power: sfx(() => [660, 880, 1175, 1568].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.13, vol: 0.055, at: i * 0.06 }))),
    shield: sfx(() => {
        noise({ dur: 0.38, vol: 0.14, freq: 3200, to: 260 });
        tone({ type: 'sawtooth', f0: 420, f1: 90, dur: 0.32, vol: 0.05 });
    }),
    stumble: sfx(() => {
        tone({ type: 'sawtooth', f0: 190, f1: 70, dur: 0.22, vol: 0.07 });
        noise({ dur: 0.16, vol: 0.1, freq: 700, type: 'lowpass' });
    }),
    crash: sfx(() => {
        tone({ type: 'sawtooth', f0: 260, f1: 35, dur: 0.85, vol: 0.11 });
        noise({ dur: 0.65, vol: 0.18, freq: 2000, to: 110, type: 'lowpass' });
    }),
    milestone: sfx(() => [784, 988, 1319].forEach((f, i) => tone({ type: 'sine', f0: f, dur: 0.22, vol: 0.055, at: i * 0.08 }))),
};
