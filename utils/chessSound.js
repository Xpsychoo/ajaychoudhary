/* Tiny synthesized sound effects for the chess game (Web Audio, no files to load). */

let ctx = null;
let muted = false;

export const setMuted = (value) => {
    muted = Boolean(value);
};

const audio = () => {
    if (typeof window === 'undefined') return null;
    if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
};

/** A short tuned beep. */
const tone = (c, { f, t = 0, d = 0.14, type = 'sine', g = 0.16, to }) => {
    const start = c.currentTime + t;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f, start);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, start + d);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(g, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + d);
    osc.connect(gain).connect(c.destination);
    osc.start(start);
    osc.stop(start + d + 0.03);
};

/** A wooden "tock": filtered noise with a fast decay, like a piece set down on a board. */
const knock = (c, { t = 0, f = 1000, g = 0.55, d = 0.08 }) => {
    const start = c.currentTime + t;
    const len = Math.floor(c.sampleRate * d);
    const buffer = c.createBuffer(1, len, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
    const src = c.createBufferSource();
    src.buffer = buffer;
    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = f;
    filter.Q.value = 1.4;
    const gain = c.createGain();
    gain.gain.value = g;
    src.connect(filter).connect(gain).connect(c.destination);
    src.start(start);
    tone(c, { f: f / 5, t, d: d * 0.9, type: 'sine', g: g * 0.25 }); // a little body under the click
};

export const playSound = (kind) => {
    if (muted) return;
    const c = audio();
    if (!c) return;
    switch (kind) {
        case 'move':
            knock(c, { f: 1150 });
            break;
        case 'capture':
            knock(c, { f: 650, g: 0.9, d: 0.11 });
            knock(c, { t: 0.045, f: 1500, g: 0.35 });
            break;
        case 'castle':
            knock(c, { f: 1100 });
            knock(c, { t: 0.09, f: 950 });
            break;
        case 'check':
            knock(c, { f: 1000, g: 0.5 });
            tone(c, { t: 0.02, f: 880, d: 0.12, type: 'triangle', g: 0.12 });
            tone(c, { t: 0.13, f: 1320, d: 0.18, type: 'triangle', g: 0.12 });
            break;
        case 'promote':
            knock(c, { f: 1100 });
            tone(c, { t: 0.03, f: 520, to: 1560, d: 0.28, type: 'triangle', g: 0.1 });
            break;
        case 'start':
            tone(c, { f: 523, d: 0.12, type: 'triangle', g: 0.12 });
            tone(c, { t: 0.1, f: 784, d: 0.2, type: 'triangle', g: 0.12 });
            break;
        case 'notify':
            tone(c, { f: 988, d: 0.1, type: 'sine', g: 0.12 });
            tone(c, { t: 0.09, f: 1319, d: 0.16, type: 'sine', g: 0.1 });
            break;
        case 'win':
            [523, 659, 784, 1047].forEach((f, i) => tone(c, { t: i * 0.11, f, d: i === 3 ? 0.45 : 0.16, type: 'triangle', g: 0.13 }));
            break;
        case 'lose':
            [494, 440, 392, 330].forEach((f, i) => tone(c, { t: i * 0.14, f, d: i === 3 ? 0.5 : 0.18, type: 'sine', g: 0.12 }));
            break;
        case 'draw':
            tone(c, { f: 587, d: 0.18, type: 'triangle', g: 0.11 });
            tone(c, { t: 0.16, f: 587, d: 0.3, type: 'triangle', g: 0.09 });
            break;
        case 'tick':
            tone(c, { f: 1800, d: 0.04, type: 'square', g: 0.03 });
            break;
        default:
            break;
    }
};
