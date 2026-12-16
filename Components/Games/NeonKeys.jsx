import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Crown, Flame, Heart, ListMusic, Maximize2, Minimize2, Pause, Play, RotateCcw, Skull, Star, Trophy, Volume2, VolumeX } from 'lucide-react';
import { SONGS, buildLap, parseSong } from '@/utils/neonKeysSongs';
import { playChord, playFx, playNote, setPianoMuted, unlockAudio } from '@/utils/pianoSynth';

/* ---------------------------------------------------------------------------
   Neon Keys: tap the falling tiles in order and the song plays itself under
   your fingers. Canvas-drawn so it stays smooth on phones; touch, mouse and
   keyboard (D F J K) all work, with multi-touch for hold tiles.
   ------------------------------------------------------------------------- */

const VISIBLE = 4; // rows on screen
const BASE = 0.8; // a tile is "on the beat" when its bottom is this many rows above the bottom edge
const KEYS = ['d', 'f', 'j', 'k'];
const BEST_KEY = 'neon-keys-best';
const PREFS_KEY = 'neon-keys-prefs';

const readJson = (key, fallback) => {
    try {
        return { ...fallback, ...JSON.parse(localStorage.getItem(key) || '{}') };
    } catch {
        return fallback;
    }
};
const writeJson = (key, value) => {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // private mode: progress just isn't kept
    }
};

const multFor = (combo) => (combo < 10 ? 1 : combo < 25 ? 2 : combo < 50 ? 3 : 4);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** Tiles shimmer a little around the song's colour, never far enough to look like a red miss. */
const tileHue = (hue, index) => (hue + Math.sin(index * 0.45) * 18 + 360) % 360;

const newRun = (song, hardcore) => {
    const { notes } = parseSong(song);
    return {
        song,
        hue: song.hue,
        count: notes.length,
        tiles: buildLap(song, 0),
        lapsBuilt: 1,
        next: 0,
        drawFrom: 0,
        scroll: 0,
        speed: song.speed,
        state: 'ready', // ready → run ⇄ paused/countdown → dying → over
        cd: 0,
        lives: hardcore ? 1 : 3,
        maxLives: hardcore ? 1 : 3,
        score: 0,
        combo: 0,
        maxCombo: 0,
        perfect: 0,
        great: 0,
        misses: 0,
        stars: 0,
        crowns: 0,
        holds: new Map(),
        parts: [],
        ripples: [],
        flashes: [],
        judge: null,
        banner: null,
        press: [0, 0, 0, 0],
        pulse: 0,
        shake: 0,
        dieT: 0,
        dieTile: null,
        dieFrom: 0,
    };
};

/* ------------------------------- drawing ------------------------------- */

const roundRect = (ctx, x, y, w, h, r) => {
    const rr = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
};

