import { noteToMidi } from './pianoSynth';

/*
 * Songs for Neon Keys. All public-domain melodies, arranged for four lanes.
 *
 * notes:  space-separated tokens, NOTE[+NOTE...][:duration]. Duration is in rows (default 1).
 *         A note of 2+ rows becomes a hold tile.
 * chords: one token per `cs` rows, starting `pick` rows in ("-" = no chord). Played softly
 *         under the melody when the first tile of that span is tapped.
 * speed:  rows per second at the start; each loop of the song plays `lapBoost` times faster.
 */
export const SONGS = [
    {
        id: 'twinkle',
        title: 'Twinkle Twinkle',
        composer: 'Traditional',
        level: 'Easy',
        hue: 205,
        speed: 2.3,
        lapBoost: 1.18,
        shift: 12,
        cs: 2,
        notes: `C4 C4 G4 G4 A4 A4 G4:2 F4 F4 E4 E4 D4 D4 C4:2
                G4 G4 F4 F4 E4 E4 D4:2 G4 G4 F4 F4 E4 E4 D4:2
                C4 C4 G4 G4 A4 A4 G4:2 F4 F4 E4 E4 D4 D4 C4:2`,
        chords: `C C F C F C G C
                 C F C G C F C G
                 C C F C F C G C`,
    },
    {
        id: 'ode',
        title: 'Ode to Joy',
        composer: 'Beethoven',
        level: 'Easy',
        hue: 135,
        speed: 2.6,
        lapBoost: 1.16,
        shift: 12,
        cs: 2,
        notes: `E4 E4 F4 G4 G4 F4 E4 D4 C4 C4 D4 E4 E4:1.5 D4:0.5 D4:2
                E4 E4 F4 G4 G4 F4 E4 D4 C4 C4 D4 E4 D4:1.5 C4:0.5 C4:2
                D4 D4 E4 C4 D4 E4:0.5 F4:0.5 E4 C4 D4 E4:0.5 F4:0.5 E4 D4 C4 D4 G3:2
                E4 E4 F4 G4 G4 F4 E4 D4 C4 C4 D4 E4 D4:1.5 C4:0.5 C4:2`,
        chords: `C C G G C C G G
                 C C G G C C G C
                 G C G C G C Am G
                 C C G G C C G C`,
    },
    {
        id: 'jingle',
        title: 'Jingle Bells',
        composer: 'J. Pierpont',
        level: 'Easy',
        hue: 175,
        speed: 2.8,
        lapBoost: 1.16,
        shift: 12,
        cs: 4,
        notes: `E4 E4 E4:2 E4 E4 E4:2 E4 G4 C4:1.5 D4:0.5 E4:4
                F4 F4 F4:1.5 F4:0.5 F4 E4 E4 E4:0.5 E4:0.5 E4 D4 D4 E4 D4:2 G4:2
                E4 E4 E4:2 E4 E4 E4:2 E4 G4 C4:1.5 D4:0.5 E4:4
                F4 F4 F4:1.5 F4:0.5 F4 E4 E4 E4:0.5 E4:0.5 G4 G4 F4 D4 C4:4`,
        chords: `C C C C F C D G
                 C C C C F C G C`,
    },
    {
        id: 'canon',
        title: 'Canon in D',
        composer: 'Pachelbel',
        level: 'Medium',
        hue: 265,
        speed: 2.4,
        lapBoost: 1.15,
        shift: 0,
        cs: 1,
        notes: `F#5 E5 D5 C#5 B4 A4 B4 C#5
                D5 C#5 B4 A4 G4 F#4 G4 E4
                D4:0.5 F#4:0.5 A4:0.5 G4:0.5 F#4:0.5 D4:0.5 F#4:0.5 E4:0.5
                D4:0.5 B3:0.5 D4:0.5 A4:0.5 G4:0.5 B4:0.5 A4:0.5 G4:0.5
                F#4:0.5 D4:0.5 E4:0.5 C#5:0.5 D5:0.5 F#5:0.5 A5:0.5 A4:0.5
                B4:0.5 G4:0.5 A4:0.5 F#4:0.5 D4:0.5 D5:0.5 C#5:0.5 A4:0.5
                F#5:2 E5:2 D5:2 C#5:2`,
        chords: `D A Bm F#m G D G A
                 D A Bm F#m G D G A
                 D A Bm F#m G D G A
                 D A Bm F#m G D G A
                 D . A . G . A .`,
    },
    {
        id: 'elise',
        title: 'Für Elise',
        composer: 'Beethoven',
        level: 'Medium',
        hue: 300,
        speed: 4.2,
        lapBoost: 1.12,
        shift: 0,
        cs: 6,
        pick: 2,
        notes: `E5 D#5
                E5 D#5 E5 B4 D5 C5 A4:3 C4 E4 A4 B4:3 E4 G#4 B4 C5:3 E4 E5 D#5
                E5 D#5 E5 B4 D5 C5 A4:3 C4 E4 A4 B4:3 E4 C5 B4 A4:3 B4 C5 D5
                E5:3 G4 F5 E5 D5:3 F4 E5 D5 C5:3 E4 D5 C5 B4:3 E4 E5 D#5
                E5 D#5 E5 B4 D5 C5 A4:3 C4 E4 A4 B4:3 E4 G#4 B4 C5:3 E4 E5 D#5
                E5 D#5 E5 B4 D5 C5 A4:3 C4 E4 A4 B4:3 E4 C5 B4 A4:6`,
        chords: `- Am E Am
                 - Am E Am
                 C G Am E
                 - Am E Am
                 - Am E Am`,
    },
    {
        id: 'mountain',
        title: 'Mountain King',
        composer: 'Grieg',
        level: 'Hard',
        hue: 38,
        speed: 4.6,
        lapBoost: 1.22,
        shift: 12,
        cs: 8,
        notes: `B3 C#4 D4 E4 F#4 D4 F#4:2 F4 C#4 F4:2 E4 C4 E4:2
                B3 C#4 D4 E4 F#4 D4 F#4 B4 A4 F#4 D4 F#4 A4:4
                B3 C#4 D4 E4 F#4 D4 F#4:2 F4 C#4 F4:2 E4 C4 E4:2
                B3 C#4 D4 E4 F#4 D4 F#4 B4 A4 F#4 D4 F#4 B4:4`,
        chords: `Bm F# Bm D
                 Bm F# Bm Bm`,
    },
];

