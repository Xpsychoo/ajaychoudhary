/* A small Web Audio piano for Neon Keys: no samples to download, every note is synthesized. */

let ctx = null;
let master = null;
let muted = false;

const NOTE_INDEX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "C#4" → 61, "Bb3" → 58. Returns null for anything it can't read. */
export const noteToMidi = (name) => {
    const m = /^([A-G])(#|b)?(-?\d)$/.exec(name);
    if (!m) return null;
    return 12 * (Number(m[3]) + 1) + NOTE_INDEX[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
};

const freq = (midi) => 440 * 2 ** ((midi - 69) / 12);

export const setPianoMuted = (value) => {
    muted = Boolean(value);
};

/** A short, soft room so notes ring instead of stopping dead. */
const makeReverb = (c) => {
    const len = Math.floor(c.sampleRate * 1.6);
    const impulse = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch += 1) {
        const data = impulse.getChannelData(ch);
        for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.2;
    }
    const conv = c.createConvolver();
    conv.buffer = impulse;
    return conv;
};

/** Creates (or wakes) the audio graph. Call it from a tap so browsers allow sound. */
export const unlockAudio = () => {
    if (typeof window === 'undefined') return null;
    if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC({ latencyHint: 'interactive' });
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -16;
        comp.ratio.value = 4;
        master = ctx.createGain();
        master.gain.value = 0.7;
        const wet = ctx.createGain();
        wet.gain.value = 0.22;
        const reverb = makeReverb(ctx);
        master.connect(comp);
        master.connect(reverb).connect(wet).connect(comp);
        comp.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
};

/**
 * Plays one piano-ish note. `hold` keeps it sounding until the returned stop() is called
 * (used by hold tiles); otherwise it decays on its own like a struck string.
 */
export const playNote = (midi, { vel = 0.8, hold = false, decay = 1.6 } = {}) => {
    const none = { stop: () => {} };
    if (muted || midi == null) return none;
    const c = unlockAudio();
    if (!c) return none;
    const t = c.currentTime;
    const f = freq(midi);
    // high notes are naturally quieter and shorter on a piano
    const level = vel * 0.32 * Math.min(1.25, Math.max(0.55, 1.15 - (midi - 60) / 60));
    const len = decay * Math.min(1.3, Math.max(0.5, 1.2 - (midi - 60) / 50));

    const out = c.createGain();
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.6;
    filter.frequency.setValueAtTime(Math.min(16000, f * 9), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(500, f * 2.2), t + 0.45);
    filter.connect(out).connect(master);

    const partials = [
        [1, 'triangle', 1],
        [2, 'sine', 0.42],
        [3, 'sine', 0.16],
        [4.01, 'sine', 0.07],
    ];
    const oscs = partials.map(([mult, type, g]) => {
        const o = c.createOscillator();
        o.type = type;
        o.frequency.value = f * mult;
        o.detune.value = (Math.random() - 0.5) * 6;
        const pg = c.createGain();
        pg.gain.value = g;
        o.connect(pg).connect(filter);
        o.start(t);
        return o;
    });

    // a felt "thump" for the hammer
    const thump = c.createOscillator();
    const tg = c.createGain();
    thump.frequency.setValueAtTime(f * 0.5, t);
    tg.gain.setValueAtTime(level * 0.5, t);
    tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    thump.connect(tg).connect(out);
    thump.start(t);
    thump.stop(t + 0.08);

    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(level, t + 0.006);
    let end;
    if (hold) {
        out.gain.exponentialRampToValueAtTime(level * 0.55, t + 0.35);
        end = t + 30;
    } else {
        out.gain.exponentialRampToValueAtTime(level * 0.4, t + 0.12);
        out.gain.exponentialRampToValueAtTime(0.0001, t + len);
        end = t + len + 0.05;
    }
    oscs.forEach((o) => o.stop(end));

    let stopped = false;
    return {
        stop: () => {
            if (stopped || !hold) return;
            stopped = true;
            const now = c.currentTime;
            out.gain.cancelScheduledValues(now);
            out.gain.setValueAtTime(Math.max(0.0001, out.gain.value), now);
            out.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
            oscs.forEach((o) => {
                try {
                    o.stop(now + 0.5);
                } catch {
                    // already stopped
                }
            });
        },
    };
};

/** Plays several notes at once, quieter, for the left-hand chords. */
export const playChord = (midis, { vel = 0.4 } = {}) => {
    midis.forEach((m, i) => playNote(m, { vel: vel * (i === 0 ? 1 : 0.7), decay: 2.2 }));
};

/** Little UI blips (wrong tap, star earned) in the same voice. */
export const playFx = (kind) => {
    if (muted) return;
    const c = unlockAudio();
    if (!c) return;
    const t = c.currentTime;
    const beep = (f, at, d, type, g, to) => {
        const o = c.createOscillator();
        const gn = c.createGain();
        o.type = type;
        o.frequency.setValueAtTime(f, t + at);
        if (to) o.frequency.exponentialRampToValueAtTime(to, t + at + d);
        gn.gain.setValueAtTime(0.0001, t + at);
        gn.gain.exponentialRampToValueAtTime(g, t + at + 0.01);
        gn.gain.exponentialRampToValueAtTime(0.0001, t + at + d);
        o.connect(gn).connect(master);
        o.start(t + at);
        o.stop(t + at + d + 0.05);
    };
    if (kind === 'miss') {
        beep(180, 0, 0.32, 'sawtooth', 0.12, 70);
        beep(120, 0.02, 0.3, 'square', 0.05, 60);
    } else if (kind === 'star') {
        [1047, 1319, 1568, 2093].forEach((f, i) => beep(f, i * 0.06, 0.25, 'triangle', 0.08));
    } else if (kind === 'over') {
        [392, 330, 262].forEach((f, i) => beep(f, i * 0.16, 0.35, 'triangle', 0.1));
    } else if (kind === 'win') {
        [523, 659, 784, 1047, 1319].forEach((f, i) => beep(f, i * 0.09, i === 4 ? 0.6 : 0.2, 'triangle', 0.1));
    }
};