const draw = (ctx, g, W, H, now, showKeys) => {
    const rowH = H / VISIBLE;
    const laneW = W / 4;
    const hue = g.hue;
    ctx.save();
    if (g.shake > 0) ctx.translate((Math.random() - 0.5) * 10 * g.shake, (Math.random() - 0.5) * 6 * g.shake);

    // background
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, `hsl(${hue}, 45%, 6%)`);
    bg.addColorStop(1, 'hsl(248, 50%, 12%)');
    ctx.fillStyle = bg;
    ctx.fillRect(-20, -20, W + 40, H + 40);

    if (g.pulse > 0.01) {
        const glow = ctx.createRadialGradient(W / 2, H, 0, W / 2, H, H * 0.9);
        glow.addColorStop(0, `hsla(${hue}, 100%, 60%, ${0.32 * g.pulse})`);
        glow.addColorStop(1, 'hsla(0, 0%, 0%, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, W, H);
    }

    // moving floor lines
    const frac = g.scroll % 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let r = -1; r <= VISIBLE + 1; r += 1) {
        const y = H - (r - frac + BASE) * rowH;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
    }
    // lanes
    for (let l = 1; l < 4; l += 1) {
        ctx.fillStyle = 'rgba(255,255,255,0.07)';
        ctx.fillRect(l * laneW - 0.5, 0, 1, H);
    }
    for (let l = 0; l < 4; l += 1) {
        if (g.press[l] < 0.01) continue;
        const col = ctx.createLinearGradient(0, H, 0, H * 0.25);
        col.addColorStop(0, `hsla(${hue}, 100%, 65%, ${0.3 * g.press[l]})`);
        col.addColorStop(1, 'hsla(0,0%,0%,0)');
        ctx.fillStyle = col;
        ctx.fillRect(l * laneW, 0, laneW, H);
    }

    // beat line
    const beatY = H - BASE * rowH;
    const bl = ctx.createLinearGradient(0, 0, W, 0);
    bl.addColorStop(0, `hsla(${hue}, 100%, 70%, 0)`);
    bl.addColorStop(0.5, `hsla(${hue}, 100%, 70%, ${0.35 + g.pulse * 0.4})`);
    bl.addColorStop(1, `hsla(${hue}, 100%, 70%, 0)`);
    ctx.fillStyle = bl;
    ctx.fillRect(0, beatY - 1, W, 2);

    if (showKeys) {
        ctx.font = '600 13px ui-monospace, Menlo, Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        KEYS.forEach((k, l) => ctx.fillText(k.toUpperCase(), l * laneW + laneW / 2, H - 16));
    }

    // tiles
    const pad = Math.max(2, laneW * 0.035);
    const radius = Math.min(14, laneW * 0.12);
    for (let i = g.drawFrom; i < g.tiles.length; i += 1) {
        const t = g.tiles[i];
        const pos = t.row - g.scroll + BASE;
        if (pos > VISIBLE + 0.1) break;
        const done = (t.hit && !t.hold && now - t.hitT > 300) || (t.hit && t.hold && !t.holding && now - t.relT > 350);
        if (pos + t.h < -0.2 || (done && pos + t.h < 0)) {
            if (i === g.drawFrom && (t.hit || t.missed)) g.drawFrom += 1;
            continue;
        }
        const yB = H - pos * rowH;
        const hPx = t.h * rowH;
        const x = t.lane * laneW + pad;
        const w = laneW - pad * 2;
        const y = yB - hPx + pad;
        const h = hPx - pad * 2;
        const th = tileHue(hue, t.index);

        if (t.missed) {
            const blink = g.state === 'dying' ? (Math.floor(now / 140) % 2 ? 0.95 : 0.35) : Math.max(0, 1 - (now - t.missT) / 500);
            if (blink <= 0) continue;
            ctx.fillStyle = `rgba(255, 64, 96, ${blink})`;
            ctx.shadowColor = '#ff4060';
            ctx.shadowBlur = 20;
            roundRect(ctx, x, y, w, h, radius);
            ctx.fill();
            ctx.shadowBlur = 0;
            continue;
        }

        if (t.hold) {
            // body
            const alpha = t.hit && !t.holding ? Math.max(0, 1 - (now - t.relT) / 350) : 1;
            if (alpha <= 0) continue;
            ctx.globalAlpha = alpha;
            const body = ctx.createLinearGradient(0, y, 0, y + h);
            body.addColorStop(0, `hsla(${th + 40}, 80%, 45%, 0.25)`);
            body.addColorStop(1, `hsla(${th}, 90%, 50%, 0.55)`);
            ctx.fillStyle = body;
            roundRect(ctx, x, y, w, h, radius);
            ctx.fill();
            ctx.strokeStyle = `hsla(${th}, 100%, 70%, 0.9)`;
            ctx.lineWidth = 2;
            ctx.stroke();
            // rail
            ctx.fillStyle = `hsla(${th + 20}, 100%, 80%, 0.45)`;
            ctx.fillRect(x + w / 2 - 1.5, y + 10, 3, h - 20);
            // filled part while held
            const p = clamp(t.holdP || 0, 0, 1);
            if (p > 0) {
                const fh = Math.min(h, p * hPx);
                const fill = ctx.createLinearGradient(0, y + h - fh, 0, y + h);
                fill.addColorStop(0, `hsl(${th + 50}, 100%, 75%)`);
                fill.addColorStop(1, `hsl(${th}, 100%, 60%)`);
                ctx.fillStyle = fill;
                ctx.shadowColor = `hsl(${th}, 100%, 60%)`;
                ctx.shadowBlur = t.holding ? 24 : 0;
                roundRect(ctx, x, y + h - fh, w, fh, radius);
                ctx.fill();
                ctx.shadowBlur = 0;
            }
            // head
            if (!t.hit) {
                ctx.fillStyle = `hsl(${th}, 100%, 65%)`;
                ctx.shadowColor = `hsl(${th}, 100%, 60%)`;
                ctx.shadowBlur = 18;
                roundRect(ctx, x, y + h - Math.min(h, rowH * 0.55), w, Math.min(h, rowH * 0.55), radius);
                ctx.fill();
                ctx.shadowBlur = 0;
                ctx.fillStyle = 'rgba(255,255,255,0.9)';
                ctx.beginPath();
                ctx.arc(x + w / 2, y + h - Math.min(h, rowH * 0.55) / 2, Math.min(w, rowH) * 0.09, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.globalAlpha = 1;
            continue;
        }

        if (t.hit) {
            const k = (now - t.hitT) / 300;
            if (k >= 1) continue;
            const grow = 1 + k * 0.08;
            ctx.fillStyle = `hsla(${th}, 100%, 85%, ${0.55 * (1 - k)})`;
            roundRect(ctx, x + (w - w * grow) / 2, y + (h - h * grow) / 2, w * grow, h * grow, radius);
            ctx.fill();
            continue;
        }

        const grad = ctx.createLinearGradient(0, y, 0, y + h);
        grad.addColorStop(0, `hsl(${th + 45}, 100%, 66%)`);
        grad.addColorStop(1, `hsl(${th}, 100%, 52%)`);
        ctx.fillStyle = grad;
        ctx.shadowColor = `hsl(${th}, 100%, 60%)`;
        ctx.shadowBlur = 18;
        roundRect(ctx, x, y, w, h, radius);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        roundRect(ctx, x + 6, y + 4, w - 12, Math.min(3, h / 4), 2);
        ctx.fill();

        if (i === 0 && g.state === 'ready') {
            const s = 1 + Math.sin(now / 220) * 0.06;
            ctx.save();
            ctx.translate(x + w / 2, y + h / 2);
            ctx.scale(s, s);
            ctx.fillStyle = '#fff';
            ctx.font = `800 ${Math.round(Math.min(w * 0.22, 20))}px Outfit, system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('START', 0, 0);
            ctx.restore();
        }
    }

    // wrong-tap flashes
    g.flashes = g.flashes.filter((f) => now - f.t0 < 500);
    g.flashes.forEach((f) => {
        const a = (Math.floor((now - f.t0) / 100) % 2 ? 0.25 : 0.7) * (1 - (now - f.t0) / 500);
        ctx.fillStyle = `rgba(255, 64, 96, ${a})`;
        const yC = H - f.pos * rowH;
        roundRect(ctx, f.lane * laneW + pad, yC - rowH / 2 + pad, laneW - pad * 2, rowH - pad * 2, radius);
        ctx.fill();
    });

    // ripples and sparks
    g.ripples = g.ripples.filter((r) => now - r.t0 < 450);
    g.ripples.forEach((r) => {
        const k = (now - r.t0) / 450;
        ctx.strokeStyle = `hsla(${r.hue}, 100%, 75%, ${1 - k})`;
        ctx.lineWidth = 3 * (1 - k) + 0.5;
        ctx.beginPath();
        ctx.arc(r.x, r.y, laneW * (0.2 + k * 0.7), 0, Math.PI * 2);
        ctx.stroke();
    });
    ctx.globalCompositeOperation = 'lighter';
    g.parts.forEach((p) => {
        const a = p.life / p.max;
        ctx.fillStyle = `hsla(${p.hue}, 100%, ${60 + 30 * a}%, ${a})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.4 + a * 0.6), 0, Math.PI * 2);
        ctx.fill();
    });
    ctx.globalCompositeOperation = 'source-over';

    // judgement text
    if (g.judge) {
        const k = (now - g.judge.t0) / 650;
        if (k < 1) {
            const pop = k < 0.15 ? 0.7 + (k / 0.15) * 0.45 : 1.15 - Math.min(0.15, (k - 0.15) * 0.5);
            ctx.save();
            ctx.globalAlpha = k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1;
            ctx.translate(W / 2, H * 0.3 - k * 12);
            ctx.scale(pop, pop);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = `900 ${Math.round(Math.min(W * 0.1, 40))}px Outfit, system-ui, sans-serif`;
            ctx.shadowColor = g.judge.color;
            ctx.shadowBlur = 22;
            ctx.fillStyle = g.judge.color;
            ctx.fillText(g.judge.text, 0, 0);
            ctx.shadowBlur = 0;
            if (g.judge.sub) {
                ctx.font = `700 ${Math.round(Math.min(W * 0.045, 17))}px Outfit, system-ui, sans-serif`;
                ctx.fillStyle = 'rgba(255,255,255,0.85)';
                ctx.fillText(g.judge.sub, 0, Math.min(W * 0.1, 40) * 0.8);
            }
            ctx.restore();
        }
    }
    if (g.banner) {
        const k = (now - g.banner.t0) / 2200;
        if (k < 1) {
            ctx.save();
            ctx.globalAlpha = k < 0.1 ? k / 0.1 : k > 0.75 ? (1 - k) / 0.25 : 1;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = 'rgba(5, 8, 20, 0.55)';
            ctx.fillRect(0, H * 0.45 - 34, W, 68);
            ctx.font = `900 ${Math.round(Math.min(W * 0.075, 30))}px Outfit, system-ui, sans-serif`;
            ctx.fillStyle = '#ffd166';
            ctx.shadowColor = '#ffb703';
            ctx.shadowBlur = 20;
            ctx.fillText(g.banner.text, W / 2, H * 0.45 - 6);
            ctx.shadowBlur = 0;
            ctx.font = `600 ${Math.round(Math.min(W * 0.038, 14))}px Outfit, system-ui, sans-serif`;
            ctx.fillStyle = 'rgba(255,255,255,0.8)';
            ctx.fillText(g.banner.sub, W / 2, H * 0.45 + 20);
            ctx.restore();
        } else g.banner = null;
    }
    ctx.restore();
};