const parseChord = (token) => {
    const m = /^([A-G])(#|b)?(m)?(7)?$/.exec(token);
    if (!m) return null;
    const root = noteToMidi(`${m[1]}${m[2] || ''}3`);
    const r = root > 55 ? root - 12 : root; // keep the left hand low
    const notes = [r - 12, r, r + (m[3] ? 3 : 4), r + 7];
    if (m[4]) notes.push(r + 10);
    return notes;
};

/** Small seeded random so a song's lanes are the same each time you play that loop. */
const rng = (seed) => {
    let s = seed >>> 0 || 1;
    return () => {
        s ^= s << 13;
        s ^= s >>> 17;
        s ^= s << 5;
        return ((s >>> 0) % 100000) / 100000;
    };
};

const hash = (str) => [...str].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7);

/** Notes and chord events of a song, before lanes are picked. Cached per song. */
const cache = new Map();
export const parseSong = (song) => {
    if (cache.has(song.id)) return cache.get(song.id);
    const shift = song.shift || 0;
    let row = 0;
    const notes = song.notes.trim().split(/\s+/).map((tok) => {
        const [names, d] = tok.split(':');
        const dur = d ? Number(d) : 1;
        const midis = names.split('+').map((n) => noteToMidi(n) + shift);
        const n = { row, dur, midis };
        row += dur;
        return n;
    });
    const length = row;
    const pick = song.pick || 0;
    const chordTokens = (song.chords || '').trim().split(/\s+/).filter(Boolean);
    chordTokens.forEach((tok, k) => {
        const at = pick + k * song.cs;
        const chord = tok === '-' || tok === '.' ? null : parseChord(tok);
        if (!chord) return;
        const target = notes.find((n) => n.row >= at - 1e-6 && n.row < at + song.cs - 1e-6);
        if (target && !target.chord) target.chord = chord;
    });
    const parsed = { notes, length };
    cache.set(song.id, parsed);
    return parsed;
};

/**
 * Tiles for one loop of a song: { row, dur, hold, h, lane, midis, chord, lap }.
 * Lanes follow the melody: going up tends to move right, going down moves left.
 */
export const buildLap = (song, lap) => {
    const { notes, length } = parseSong(song);
    const rand = rng(hash(song.id) + lap * 7919);
    let prev = Math.floor(rand() * 4);
    let prevPitch = notes[0]?.midis[0] ?? 60;
    return notes.map((n, i) => {
        const pitch = n.midis[0];
        const all = [0, 1, 2, 3].filter((l) => l !== prev);
        const pref = pitch > prevPitch ? all.filter((l) => l > prev) : pitch < prevPitch ? all.filter((l) => l < prev) : [];
        const pool = pref.length && rand() < 0.75 ? pref : all;
        const lane = pool[Math.floor(rand() * pool.length)];
        prev = lane;
        prevPitch = pitch;
        const hold = n.dur >= 2;
        return {
            id: `${lap}-${i}`,
            lap,
            index: i,
            row: n.row + lap * length,
            dur: n.dur,
            hold,
            h: hold ? n.dur : Math.min(1, n.dur),
            lane,
            midis: n.midis,
            chord: n.chord || null,
        };
    });
};