/* ------------------------------ component ------------------------------ */

const Stars = ({ n, crowns = 0, size = 'sm' }) => (
    <span className={`nkStars ${size}`} aria-label={`${n} of 3 stars${crowns ? `, ${crowns} crowns` : ''}`}>
        {[0, 1, 2].map((i) => (
            <Star key={i} className={i < n ? 'on' : ''} aria-hidden="true" />
        ))}
        {crowns > 0 && (
            <span className="crowns">
                <Crown aria-hidden="true" />
                {crowns > 1 && `×${crowns}`}
            </span>
        )}
    </span>
);

const LEVEL_CLASS = { Easy: 'easy', Medium: 'medium', Hard: 'hard' };

const NeonKeys = () => {
    const [screen, setScreen] = useState('menu');
    const [prefs, setPrefs] = useState({ sound: true, hardcore: false });
    const [best, setBest] = useState({});
    const [hud, setHud] = useState(null);
    const [result, setResult] = useState(null);
    const [full, setFull] = useState(false);
    const [canFull, setCanFull] = useState(false);
    const [touchUi, setTouchUi] = useState(false);

    const gRef = useRef(null);
    const canvasRef = useRef(null);
    const playRef = useRef(null);
    const cardRef = useRef(null);
    const sizeRef = useRef({ W: 0, H: 0 });

    useEffect(() => {
        const p = readJson(PREFS_KEY, { sound: true, hardcore: false });
        setPrefs({ sound: p.sound !== false, hardcore: Boolean(p.hardcore) });
        setBest(readJson(BEST_KEY, {}));
        setCanFull(Boolean(document.documentElement.requestFullscreen));
        setTouchUi(window.matchMedia('(hover: none)').matches);
        const onFs = () => setFull(Boolean(document.fullscreenElement));
        document.addEventListener('fullscreenchange', onFs);
        return () => document.removeEventListener('fullscreenchange', onFs);
    }, []);

    useEffect(() => {
        setPianoMuted(!prefs.sound);
    }, [prefs.sound]);

    const setPref = (patch) => {
        setPrefs((p) => {
            const next = { ...p, ...patch };
            writeJson(PREFS_KEY, next);
            return next;
        });
    };

    const syncHud = useCallback(() => {
        const g = gRef.current;
        if (!g) return;
        const cur = g.tiles[Math.min(g.next, g.tiles.length - 1)];
        const lap = cur ? cur.lap : 0;
        const doneInLap = g.next >= g.tiles.length ? g.count : cur.index;
        setHud({
            score: g.score,
            combo: g.combo,
            lives: g.lives,
            maxLives: g.maxLives,
            progress: doneInLap / g.count,
            lap,
            stars: g.stars,
            crowns: g.crowns,
            state: g.state,
            cd: Math.ceil(g.cd),
            mult: multFor(g.combo),
        });
    }, []);

    /* ---------- game events ---------- */
    const spark = (g, x, y, hue, n = 14) => {
        for (let i = 0; i < n; i += 1) {
            const a = Math.random() * Math.PI * 2;
            const s = 80 + Math.random() * 260;
            g.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 120, life: 0.5, max: 0.5, hue: hue + Math.random() * 40, size: 2 + Math.random() * 3 });
        }
        if (g.parts.length > 220) g.parts.splice(0, g.parts.length - 220);
    };

    const tileCenter = (g, t) => {
        const { W, H } = sizeRef.current;
        const rowH = H / VISIBLE;
        const pos = t.row - g.scroll + BASE;
        return { x: t.lane * (W / 4) + W / 8, y: H - pos * rowH - (Math.min(t.h, 1) * rowH) / 2 };
    };

    const finish = useCallback(() => {
        const g = gRef.current;
        if (!g) return;
        g.state = 'over';
        const id = g.song.id;
        const saved = readJson(BEST_KEY, {});
        const prev = saved[id] || { score: 0, stars: 0, crowns: 0 };
        const rec = { score: Math.max(prev.score, g.score), stars: Math.max(prev.stars, g.stars), crowns: Math.max(prev.crowns || 0, g.crowns) };
        const next = { ...saved, [id]: rec };
        writeJson(BEST_KEY, next);
        setBest(next);
        const total = g.perfect + g.great + g.misses;
        setResult({
            song: g.song,
            score: g.score,
            best: rec.score,
            newBest: g.score > prev.score && g.score > 0,
            stars: g.stars,
            crowns: g.crowns,
            perfect: g.perfect,
            great: g.great,
            misses: g.misses,
            maxCombo: g.maxCombo,
            accuracy: total ? Math.round(((g.perfect + g.great * 0.6) / total) * 100) : 0,
        });
        if (g.stars >= 3) playFx('win');
        else playFx('over');
        setScreen('result');
    }, []);

    const stopHolds = (g) => {
        g.holds.forEach((h) => {
            h.handle.stop();
            h.tile.holding = false;
            h.tile.relT = performance.now();
        });
        g.holds.clear();
    };

    const loseLife = useCallback((g, tile) => {
        g.combo = 0;
        g.lives -= 1;
        g.shake = 1;
        g.misses += 1;
        g.judge = { text: 'MISS', color: '#ff4f6d', t0: performance.now() };
        playFx('miss');
        if (navigator.vibrate) navigator.vibrate(60);
        if (g.lives <= 0) {
            g.state = 'dying';
            g.dieT = 0;
            g.dieTile = tile;
            g.dieFrom = g.scroll;
            stopHolds(g);
        }
    }, []);

    const endHold = useCallback((g, hold, complete) => {
        const t = hold.tile;
        hold.handle.stop();
        t.holding = false;
        t.relT = performance.now();
        const p = clamp(t.holdP || 0, 0, 1);
        const bonus = Math.round(p * t.dur * 40 * hold.mult);
        g.score += bonus;
        if (complete) {
            const c = tileCenter(g, t);
            spark(g, c.x, sizeRef.current.H - BASE * (sizeRef.current.H / VISIBLE), g.hue, 22);
            g.judge = { text: 'HOLD!', sub: `+${bonus}`, color: '#7cf8ff', t0: performance.now() };
        }
    }, []);

    const awardProgress = useCallback((g, t) => {
        const now = performance.now();
        if (t.lap === 0) {
            const doneCount = t.index + 1;
            const stars = doneCount >= g.count ? 3 : doneCount >= Math.ceil((g.count * 2) / 3) ? 2 : doneCount >= Math.ceil(g.count / 3) ? 1 : 0;
            if (stars > g.stars) {
                g.stars = stars;
                playFx('star');
                if (stars === 3) g.banner = { text: 'SONG COMPLETE', sub: 'Keep going for crowns. It gets faster!', t0: now };
                else g.judge = { text: '★'.repeat(stars), color: '#ffd166', t0: now };
            }
        } else if (t.index === g.count - 1) {
            g.crowns = t.lap;
            playFx('star');
            g.banner = { text: `CROWN ${t.lap}`, sub: `Speed up! Loop ${t.lap + 1} starts now`, t0: now };
        }
    }, []);

    const hit = useCallback((g, t, pointerId, perfect) => {
        const now = performance.now();
        t.hit = true;
        t.hitT = now;
        g.next += 1;
        if (g.state === 'ready') g.state = 'run';
        g.combo += 1;
        g.maxCombo = Math.max(g.maxCombo, g.combo);
        const mult = multFor(g.combo);
        g.score += (perfect ? 100 : 60) * mult;
        if (perfect) g.perfect += 1;
        else g.great += 1;

        const vel = perfect ? 0.9 : 0.75;
        if (t.hold) {
            const handle = playNote(t.midis[0], { vel, hold: true });
            t.midis.slice(1).forEach((m) => playNote(m, { vel: vel * 0.8 }));
            t.holding = true;
            t.holdP = 0;
            const prevHold = g.holds.get(pointerId);
            if (prevHold) endHold(g, prevHold, false);
            g.holds.set(pointerId, { tile: t, handle, mult });
        } else {
            t.midis.forEach((m) => playNote(m, { vel }));
        }
        if (t.chord) playChord(t.chord, { vel: 0.38 });

        const c = tileCenter(g, t);
        spark(g, c.x, c.y, tileHue(g.hue, t.index));
        g.ripples.push({ x: c.x, y: c.y, t0: now, hue: tileHue(g.hue, t.index) });
        if (g.ripples.length > 12) g.ripples.shift();
        g.press[t.lane] = 1;
        g.pulse = 1;
        const sub = g.combo >= 5 ? `${g.combo} combo${mult > 1 ? ` · ×${mult}` : ''}` : '';
        g.judge = perfect ? { text: 'PERFECT', sub, color: '#7cf8ff', t0: now } : { text: 'GREAT', sub, color: '#b69cff', t0: now };

        awardProgress(g, t);
        if (g.next > g.tiles.length - 40) {
            g.tiles = g.tiles.concat(buildLap(g.song, g.lapsBuilt));
            g.lapsBuilt += 1;
        }
    }, [awardProgress, endHold]);

    /** A press in `lane`; `pos` is the height of the tap in rows (null from the keyboard). */
    const press = useCallback((lane, pos, pointerId) => {
        const g = gRef.current;
        if (!g || (g.state !== 'ready' && g.state !== 'run')) return;
        unlockAudio();
        g.press[lane] = Math.max(g.press[lane], 0.6);
        const t = g.tiles[g.next];
        if (!t) return;
        const tpos = t.row - g.scroll + BASE;
        if (t.lane === lane && tpos < VISIBLE - 0.05) {
            hit(g, t, pointerId, tpos <= 0.95);
            syncHud();
            return;
        }
        if (g.state === 'ready') return;
        if (pos == null) {
            if (tpos >= VISIBLE - 0.05) return;
        } else {
            for (let i = Math.max(0, g.next - 6); i < Math.min(g.tiles.length, g.next + 8); i += 1) {
                const o = g.tiles[i];
                const op = o.row - g.scroll + BASE;
                if (o.lane === lane && pos >= op - 0.15 && pos <= op + o.h + 0.15) return; // tapped a tile, just not the next one
            }
        }
        g.flashes.push({ lane, pos: pos == null ? BASE + 0.5 : pos, t0: performance.now() });
        loseLife(g, null);
        syncHud();
    }, [hit, loseLife, syncHud]);

    const release = useCallback((pointerId) => {
        const g = gRef.current;
        if (!g) return;
        const h = g.holds.get(pointerId);
        if (!h) return;
        g.holds.delete(pointerId);
        endHold(g, h, false);
        syncHud();
    }, [endHold, syncHud]);

    const pause = useCallback(() => {
        const g = gRef.current;
        if (!g || g.state !== 'run') return;
        stopHolds(g);
        g.state = 'paused';
        syncHud();
    }, [syncHud]);

    const resume = () => {
        const g = gRef.current;
        if (!g || g.state !== 'paused') return;
        unlockAudio();
        g.state = 'countdown';
        g.cd = 3;
        syncHud();
    };

    /* ---------- the loop ---------- */
    useEffect(() => {
        if (screen !== 'play') return undefined;
        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        let raf = 0;
        let last = performance.now();
        let lastCd = 0;

        const resize = () => {
            const rect = canvas.getBoundingClientRect();
            const dpr = Math.min(2, window.devicePixelRatio || 1);
            canvas.width = Math.round(rect.width * dpr);
            canvas.height = Math.round(rect.height * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            sizeRef.current = { W: rect.width, H: rect.height };
        };
        resize();
        const ro = new ResizeObserver(resize);
        ro.observe(canvas);

        const frame = (now) => {
            const g = gRef.current;
            const dt = Math.min(0.05, (now - last) / 1000);
            last = now;
            if (g) {
                if (g.state === 'run') {
                    const cur = g.tiles[Math.min(g.next, g.tiles.length - 1)];
                    const lapProgress = cur ? cur.index / g.count : 0;
                    const target = g.song.speed * g.song.lapBoost ** (cur ? cur.lap : 0) * (1 + 0.1 * lapProgress);
                    g.speed += (target - g.speed) * Math.min(1, dt * 1.5);
                    g.scroll += g.speed * dt;
                    // holds fill up as the tile slides past the beat line
                    g.holds.forEach((h, id) => {
                        const t = h.tile;
                        t.holdP = clamp((g.scroll - t.row) / t.dur, 0, 1);
                        if (Math.random() < 0.5) {
                            const { W, H } = sizeRef.current;
                            spark(g, t.lane * (W / 4) + W / 8 + (Math.random() - 0.5) * (W / 8), H - BASE * (H / VISIBLE), g.hue, 1);
                        }
                        if (t.holdP >= 1) {
                            g.holds.delete(id);
                            endHold(g, h, true);
                            syncHud();
                        }
                    });
                    // tiles that slipped past
                    let t = g.tiles[g.next];
                    while (t && g.state === 'run') {
                        const pos = t.row - g.scroll + BASE;
                        if (pos >= -Math.min(t.h, 1) * 0.6) break;
                        t.missed = true;
                        t.missT = now;
                        g.next += 1;
                        loseLife(g, t);
                        syncHud();
                        t = g.tiles[g.next];
                    }
                } else if (g.state === 'countdown') {
                    g.cd -= dt * 2;
                    if (Math.ceil(g.cd) !== lastCd) {
                        lastCd = Math.ceil(g.cd);
                        syncHud();
                    }
                    if (g.cd <= 0) {
                        g.state = g.next === 0 ? 'ready' : 'run';
                        syncHud();
                    }
                } else if (g.state === 'dying') {
                    g.dieT += dt;
                    if (g.dieTile) {
                        // roll back so the tile you missed is in view
                        const to = g.dieTile.row + BASE - 1.4;
                        const k = Math.min(1, g.dieT / 0.45);
                        g.scroll = g.dieFrom + (to - g.dieFrom) * (1 - (1 - k) ** 3);
                        if (to < g.dieFrom) g.drawFrom = Math.min(g.drawFrom, g.tiles.indexOf(g.dieTile));
                    }
                    if (g.dieT > 1.5) finish();
                }
                g.parts.forEach((p) => {
                    p.life -= dt;
                    p.x += p.vx * dt;
                    p.y += p.vy * dt;
                    p.vy += 600 * dt;
                });
                g.parts = g.parts.filter((p) => p.life > 0);
                g.press = g.press.map((v) => Math.max(0, v - dt * 4));
                g.pulse = Math.max(0, g.pulse - dt * 3);
                g.shake = Math.max(0, g.shake - dt * 3);
                draw(ctx, g, sizeRef.current.W, sizeRef.current.H, now, !touchUi);
            }
            raf = requestAnimationFrame(frame);
        };
        raf = requestAnimationFrame(frame);

        const keyLane = (e) => KEYS.indexOf(e.key.toLowerCase());
        const onKeyDown = (e) => {
            if (e.target instanceof HTMLElement && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
            const g = gRef.current;
            if (e.key === 'Escape' || e.key === ' ') {
                if (g?.state === 'run') {
                    e.preventDefault();
                    pause();
                } else if (g?.state === 'paused' && e.key === ' ') {
                    e.preventDefault();
                    resume();
                }
                return;
            }
            const lane = keyLane(e);
            if (lane < 0 || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
            e.preventDefault();
            press(lane, null, `key-${lane}`);
        };
        const onKeyUp = (e) => {
            const lane = keyLane(e);
            if (lane >= 0) release(`key-${lane}`);
        };
        const onHide = () => {
            if (document.hidden) pause();
        };
        // only pause if focus really went elsewhere (some browsers fire stray blurs)
        let blurTimer = 0;
        const onBlur = () => {
            clearTimeout(blurTimer);
            blurTimer = setTimeout(() => {
                if (!document.hasFocus()) pause();
            }, 200);
        };
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('keyup', onKeyUp);
        window.addEventListener('blur', onBlur);
        document.addEventListener('visibilitychange', onHide);

        return () => {
            cancelAnimationFrame(raf);
            ro.disconnect();
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('keyup', onKeyUp);
            window.removeEventListener('blur', onBlur);
            clearTimeout(blurTimer);
            document.removeEventListener('visibilitychange', onHide);
            if (gRef.current) stopHolds(gRef.current);
        };
        // resume is recreated each render but only reads refs
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [screen, touchUi, press, release, pause, finish, loseLife, endHold, syncHud]);

    /* ---------- pointer input ---------- */
    const onPointerDown = (e) => {
        e.preventDefault();
        const rect = e.currentTarget.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const lane = clamp(Math.floor((x / rect.width) * 4), 0, 3);
        const pos = (rect.height - y) / (rect.height / VISIBLE);
        try {
            e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
            // not capturable (synthetic event); release still arrives on the canvas
        }
        press(lane, pos, e.pointerId);
    };
    const onPointerUp = (e) => release(e.pointerId);

    /* ---------- screens ---------- */
    const startSong = (song) => {
        unlockAudio();
        gRef.current = newRun(song, prefs.hardcore);
        setResult(null);
        setScreen('play');
        syncHud();
        setPref({ last: song.id });
        requestAnimationFrame(() => {
            const el = playRef.current;
            if (!el || document.fullscreenElement) return;
            const r = el.getBoundingClientRect();
            if (r.top < 70 || r.bottom > window.innerHeight) window.scrollTo({ top: window.scrollY + r.top - Math.max(70, (window.innerHeight - r.height) / 2), behavior: 'smooth' });
        });
    };

    const toSongs = () => {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        if (gRef.current) stopHolds(gRef.current);
        gRef.current = null;
        setScreen('menu');
        requestAnimationFrame(() => cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    };

    const toggleFull = () => {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        else playRef.current?.requestFullscreen?.().catch(() => {});
    };

    if (screen === 'menu') {
        return (
            <div className="gameCard neonKeys" ref={cardRef}>
                <div className="nkHero">
                    <div className="nkRain" aria-hidden="true">
                        {[0, 1, 2, 3].map((l) => (
                            <span key={l} className={`lane l${l}`}>
                                <i />
                                <i />
                            </span>
                        ))}
                    </div>
                    <div className="nkHeroText">
                        <span className="nkEyebrow">Rhythm · Piano</span>
                        <h2 className="nkLogo">
                            NEON<span>KEYS</span>
                        </h2>
                        <p>Tap the glowing tiles in order and play the melody yourself. Hold the long ones. Don’t let any slip past.</p>
                        <div className="nkHow">
                            <span><b>Tap</b> or click tiles</span>
                            <span><kbd>D</kbd><kbd>F</kbd><kbd>J</kbd><kbd>K</kbd> on a keyboard</span>
                            <span><b>Hold</b> long tiles</span>
                        </div>
                    </div>
                </div>

                <div className="nkToggles">
                    <button type="button" className={`nkToggle ${prefs.sound ? 'on' : ''}`} onClick={() => setPref({ sound: !prefs.sound })} aria-pressed={prefs.sound}>
                        {prefs.sound ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />} Sound {prefs.sound ? 'on' : 'off'}
                    </button>
                    <button type="button" className={`nkToggle danger ${prefs.hardcore ? 'on' : ''}`} onClick={() => setPref({ hardcore: !prefs.hardcore })} aria-pressed={prefs.hardcore}>
                        {prefs.hardcore ? <Skull aria-hidden="true" /> : <Heart aria-hidden="true" />} {prefs.hardcore ? 'Hardcore: 1 life' : '3 lives'}
                    </button>
                </div>

                <div className="nkSongs">
                    {SONGS.map((s, i) => {
                        const b = best[s.id];
                        return (
                            <button key={s.id} type="button" className="nkSong" style={{ '--h': s.hue, '--d': `${i * 60}ms` }} onClick={() => startSong(s)}>
                                <span className="eq" aria-hidden="true">
                                    <i />
                                    <i />
                                    <i />
                                    <i />
                                </span>
                                <span className="info">
                                    <span className="title">{s.title}</span>
                                    <span className="composer">{s.composer}</span>
                                </span>
                                <span className={`level ${LEVEL_CLASS[s.level]}`}>{s.level}</span>
                                <span className="meta">
                                    <Stars n={b?.stars || 0} crowns={b?.crowns || 0} />
                                    <span className="best">{b?.score ? b.score.toLocaleString() : '—'}</span>
                                </span>
                                <span className="go" aria-hidden="true">
                                    <Play />
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>
        );
    }

    if (screen === 'result' && result) {
        const r = result;
        return (
            <div className="gameCard neonKeys" ref={cardRef}>
                <div className="nkResult" style={{ '--h': r.song.hue }}>
                    <span className="nkEyebrow">{r.song.title} · {r.song.composer}</span>
                    <h2 className={`headline ${r.stars >= 3 ? 'win' : ''}`}>{r.stars >= 3 ? (r.crowns ? 'LEGENDARY' : 'SONG CLEARED') : r.stars > 0 ? 'NICE RUN' : 'TRY AGAIN'}</h2>
                    <Stars n={r.stars} crowns={r.crowns} size="lg" />
                    <div className="score">
                        <span className="num">{r.score.toLocaleString()}</span>
                        {r.newBest ? (
                            <span className="badge"><Trophy aria-hidden="true" /> New best!</span>
                        ) : (
                            <span className="sub">Best {r.best.toLocaleString()}</span>
                        )}
                    </div>
                    <div className="stats">
                        <div><b>{r.perfect}</b><span>Perfect</span></div>
                        <div><b>{r.great}</b><span>Great</span></div>
                        <div><b>{r.misses}</b><span>Miss</span></div>
                        <div><b>{r.maxCombo}</b><span>Max combo</span></div>
                        <div><b>{r.accuracy}%</b><span>Accuracy</span></div>
                    </div>
                    <div className="actions">
                        <button type="button" className="nkBtn primary" onClick={() => startSong(r.song)}>
                            <RotateCcw aria-hidden="true" /> Play again
                        </button>
                        <button type="button" className="nkBtn" onClick={toSongs}>
                            <ListMusic aria-hidden="true" /> Songs
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    const g = gRef.current;
    const song = g?.song || SONGS[0];
    const h = hud || {};
    return (
        <div className="gameCard neonKeys playing" ref={cardRef}>
            <div className={`nkPlay ${full ? 'full' : ''}`} ref={playRef} style={{ '--h': song.hue }}>
                <div className="nkStage">
                    <canvas
                        ref={canvasRef}
                        className="nkCanvas"
                        onPointerDown={onPointerDown}
                        onPointerUp={onPointerUp}
                        onPointerCancel={onPointerUp}
                        onContextMenu={(e) => e.preventDefault()}
                        aria-label={`${song.title}: tap the tiles in order`}
                    />
                    <div className="nkHud">
                        <div className="row">
                            <div className="lives" aria-label={`${h.lives} lives left`}>
                                {Array.from({ length: h.maxLives || 3 }, (_, i) => (
                                    <Heart key={i} className={i < h.lives ? 'on' : ''} aria-hidden="true" />
                                ))}
                            </div>
                            <div className="scoreBox">
                                <span className="num">{(h.score || 0).toLocaleString()}</span>
                                {h.combo >= 5 && (
                                    <span className="combo">
                                        <Flame aria-hidden="true" /> {h.combo}
                                        {h.mult > 1 && <em>×{h.mult}</em>}
                                    </span>
                                )}
                            </div>
                            <div className="btns">
                                {canFull && (
                                    <button type="button" className="nkIcon" onClick={toggleFull} aria-label={full ? 'Exit full screen' : 'Full screen'}>
                                        {full ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
                                    </button>
                                )}
                                <button type="button" className="nkIcon" onClick={pause} disabled={h.state !== 'run'} aria-label="Pause">
                                    <Pause aria-hidden="true" />
                                </button>
                            </div>
                        </div>
                        <div className="progress" aria-hidden="true">
                            <span className="fill" style={{ width: `${(h.progress || 0) * 100}%` }} />
                            {h.lap === 0 ? (
                                [1, 2, 3].map((n) => (
                                    <Star key={n} className={`tick ${h.stars >= n ? 'on' : ''}`} style={{ left: `${(n / 3) * 100}%` }} />
                                ))
                            ) : (
                                <Crown className="tick on" style={{ left: '100%' }} />
                            )}
                        </div>
                        {h.lap > 0 && <span className="lapTag">Loop {h.lap + 1} · {h.crowns} <Crown aria-hidden="true" /></span>}
                    </div>

                    {h.state === 'ready' && (
                        <div className="nkHint" aria-live="polite">
                            <span className="title">{song.title}</span>
                            <span>Tap <b>START</b> to begin</span>
                        </div>
                    )}
                    {(h.state === 'paused' || h.state === 'countdown') && (
                        <div className="nkOverlay">
                            {h.state === 'countdown' ? (
                                <span className="cd" key={h.cd}>{h.cd}</span>
                            ) : (
                                <div className="pauseBox">
                                    <span className="title">Paused</span>
                                    <button type="button" className="nkBtn primary" onClick={resume}>
                                        <Play aria-hidden="true" /> Resume
                                    </button>
                                    <button type="button" className="nkBtn" onClick={() => startSong(song)}>
                                        <RotateCcw aria-hidden="true" /> Restart
                                    </button>
                                    <button type="button" className="nkBtn ghost" onClick={toSongs}>
                                        <ListMusic aria-hidden="true" /> Songs
                                    </button>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default NeonKeys;
