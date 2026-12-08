import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Crown, FastForward, Pause, Play, Plus, RotateCcw, Settings2, Shuffle, Skull, Swords, Trash2, Trophy, Upload, Users,
} from 'lucide-react';

/* ============================================================================
   Battle Arena: a physics / collision battle simulator.
   Fighters are balls (with a flag, emoji, picture or initials) that bounce,
   collide and fight it out in one of three modes.
   ========================================================================== */

const L = 600; // logical canvas size (square)
const C = L / 2; // arena centre
const BASE_R = 270; // arena radius / half-width at the start
const STEP = 1 / 120; // fixed physics step
const SETUP_KEY = 'battle-arena-setup';
const WINS_KEY = 'battle-arena-wins';
const MAX_FIGHTERS = 40;

const COUNTRIES = [
    ['ar', 'Argentina'], ['au', 'Australia'], ['at', 'Austria'], ['bd', 'Bangladesh'], ['be', 'Belgium'],
    ['br', 'Brazil'], ['ca', 'Canada'], ['cl', 'Chile'], ['cn', 'China'], ['co', 'Colombia'],
    ['hr', 'Croatia'], ['cz', 'Czechia'], ['dk', 'Denmark'], ['eg', 'Egypt'], ['fi', 'Finland'],
    ['fr', 'France'], ['de', 'Germany'], ['gh', 'Ghana'], ['gr', 'Greece'], ['hu', 'Hungary'],
    ['in', 'India'], ['id', 'Indonesia'], ['ir', 'Iran'], ['ie', 'Ireland'], ['il', 'Israel'],
    ['it', 'Italy'], ['jm', 'Jamaica'], ['jp', 'Japan'], ['ke', 'Kenya'], ['kr', 'South Korea'],
    ['my', 'Malaysia'], ['mx', 'Mexico'], ['ma', 'Morocco'], ['np', 'Nepal'], ['nl', 'Netherlands'],
    ['nz', 'New Zealand'], ['ng', 'Nigeria'], ['no', 'Norway'], ['pk', 'Pakistan'], ['pe', 'Peru'],
    ['ph', 'Philippines'], ['pl', 'Poland'], ['pt', 'Portugal'], ['qa', 'Qatar'], ['ro', 'Romania'],
    ['ru', 'Russia'], ['sa', 'Saudi Arabia'], ['sg', 'Singapore'], ['za', 'South Africa'], ['es', 'Spain'],
    ['lk', 'Sri Lanka'], ['se', 'Sweden'], ['ch', 'Switzerland'], ['th', 'Thailand'], ['tr', 'Türkiye'],
    ['ua', 'Ukraine'], ['ae', 'UAE'], ['gb', 'United Kingdom'], ['us', 'United States'], ['vn', 'Vietnam'],
];
const COUNTRY_NAME = Object.fromEntries(COUNTRIES);

const EMOJIS = ['🔥', '⚡', '🐉', '🦁', '🐯', '🦈', '🐺', '🦅', '🤖', '👾', '💀', '👑', '🚀', '🌪️', '❄️', '🍕', '🐙', '🦄', '🐸', '🎃', '⚽', '🏀', '💎', '🌵'];
const EMOJI_NAMES = ['Blaze', 'Volt', 'Drake', 'Leo', 'Stripes', 'Jaws', 'Howler', 'Talon', 'Robo', 'Glitch', 'Bones', 'King', 'Rocket', 'Twister', 'Frost', 'Pepperoni', 'Inky', 'Sparkle', 'Hopper', 'Pumpkin', 'Striker', 'Dunk', 'Gem', 'Prickles'];
const COLORS = ['#29a587', '#00a6de', '#e5484d', '#e0a100', '#a855f7', '#f07b2c', '#ec4899', '#6aa531', '#14b8a6', '#6366f1', '#f43f5e', '#84cc16', '#0ea5e9', '#d946ef', '#facc15', '#8f9bab'];

const MODES = {
    battle: {
        label: 'Battle',
        Icon: Swords,
        blurb: 'Every collision does damage based on how hard it hits. Last fighter with HP left wins.',
    },
    ring: {
        label: 'Ring Escape',
        Icon: RotateCcw,
        blurb: 'Everyone bounces inside a spinning ring with a gap. Slip through the gap and you’re out (or, if you flip the rule, the first one out wins).',
    },
    sumo: {
        label: 'Sumo',
        Icon: Users,
        blurb: 'Fighters charge each other on a shrinking platform. Get shoved off the edge and you’re out.',
    },
};

const DEFAULT_OPTIONS = {
    mode: 'battle',
    arena: 'circle', // circle | square (battle mode)
    ringRule: 'last', // last inside wins | first out wins
    speed: 1,
    size: 1,
    bounce: 1,
    hp: 100,
    damage: 1,
    spin: 1,
    gap: 1,
    gravity: false,
    powerups: true,
    hazards: true,
    randomStats: false,
    trails: true,
    names: true,
    hpRings: true,
    sound: true,
    slowmo: true,
};

const POWERUPS = {
    heal: { label: '+HP', color: '#29a587', modes: ['battle'] },
    speed: { label: '⚡', color: '#e0a100', modes: ['battle', 'ring', 'sumo'] },
    shield: { label: '🛡', color: '#00a6de', modes: ['battle', 'ring', 'sumo'] },
    grow: { label: '⬆', color: '#a855f7', modes: ['battle', 'ring', 'sumo'] },
    bomb: { label: '💥', color: '#e5484d', modes: ['battle', 'sumo'] },
};

let idSeq = 0;
const uid = () => `f${Date.now().toString(36)}${(idSeq += 1)}`;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const flagUrl = (code, w = 80) => `https://flagcdn.com/w${w}/${code}.png`;
const initialsOf = (name) => (name || '?').trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?';

const makeCountry = (code, i) => ({ id: uid(), name: COUNTRY_NAME[code], color: COLORS[i % COLORS.length], kind: 'flag', flag: code, emoji: '🔥', image: '' });
const makeEmoji = (i) => {
    const k = Math.floor(Math.random() * EMOJIS.length);
    return { id: uid(), name: EMOJI_NAMES[k], color: COLORS[(i + 3) % COLORS.length], kind: 'emoji', flag: 'in', emoji: EMOJIS[k], image: '' };
};
const DEFAULT_FIGHTERS = () => ['in', 'us', 'jp', 'br', 'de', 'gb', 'fr', 'au'].map(makeCountry);

const readJSON = (key, fallback) => {
    try {
        const raw = window.localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
    } catch {
        return fallback;
    }
};
const writeJSON = (key, value) => {
    try {
        window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // storage full or blocked: the setup simply isn't remembered
    }
};

/** Crops an uploaded picture to a small square so it is cheap to draw and to remember. */
const shrinkImage = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
        const img = new Image();
        img.onerror = reject;
        img.onload = () => {
            const size = 96;
            const c = document.createElement('canvas');
            c.width = size;
            c.height = size;
            const s = Math.min(img.width, img.height);
            c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
            resolve(c.toDataURL('image/jpeg', 0.85));
        };
        img.src = reader.result;
    };
    reader.readAsDataURL(file);
});

/* ------------------------------ sound ------------------------------ */

const makeSound = () => {
    let ctx = null;
    let lastAt = 0;
    return {
        unlock() {
            try {
                if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
                if (ctx.state === 'suspended') ctx.resume();
            } catch {
                ctx = null;
            }
        },
        play(freq, dur = 0.08, type = 'sine', vol = 0.06, force = false) {
            if (!ctx) return;
            const now = ctx.currentTime;
            if (!force && now - lastAt < 0.035) return; // don't machine-gun when many balls collide at once
            lastAt = now;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(freq, now);
            osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.5), now + dur);
            gain.gain.setValueAtTime(vol, now);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
            osc.connect(gain).connect(ctx.destination);
            osc.start(now);
            osc.stop(now + dur + 0.02);
        },
    };
};

/* ------------------------------ simulation ------------------------------ */

const ballRadius = (n, sizeMul) => clamp(28 * Math.sqrt(8 / Math.max(2, n)) * sizeMul, 9, 46);

const createSim = (fighters, o) => {
    const n = fighters.length;
    const r = ballRadius(n, o.size);
    const V = 170 * o.speed;
    const balls = [];
    const spawnR = (o.mode === 'sumo' ? BASE_R * 0.75 : BASE_R) - r - 8;
    fighters.forEach((f, i) => {
        let x = C;
        let y = C;
        for (let tries = 0; tries < 200; tries += 1) {
            if (o.mode === 'battle' && o.arena === 'square') {
                x = C + rand(-spawnR, spawnR);
                y = C + rand(-spawnR, spawnR);
            } else {
                const a = rand(0, Math.PI * 2);
                const d = Math.sqrt(Math.random()) * spawnR;
                x = C + Math.cos(a) * d;
                y = C + Math.sin(a) * d;
            }
            if (balls.every((b) => Math.hypot(b.x - x, b.y - y) > b.r + r + 4)) break;
        }
        const dir = rand(0, Math.PI * 2);
        const atk = o.randomStats ? rand(0.7, 1.4) : 1;
        const def = o.randomStats ? rand(0.7, 1.4) : 1;
        const hpMul = o.randomStats ? rand(0.8, 1.25) : 1;
        balls.push({
            id: f.id,
            idx: i,
            f,
            x,
            y,
            vx: Math.cos(dir) * V,
            vy: Math.sin(dir) * V,
            baseR: r,
            r,
            m: 1,
            hp: Math.round(o.hp * hpMul),
            maxHp: Math.round(o.hp * hpMul),
            atk,
            def,
            alive: true,
            place: 0,
            outT: 0, // time since elimination, for the fade/fall animation
            kills: 0,
            lastHitBy: null,
            lastHitAt: -9,
            sawCd: 0,
            flash: 0,
            shield: 0,
            boost: 0,
            grow: 0,
            trail: [],
        });
    });
    const hazards = [];
    if (o.hazards) {
        if (o.mode === 'battle') {
            hazards.push({ kind: 'saw', orbit: BASE_R * 0.45, ang: 0, speed: 0.6, r: 18 });
            hazards.push({ kind: 'saw', orbit: BASE_R * 0.45, ang: Math.PI, speed: 0.6, r: 18 });
        } else if (o.mode === 'ring') {
            hazards.push({ kind: 'bumper', orbit: 0, ang: 0, speed: 0, r: 26 });
        } else {
            hazards.push({ kind: 'bumper', orbit: BASE_R * 0.35, ang: 0, speed: -0.5, r: 16 });
            hazards.push({ kind: 'bumper', orbit: BASE_R * 0.35, ang: Math.PI, speed: -0.5, r: 16 });
        }
        hazards.forEach((h) => { h.x = C + Math.cos(h.ang) * h.orbit; h.y = C + Math.sin(h.ang) * h.orbit; });
    }
    return {
        o,
        V,
        t: 0,
        balls,
        hazards,
        powerups: [],
        particles: [],
        rings: [], // shockwave circles
        nextPowerup: 3,
        R: BASE_R,
        gapAng: rand(0, Math.PI * 2),
        gapHalf: (o.ringRule === 'first' ? 0.1 : 0.26) * o.gap, // a narrow gap makes the race to escape last longer
        suddenDeath: false,
        eliminated: 0,
        feed: [],
        over: false,
        winner: null,
        overT: 0,
    };
};

const aliveBalls = (s) => s.balls.filter((b) => b.alive);

const burst = (s, x, y, color, count = 10, power = 160) => {
    for (let i = 0; i < count; i += 1) {
        const a = rand(0, Math.PI * 2);
        const v = rand(power * 0.3, power);
        s.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.35, 0.8), t: 0, color, size: rand(1.5, 3.5) });
    }
    if (s.particles.length > 600) s.particles.splice(0, s.particles.length - 600);
};

const log = (s, text, kind = 'ko') => {
    s.feed.unshift({ id: `${s.t}-${Math.random()}`, text, kind, t: s.t });
    if (s.feed.length > 30) s.feed.length = 30;
};

const eliminate = (s, b, text, sfx) => {
    if (!b.alive) return;
    b.alive = false;
    s.eliminated += 1;
    b.place = s.balls.length - s.eliminated + 1;
    b.outAt = s.t;
    burst(s, b.x, b.y, b.f.color, 28, 260);
    log(s, text);
    sfx?.play(140, 0.35, 'sawtooth', 0.07, true);
};

const recentAttacker = (s, b) => (b.lastHitBy && s.t - b.lastHitAt < 2.5 ? s.balls.find((x) => x.id === b.lastHitBy) : null);

const spawnPowerup = (s) => {
    const kinds = Object.keys(POWERUPS).filter((k) => POWERUPS[k].modes.includes(s.o.mode));
    const kind = pick(kinds);
    let x = C;
    let y = C;
    const lim = s.R * 0.7;
    for (let i = 0; i < 30; i += 1) {
        const a = rand(0, Math.PI * 2);
        const d = Math.sqrt(Math.random()) * lim;
        x = C + Math.cos(a) * d;
        y = C + Math.sin(a) * d;
        if (s.hazards.every((h) => Math.hypot(h.x - x, h.y - y) > h.r + 30)) break;
    }
    s.powerups.push({ kind, x, y, r: 13, t: 0, life: 10 });
};

const applyPowerup = (s, b, p, sfx) => {
    const name = b.f.name;
    burst(s, p.x, p.y, POWERUPS[p.kind].color, 14, 140);
    sfx?.play(880, 0.12, 'triangle', 0.06, true);
    if (p.kind === 'heal') {
        b.hp = Math.min(b.maxHp, b.hp + Math.round(b.maxHp * 0.35));
        log(s, `${name} healed up`, 'power');
    } else if (p.kind === 'speed') {
        b.boost = 5;
        log(s, `${name} got a speed boost`, 'power');
    } else if (p.kind === 'shield') {
        b.shield = 5;
        log(s, `${name} picked up a shield`, 'power');
    } else if (p.kind === 'grow') {
        b.grow = 6;
        log(s, `${name} grew bigger`, 'power');
    } else if (p.kind === 'bomb') {
        log(s, `${name} set off a bomb!`, 'power');
        s.rings.push({ x: b.x, y: b.y, t: 0, max: 150, color: '#e5484d' });
        aliveBalls(s).forEach((o) => {
            if (o === b) return;
            const dx = o.x - b.x;
            const dy = o.y - b.y;
            const d = Math.hypot(dx, dy) || 1;
            if (d > 150) return;
            const push = (1 - d / 150) * 520;
            o.vx += (dx / d) * push;
            o.vy += (dy / d) * push;
            o.lastHitBy = b.id;
            o.lastHitAt = s.t;
            if (s.o.mode === 'battle' && o.shield <= 0) {
                o.hp -= 22 * s.o.damage;
                o.flash = 0.2;
                if (o.hp <= 0) {
                    o.hp = 0;
                    b.kills += 1;
                    eliminate(s, o, `${name} blew up ${o.f.name}`, sfx);
                }
            }
        });
    }
};

/** Pushes every ball near (x, y) away: the spectator's "shockwave" tap. */
const shockwave = (s, x, y) => {
    s.rings.push({ x, y, t: 0, max: 130, color: '#ffffff' });
    aliveBalls(s).forEach((b) => {
        const dx = b.x - x;
        const dy = b.y - y;
        const d = Math.hypot(dx, dy) || 1;
        if (d > 130) return;
        const push = (1 - d / 130) * 480;
        b.vx += (dx / d) * push;
        b.vy += (dy / d) * push;
    });
};

const step = (s, dt, sfx) => {
    const { o } = s;
    s.t += dt;

    // ---------- arena ----------
    if (o.mode === 'ring') {
        s.gapAng += dt * 0.9 * o.spin;
        // the ring slowly tightens and the gap slowly opens so a match always ends
        if (s.t > 12) s.R = Math.max(BASE_R * 0.45, s.R - dt * 4);
        s.gapHalf = Math.min(0.9, (o.ringRule === 'first' ? 0.1 : 0.26) * o.gap + Math.max(0, s.t - 20) * 0.006);
    } else if (o.mode === 'sumo') {
        if (s.t > 6) s.R = Math.max(BASE_R * 0.38, s.R - dt * 5.5);
    } else if (s.t > 45) {
        if (!s.suddenDeath) {
            s.suddenDeath = true;
            log(s, 'Sudden death! The walls are closing in', 'info');
            sfx?.play(220, 0.5, 'square', 0.05, true);
        }
        s.R = Math.max(BASE_R * 0.5, s.R - dt * 6);
    }

    s.hazards.forEach((h) => {
        h.ang += h.speed * dt;
        h.x = C + Math.cos(h.ang) * h.orbit * (s.R / BASE_R);
        h.y = C + Math.sin(h.ang) * h.orbit * (s.R / BASE_R);
    });

    // ---------- power-ups ----------
    if (o.powerups && !s.over) {
        s.nextPowerup -= dt;
        if (s.nextPowerup <= 0) {
            if (s.powerups.length < 3) spawnPowerup(s);
            s.nextPowerup = rand(3.5, 6.5);
        }
    }
    s.powerups.forEach((p) => { p.t += dt; });
    s.powerups = s.powerups.filter((p) => p.t < p.life);

    const live = aliveBalls(s);
    const elasticity = o.gravity ? 0.92 * o.bounce : o.bounce;

    // ---------- forces & movement ----------
    live.forEach((b) => {
        b.shield = Math.max(0, b.shield - dt);
        b.boost = Math.max(0, b.boost - dt);
        b.grow = Math.max(0, b.grow - dt);
        b.flash = Math.max(0, b.flash - dt);
        b.sawCd = Math.max(0, b.sawCd - dt);
        const targetR = b.baseR * (b.grow > 0 ? 1.4 : 1);
        b.r += (targetR - b.r) * Math.min(1, dt * 6);
        const heavy = o.mode !== 'battle' && b.shield > 0 ? 3 : 1;
        b.m = (b.r / b.baseR) ** 2 * heavy;
        const boost = b.boost > 0 ? 1.6 : 1;

        if (o.mode === 'sumo') {
            // charge the nearest rival, but back off from the edge when it gets close
            let target = null;
            let best = Infinity;
            live.forEach((x) => {
                if (x === b) return;
                const d = (x.x - b.x) ** 2 + (x.y - b.y) ** 2;
                if (d < best) { best = d; target = x; }
            });
            let ax = 0;
            let ay = 0;
            if (target) {
                const d = Math.sqrt(best) || 1;
                ax += ((target.x - b.x) / d);
                ay += ((target.y - b.y) / d);
            }
            const dc = Math.hypot(b.x - C, b.y - C);
            const edge = clamp((dc / s.R - 0.6) / 0.4, 0, 1);
            if (dc > 1) {
                ax += ((C - b.x) / dc) * edge * 1.6;
                ay += ((C - b.y) / dc) * edge * 1.6;
            }
            if (!b.wob || Math.random() < dt) b.wob = rand(-0.6, 0.6);
            const al = Math.hypot(ax, ay) || 1;
            const acc = 300 * o.speed * boost;
            const c = Math.cos(b.wob);
            const sn = Math.sin(b.wob);
            b.vx += ((ax * c - ay * sn) / al) * acc * dt;
            b.vy += ((ax * sn + ay * c) / al) * acc * dt;
            const damp = Math.exp(-1.3 * dt);
            b.vx *= damp;
            b.vy *= damp;
        } else if (o.gravity) {
            b.vy += 700 * dt;
        } else {
            // keep everyone moving at roughly the chosen speed so nothing stalls in a corner
            const sp = Math.hypot(b.vx, b.vy) || 1;
            const want = s.V * boost;
            const k = sp < want ? 1 + (want / sp - 1) * Math.min(1, dt * 1.5) : 1 - (1 - want / sp) * Math.min(1, dt * 0.6);
            b.vx *= k;
            b.vy *= k;
        }
        const sp = Math.hypot(b.vx, b.vy);
        const cap = s.V * 4 * boost + 200;
        if (sp > cap) {
            b.vx *= cap / sp;
            b.vy *= cap / sp;
        }
        b.x += b.vx * dt;
        b.y += b.vy * dt;
    });

    // ---------- walls / edges ----------
    live.forEach((b) => {
        if (o.mode === 'sumo') {
            if (Math.hypot(b.x - C, b.y - C) > s.R) {
                const by = recentAttacker(s, b);
                if (by) by.kills += 1;
                eliminate(s, b, by ? `${by.f.name} shoved ${b.f.name} off the edge` : `${b.f.name} fell off the edge`, sfx);
            }
            return;
        }
        if (o.mode === 'battle' && o.arena === 'square') {
            const lo = C - s.R + b.r;
            const hi = C + s.R - b.r;
            let hit = 0;
            if (b.x < lo) { b.x = lo; if (b.vx < 0) { hit = -b.vx; b.vx = -b.vx * elasticity; } }
            if (b.x > hi) { b.x = hi; if (b.vx > 0) { hit = b.vx; b.vx = -b.vx * elasticity; } }
            if (b.y < lo) { b.y = lo; if (b.vy < 0) { hit = Math.max(hit, -b.vy); b.vy = -b.vy * elasticity; } }
            if (b.y > hi) {
                b.y = hi;
                if (b.vy > 0) {
                    hit = Math.max(hit, b.vy);
                    b.vy = -b.vy * elasticity;
                    if (o.gravity && Math.abs(b.vy) < 260) { b.vy = -rand(380, 520); b.vx += rand(-120, 120); }
                }
            }
            if (hit > 120) sfx?.play(300 + Math.random() * 80, 0.04, 'square', 0.025);
            return;
        }
        const dx = b.x - C;
        const dy = b.y - C;
        const d = Math.hypot(dx, dy) || 1;
        if (o.mode === 'ring') {
            const inGap = Math.abs(angleDiff(Math.atan2(dy, dx), s.gapAng)) < s.gapHalf - (b.r / s.R) * 0.5;
            if (d - b.r > s.R + 2) {
                if (o.ringRule === 'first') {
                    if (!s.over) {
                        log(s, `${b.f.name} escaped first!`, 'win');
                        b.escaped = true;
                        s.balls.forEach((x) => { if (x !== b && x.alive) { x.alive = false; x.outAt = s.t; } });
                        b.alive = false;
                        s.winner = b;
                    }
                } else {
                    eliminate(s, b, `${b.f.name} slipped out of the ring`, sfx);
                }
                return;
            }
            if (inGap || d > s.R + b.r * 0.3) return; // already on its way out through the gap
        }
        if (d + b.r > s.R) {
            const nx = dx / d;
            const ny = dy / d;
            b.x = C + nx * (s.R - b.r);
            b.y = C + ny * (s.R - b.r);
            const vn = b.vx * nx + b.vy * ny;
            if (vn > 0) {
                b.vx -= (1 + elasticity) * vn * nx;
                b.vy -= (1 + elasticity) * vn * ny;
                if (o.gravity && ny > 0.6 && Math.abs(vn) < 260) { b.vy -= rand(380, 520); b.vx += rand(-120, 120); }
                if (vn > 120) sfx?.play(300 + Math.random() * 80, 0.04, 'square', 0.025);
            }
        }
    });

    // ---------- hazards ----------
    aliveBalls(s).forEach((b) => {
        s.hazards.forEach((h) => {
            const dx = b.x - h.x;
            const dy = b.y - h.y;
            const d = Math.hypot(dx, dy) || 1;
            if (d >= b.r + h.r) return;
            const nx = dx / d;
            const ny = dy / d;
            b.x = h.x + nx * (b.r + h.r);
            b.y = h.y + ny * (b.r + h.r);
            const vn = b.vx * nx + b.vy * ny;
            if (vn < 0) {
                const kick = h.kind === 'bumper' ? 1.35 : 1;
                b.vx -= (1 + kick) * vn * nx;
                b.vy -= (1 + kick) * vn * ny;
            }
            if (h.kind === 'bumper') {
                sfx?.play(520, 0.06, 'triangle', 0.04);
                return;
            }
            if (b.sawCd > 0) return;
            b.sawCd = 0.5;
            burst(s, b.x - nx * b.r, b.y - ny * b.r, '#ffd166', 8, 180);
            if (b.shield > 0) return;
            b.hp -= 18 * o.damage;
            b.flash = 0.2;
            sfx?.play(180, 0.1, 'sawtooth', 0.05);
            if (b.hp <= 0) {
                b.hp = 0;
                const by = recentAttacker(s, b);
                if (by) by.kills += 1;
                eliminate(s, b, by ? `${by.f.name} knocked ${b.f.name} into the saw` : `${b.f.name} was shredded by a saw`, sfx);
            }
        });
    });

    // ---------- ball vs ball ----------
    const now = aliveBalls(s);
    for (let i = 0; i < now.length; i += 1) {
        const a = now[i];
        for (let j = i + 1; j < now.length; j += 1) {
            const b = now[j];
            if (!a.alive || !b.alive) continue;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const rr = a.r + b.r;
            const d2 = dx * dx + dy * dy;
            if (d2 >= rr * rr) continue;
            const d = Math.sqrt(d2) || 0.01;
            const nx = dx / d;
            const ny = dy / d;
            const overlap = rr - d;
            const im = 1 / a.m + 1 / b.m;
            a.x -= nx * overlap * (1 / a.m) / im;
            a.y -= ny * overlap * (1 / a.m) / im;
            b.x += nx * overlap * (1 / b.m) / im;
            b.y += ny * overlap * (1 / b.m) / im;
            const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
            if (vn >= 0) continue;
            const e = o.mode === 'sumo' ? Math.max(1.1, o.bounce + 0.2) : elasticity; // sumo hits push extra hard
            const jImp = (-(1 + e) * vn) / im;
            a.vx -= (jImp / a.m) * nx;
            a.vy -= (jImp / a.m) * ny;
            b.vx += (jImp / b.m) * nx;
            b.vy += (jImp / b.m) * ny;
            const impact = -vn;
            a.lastHitBy = b.id;
            a.lastHitAt = s.t;
            b.lastHitBy = a.id;
            b.lastHitAt = s.t;
            const cx = a.x + nx * a.r;
            const cy = a.y + ny * a.r;
            if (impact > 60) burst(s, cx, cy, impact > 300 ? '#ffd166' : '#ffffff', Math.min(14, Math.round(impact / 40)), impact * 0.6);
            sfx?.play(clamp(200 + impact * 0.9, 200, 900), 0.06, 'sine', clamp(impact / 6000, 0.015, 0.07));

            if (o.mode === 'battle' && impact > 25) {
                // gravity makes every bounce a hard hit, so tone it down there
                const base = impact * (o.gravity ? 0.012 : 0.055) * o.damage * (s.suddenDeath ? 2 : 1);
                // the faster ball hits harder: whoever was moving more along the line of impact
                const aPush = Math.abs(a.vx * nx + a.vy * ny) + 1;
                const bPush = Math.abs(b.vx * nx + b.vy * ny) + 1;
                const toB = (base * a.atk * (0.6 + (0.8 * aPush) / (aPush + bPush))) / b.def;
                const toA = (base * b.atk * (0.6 + (0.8 * bPush) / (aPush + bPush))) / a.def;
                if (b.shield <= 0) { b.hp -= toB; b.flash = 0.15; }
                if (a.shield <= 0) { a.hp -= toA; a.flash = 0.15; }
                if (a.hp <= 0 && b.hp <= 0) {
                    // a double KO: whoever had more health left before the hit survives with 1 HP
                    if (a.hp > b.hp) a.hp = 1; else b.hp = 1;
                }
                if (b.hp <= 0) { b.hp = 0; a.kills += 1; eliminate(s, b, `${a.f.name} knocked out ${b.f.name}`, sfx); }
                if (a.hp <= 0) { a.hp = 0; b.kills += 1; eliminate(s, a, `${b.f.name} knocked out ${a.f.name}`, sfx); }
            }
        }
    }

    // ---------- pick-ups ----------
    aliveBalls(s).forEach((b) => {
        s.powerups = s.powerups.filter((p) => {
            if (Math.hypot(p.x - b.x, p.y - b.y) > p.r + b.r) return true;
            applyPowerup(s, b, p, sfx);
            return false;
        });
    });

    // ---------- effects ----------
    s.particles.forEach((p) => {
        p.t += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.96;
        p.vy *= 0.96;
    });
    s.particles = s.particles.filter((p) => p.t < p.life);
    s.rings.forEach((r) => { r.t += dt; });
    s.rings = s.rings.filter((r) => r.t < 0.5);

    // ---------- win check ----------
    if (!s.over) {
        const left = aliveBalls(s);
        if (s.winner || left.length <= 1) {
            s.over = true;
            if (!s.winner) {
                s.winner = left[0] || s.balls.reduce((w, b) => ((b.outAt || 0) >= (w.outAt || 0) ? b : w), s.balls[0]);
            }
            s.winner.place = 1;
            log(s, `${s.winner.f.name} wins!`, 'win');
            sfx?.play(523, 0.15, 'triangle', 0.07, true);
            setTimeout(() => sfx?.play(659, 0.15, 'triangle', 0.07, true), 140);
            setTimeout(() => sfx?.play(784, 0.3, 'triangle', 0.07, true), 280);
            burst(s, s.winner.x, s.winner.y, '#ffd166', 60, 320);
        }
    } else {
        s.overT += dt;
    }

    // trails
    if (o.trails) {
        s.balls.forEach((b) => {
            if (!b.alive) return;
            b.trail.push(b.x, b.y);
            if (b.trail.length > 24) b.trail.splice(0, 2);
        });
    }
};

/* ------------------------------ drawing ------------------------------ */

const imageCache = new Map();
const imageFor = (f) => {
    let src = '';
    if (f.kind === 'flag' && f.flag) src = flagUrl(f.flag, 160);
    if (f.kind === 'image' && f.image) src = f.image;
    if (!src) return null;
    let img = imageCache.get(src);
    if (!img) {
        img = new Image();
        img.src = src;
        imageCache.set(src, img);
    }
    return img.complete && img.naturalWidth ? img : null;
};

const drawAvatar = (ctx, f, x, y, r) => {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = f.color;
    ctx.fill();
    ctx.clip();
    const img = imageFor(f);
    if (img) {
        const s = Math.max((r * 2) / img.naturalWidth, (r * 2) / img.naturalHeight);
        const w = img.naturalWidth * s;
        const h = img.naturalHeight * s;
        ctx.drawImage(img, x - w / 2, y - h / 2, w, h);
    } else {
        ctx.fillStyle = '#fff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (f.kind === 'emoji') {
            ctx.font = `${Math.round(r * 1.2)}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
            ctx.fillText(f.emoji || '🔥', x, y + r * 0.08);
        } else {
            ctx.font = `700 ${Math.round(r * 0.8)}px system-ui, sans-serif`;
            ctx.fillText(f.kind === 'flag' ? (f.flag || '').toUpperCase() : initialsOf(f.name), x, y + 1);
        }
    }
    ctx.restore();
};

const draw = (ctx, s) => {
    const { o } = s;
    ctx.clearRect(0, 0, L, L);

    // backdrop: a dark stadium floor with a faint grid
    const bg = ctx.createRadialGradient(C, C, 40, C, C, L * 0.75);
    bg.addColorStop(0, '#18233d');
    bg.addColorStop(1, '#0a0f1f');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, L, L);
    ctx.strokeStyle = 'rgba(255,255,255,0.035)';
    ctx.lineWidth = 1;
    for (let g = 0; g <= L; g += 30) {
        ctx.beginPath(); ctx.moveTo(g, 0); ctx.lineTo(g, L); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, g); ctx.lineTo(L, g); ctx.stroke();
    }

    // arena
    const wallColor = s.suddenDeath ? '#e5484d' : '#29a587';
    ctx.lineWidth = 6;
    ctx.shadowColor = wallColor;
    ctx.shadowBlur = 16;
    ctx.strokeStyle = wallColor;
    if (o.mode === 'sumo') {
        ctx.shadowBlur = 0;
        const plat = ctx.createRadialGradient(C, C, 10, C, C, s.R);
        plat.addColorStop(0, '#2b3a5c');
        plat.addColorStop(1, '#1d2944');
        ctx.fillStyle = plat;
        ctx.beginPath(); ctx.arc(C, C, s.R, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#e0a100';
        ctx.lineWidth = 4;
        ctx.setLineDash([14, 10]);
        ctx.beginPath(); ctx.arc(C, C, s.R - 2, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(255,255,255,0.08)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(C, C, s.R * 0.35, 0, Math.PI * 2); ctx.stroke();
    } else if (o.mode === 'ring') {
        ctx.beginPath();
        ctx.arc(C, C, s.R + 3, s.gapAng + s.gapHalf, s.gapAng - s.gapHalf + Math.PI * 2);
        ctx.stroke();
        ctx.shadowBlur = 0;
        // glowing gap edges
        ctx.fillStyle = '#ffd166';
        [s.gapAng + s.gapHalf, s.gapAng - s.gapHalf].forEach((a) => {
            ctx.beginPath(); ctx.arc(C + Math.cos(a) * (s.R + 3), C + Math.sin(a) * (s.R + 3), 5, 0, Math.PI * 2); ctx.fill();
        });
    } else if (o.arena === 'square') {
        ctx.strokeRect(C - s.R - 3, C - s.R - 3, (s.R + 3) * 2, (s.R + 3) * 2);
    } else {
        ctx.beginPath(); ctx.arc(C, C, s.R + 3, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.shadowBlur = 0;

    // hazards
    s.hazards.forEach((h) => {
        ctx.save();
        ctx.translate(h.x, h.y);
        if (h.kind === 'saw') {
            ctx.rotate(s.t * 8);
            ctx.fillStyle = '#c9d1dc';
            ctx.beginPath();
            const teeth = 12;
            for (let i = 0; i < teeth * 2; i += 1) {
                const a = (i / (teeth * 2)) * Math.PI * 2;
                const rr = i % 2 ? h.r * 0.72 : h.r;
                ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
            }
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#5b6470';
            ctx.beginPath(); ctx.arc(0, 0, h.r * 0.25, 0, Math.PI * 2); ctx.fill();
        } else {
            ctx.fillStyle = '#e0a100';
            ctx.beginPath(); ctx.arc(0, 0, h.r, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#ffd166';
            ctx.beginPath(); ctx.arc(0, 0, h.r * 0.55, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
    });

    // power-ups
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    s.powerups.forEach((p) => {
        const meta = POWERUPS[p.kind];
        const pulse = 1 + Math.sin(p.t * 6) * 0.08;
        const fade = p.life - p.t < 2 ? (Math.sin(p.t * 20) > 0 ? 1 : 0.35) : 1; // blink before vanishing
        ctx.globalAlpha = fade;
        ctx.fillStyle = meta.color;
        ctx.shadowColor = meta.color;
        ctx.shadowBlur = 14;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * pulse, 0, Math.PI * 2); ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#fff';
        ctx.font = '700 12px "Segoe UI Emoji", system-ui, sans-serif';
        ctx.fillText(meta.label, p.x, p.y + 1);
        ctx.globalAlpha = 1;
    });

    // trails
    if (o.trails) {
        s.balls.forEach((b) => {
            if (!b.alive || b.trail.length < 4) return;
            ctx.strokeStyle = b.f.color;
            ctx.lineCap = 'round';
            for (let i = 2; i < b.trail.length; i += 2) {
                ctx.globalAlpha = (i / b.trail.length) * 0.35;
                ctx.lineWidth = b.r * (i / b.trail.length) * 0.9;
                ctx.beginPath();
                ctx.moveTo(b.trail[i - 2], b.trail[i - 1]);
                ctx.lineTo(b.trail[i], b.trail[i + 1]);
                ctx.stroke();
            }
            ctx.globalAlpha = 1;
        });
    }

    // fighters (eliminated ones fade / fall away first, so living ones draw on top)
    const order = [...s.balls].sort((a, b) => Number(a.alive) - Number(b.alive));
    order.forEach((b) => {
        let scale = 1;
        let alpha = 1;
        if (!b.alive && b !== s.winner) {
            const k = clamp((s.t - (b.outAt || 0)) / 0.6, 0, 1);
            if (k >= 1) return;
            scale = o.mode === 'sumo' ? 1 - k * 0.8 : 1 + k * 0.4;
            alpha = 1 - k;
            if (o.mode === 'ring' && !b.escaped) { b.x += b.vx / 120; b.y += b.vy / 120; }
        }
        const r = b.r * scale;
        ctx.globalAlpha = alpha;

        if (b.boost > 0) {
            ctx.shadowColor = '#e0a100';
            ctx.shadowBlur = 18;
        }
        drawAvatar(ctx, b.f, b.x, b.y, r);
        ctx.shadowBlur = 0;

        ctx.lineWidth = 3;
        ctx.strokeStyle = b.flash > 0 ? '#ffffff' : b.f.color;
        ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, Math.PI * 2); ctx.stroke();
        if (b.flash > 0) {
            ctx.fillStyle = 'rgba(229,72,77,0.45)';
            ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, Math.PI * 2); ctx.fill();
        }

        if (o.mode === 'battle' && o.hpRings && b.alive) {
            const frac = clamp(b.hp / b.maxHp, 0, 1);
            ctx.lineWidth = 3.5;
            ctx.strokeStyle = 'rgba(255,255,255,0.15)';
            ctx.beginPath(); ctx.arc(b.x, b.y, r + 5, 0, Math.PI * 2); ctx.stroke();
            ctx.strokeStyle = frac > 0.5 ? '#29a587' : frac > 0.25 ? '#e0a100' : '#e5484d';
            ctx.beginPath(); ctx.arc(b.x, b.y, r + 5, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2); ctx.stroke();
        }
        if (b.shield > 0) {
            ctx.strokeStyle = `rgba(0,166,222,${0.5 + Math.sin(s.t * 10) * 0.3})`;
            ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(b.x, b.y, r + 10, 0, Math.PI * 2); ctx.stroke();
        }
        if (o.names) {
            const fs = clamp(r * 0.55, 10, 14);
            ctx.font = `600 ${fs}px system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.lineWidth = 3;
            ctx.strokeStyle = 'rgba(10,15,31,0.85)';
            const label = b.f.name.length > 14 ? `${b.f.name.slice(0, 13)}…` : b.f.name;
            ctx.strokeText(label, b.x, b.y + r + 9);
            ctx.fillStyle = '#fff';
            ctx.fillText(label, b.x, b.y + r + 9);
        }
        ctx.globalAlpha = 1;
    });

    // winner crown
    if (s.over && s.winner) {
        const w = s.winner;
        const bob = Math.sin(s.t * 5) * 3;
        ctx.font = `${Math.round(clamp(w.r, 18, 34))}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText('👑', w.x, w.y - w.r - 6 + bob);
    }

    // particles & shockwaves
    s.particles.forEach((p) => {
        ctx.globalAlpha = 1 - p.t / p.life;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    });
    ctx.globalAlpha = 1;
    s.rings.forEach((r) => {
        ctx.globalAlpha = 1 - r.t / 0.5;
        ctx.strokeStyle = r.color;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(r.x, r.y, (r.t / 0.5) * r.max, 0, Math.PI * 2); ctx.stroke();
    });
    ctx.globalAlpha = 1;

    // timer
    ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const mm = Math.floor(s.t / 60);
    const ss = Math.floor(s.t % 60).toString().padStart(2, '0');
    ctx.fillText(`${mm}:${ss}`, 12, 10);
    ctx.textAlign = 'right';
    ctx.fillText(`${aliveBalls(s).length} left`, L - 12, 10);
};

/* ------------------------------ UI bits ------------------------------ */

const Avatar = ({ f, size = 30 }) => {
    const style = { width: size, height: size, background: f.color, borderColor: f.color };
    if (f.kind === 'flag' && f.flag) {
        // eslint-disable-next-line @next/next/no-img-element
        return <span className="bsAvatar" style={style}><img src={flagUrl(f.flag)} alt="" /></span>;
    }
    if (f.kind === 'image' && f.image) {
        // eslint-disable-next-line @next/next/no-img-element
        return <span className="bsAvatar" style={style}><img src={f.image} alt="" /></span>;
    }
    if (f.kind === 'emoji') {
        return <span className="bsAvatar" style={{ ...style, fontSize: size * 0.58 }}>{f.emoji}</span>;
    }
    return <span className="bsAvatar initials" style={{ ...style, fontSize: size * 0.4 }}>{initialsOf(f.name)}</span>;
};

const Range = ({ label, value, min, max, step: st, onChange, format = (v) => `${v}` }) => (
    <label className="bsRange">
        <span>{label} <b>{format(value)}</b></span>
        <input type="range" min={min} max={max} step={st} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
);

const Toggle = ({ label, checked, onChange }) => (
    <label className="bsToggle">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="track" aria-hidden="true" />
        {label}
    </label>
);

const FighterRow = ({ f, onChange, onRemove, canRemove }) => {
    const fileRef = useRef(null);
    const set = (patch) => onChange({ ...f, ...patch });
    const upload = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        try {
            const image = await shrinkImage(file);
            set({ kind: 'image', image });
        } catch {
            // not an image we can read: leave the fighter as it was
        }
    };
    return (
        <li className="bsFighter">
            <Avatar f={f} size={34} />
            <input
                className="bsInput name"
                value={f.name}
                maxLength={24}
                onChange={(e) => set({ name: e.target.value })}
                aria-label="Fighter name"
                placeholder="Name"
            />
            <select className="bsInput kind" value={f.kind} onChange={(e) => set({ kind: e.target.value })} aria-label="Avatar type">
                <option value="flag">Flag</option>
                <option value="emoji">Emoji</option>
                <option value="image">Picture</option>
                <option value="initials">Initials</option>
            </select>
            {f.kind === 'flag' && (
                <select
                    className="bsInput"
                    value={f.flag}
                    onChange={(e) => {
                        const code = e.target.value;
                        // rename too, unless the player typed their own name
                        const renamed = !f.name || f.name === COUNTRY_NAME[f.flag];
                        set({ flag: code, ...(renamed ? { name: COUNTRY_NAME[code] } : {}) });
                    }}
                    aria-label="Country flag"
                >
                    {COUNTRIES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
                </select>
            )}
            {f.kind === 'emoji' && (
                <select className="bsInput emoji" value={f.emoji} onChange={(e) => set({ emoji: e.target.value })} aria-label="Emoji">
                    {EMOJIS.map((em) => <option key={em} value={em}>{em}</option>)}
                </select>
            )}
            {f.kind === 'image' && (
                <>
                    <button type="button" className="bsSmallBtn" onClick={() => fileRef.current?.click()}>
                        <Upload aria-hidden="true" /> {f.image ? 'Change' : 'Upload'}
                    </button>
                    <input ref={fileRef} type="file" accept="image/*" hidden onChange={upload} />
                </>
            )}
            {f.kind === 'initials' && <span className="bsSpacer" />}
            <input className="bsColor" type="color" value={f.color} onChange={(e) => set({ color: e.target.value })} aria-label="Colour" />
            <button type="button" className="bsIconBtn" onClick={onRemove} disabled={!canRemove} aria-label={`Remove ${f.name}`}>
                <Trash2 aria-hidden="true" />
            </button>
        </li>
    );
};

/* ------------------------------ main component ------------------------------ */

const BattleArena = () => {
    const [phase, setPhase] = useState('setup'); // setup | running
    const [fighters, setFighters] = useState(DEFAULT_FIGHTERS);
    const [options, setOptions] = useState(DEFAULT_OPTIONS);
    const [loaded, setLoaded] = useState(false);
    const [paused, setPaused] = useState(false);
    const [simSpeed, setSimSpeed] = useState(1);
    const [board, setBoard] = useState({ balls: [], feed: [], over: false, winner: null, t: 0 });
    const [wins, setWins] = useState({});
    const [runKey, setRunKey] = useState(0);

    const canvasRef = useRef(null);
    const simRef = useRef(null);
    const pausedRef = useRef(false);
    const speedRef = useRef(1);
    const sfxRef = useRef(null);

    useEffect(() => {
        const saved = readJSON(SETUP_KEY, null);
        if (saved?.fighters?.length >= 2) setFighters(saved.fighters.slice(0, MAX_FIGHTERS));
        if (saved?.options) setOptions({ ...DEFAULT_OPTIONS, ...saved.options });
        setWins(readJSON(WINS_KEY, {}));
        setLoaded(true);
    }, []);

    useEffect(() => {
        if (loaded) writeJSON(SETUP_KEY, { fighters, options });
    }, [fighters, options, loaded]);

    useEffect(() => { pausedRef.current = paused; }, [paused]);
    useEffect(() => { speedRef.current = simSpeed; }, [simSpeed]);

    const setOpt = (key) => (value) => setOptions((o) => ({ ...o, [key]: value }));

    const recordWin = useCallback((name) => {
        setWins((w) => {
            const next = { ...w, [name]: (w[name] || 0) + 1 };
            writeJSON(WINS_KEY, next);
            return next;
        });
    }, []);

    // the main loop: fixed physics steps, drawn once per frame
    useEffect(() => {
        if (phase !== 'running') return undefined;
        const canvas = canvasRef.current;
        if (!canvas) return undefined;
        const ctx = canvas.getContext('2d');
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = L * dpr;
        canvas.height = L * dpr;

        const sim = createSim(fighters.map((f) => ({ ...f, name: f.name.trim() || 'Fighter' })), options);
        simRef.current = sim;
        if (options.sound) {
            if (!sfxRef.current) sfxRef.current = makeSound();
            sfxRef.current.unlock();
        }
        const sfx = options.sound ? sfxRef.current : null;

        let raf;
        let last = performance.now();
        let acc = 0;
        let lastBoard = 0;
        let recorded = false;
        let shownOver = false;
        const tick = (nowMs) => {
            const frame = Math.min(0.05, (nowMs - last) / 1000);
            last = nowMs;
            if (!pausedRef.current) {
                let scale = speedRef.current;
                // slow motion for the final blow
                if (options.slowmo && sim.over && sim.overT < 1.4) scale *= 0.3;
                if (options.slowmo && !sim.over && aliveBalls(sim).length === 2 && options.mode !== 'ring') scale *= 0.85;
                acc += frame * scale;
                let n = 0;
                while (acc >= STEP && n < 40) {
                    step(sim, STEP, sfx);
                    acc -= STEP;
                    n += 1;
                }
                if (n >= 40) acc = 0;
            }
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            draw(ctx, sim);

            if (sim.over && !recorded) {
                recorded = true;
                recordWin(sim.winner.f.name);
            }
            const showOver = sim.over && sim.overT > 1.2;
            if (nowMs - lastBoard > 160 || (showOver && !shownOver)) {
                lastBoard = nowMs;
                shownOver = showOver;
                setBoard({
                    balls: sim.balls.map((b) => ({
                        id: b.id, f: b.f, hp: Math.ceil(b.hp), maxHp: b.maxHp, alive: b.alive, place: b.place, kills: b.kills,
                    })),
                    feed: sim.feed.slice(0, 8),
                    over: showOver,
                    winner: sim.winner ? { f: sim.winner.f, kills: sim.winner.kills } : null,
                    t: sim.t,
                });
            }
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
        // fighters/options are captured at the start of each run on purpose; runKey restarts it
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [phase, runKey]);

    const start = () => {
        if (fighters.length < 2) return;
        setPaused(false);
        setBoard({ balls: [], feed: [], over: false, winner: null, t: 0 });
        setPhase('running');
        setRunKey((k) => k + 1);
        if (options.sound) {
            if (!sfxRef.current) sfxRef.current = makeSound();
            sfxRef.current.unlock(); // must happen inside the click for browsers to allow audio
        }
    };

    const onCanvasPointer = (e) => {
        const sim = simRef.current;
        if (!sim || sim.over) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width) * L;
        const y = ((e.clientY - rect.top) / rect.height) * L;
        shockwave(sim, x, y);
        sfxRef.current?.play(160, 0.18, 'sine', options.sound ? 0.08 : 0, true);
    };

    const addFighter = () => {
        setFighters((list) => {
            if (list.length >= MAX_FIGHTERS) return list;
            const used = new Set(list.filter((f) => f.kind === 'flag').map((f) => f.flag));
            const free = COUNTRIES.filter(([c]) => !used.has(c));
            const code = (free.length ? pick(free) : pick(COUNTRIES))[0];
            return [...list, makeCountry(code, list.length)];
        });
    };

    const addCountries = (count) => {
        setFighters((list) => {
            const used = new Set(list.filter((f) => f.kind === 'flag').map((f) => f.flag));
            const free = COUNTRIES.filter(([c]) => !used.has(c)).sort(() => Math.random() - 0.5);
            const room = Math.min(count, MAX_FIGHTERS - list.length, free.length);
            return [...list, ...free.slice(0, room).map(([c], i) => makeCountry(c, list.length + i))];
        });
    };

    const addEmojis = (count) => {
        setFighters((list) => {
            const room = Math.min(count, MAX_FIGHTERS - list.length);
            return [...list, ...Array.from({ length: room }, (_, i) => makeEmoji(list.length + i))];
        });
    };

    const shuffleColors = () => {
        const palette = [...COLORS].sort(() => Math.random() - 0.5);
        setFighters((list) => list.map((f, i) => ({ ...f, color: palette[i % palette.length] })));
    };

    const standings = useMemo(() => {
        const list = [...board.balls];
        list.sort((a, b) => {
            if (a.alive !== b.alive) return a.alive ? -1 : 1;
            if (a.alive) return options.mode === 'battle' ? b.hp - a.hp : b.kills - a.kills;
            return a.place - b.place;
        });
        return list;
    }, [board.balls, options.mode]);

    const topWins = useMemo(() => Object.entries(wins).sort((a, b) => b[1] - a[1]).slice(0, 5), [wins]);
    const mode = MODES[options.mode];
    const o = options;

    if (phase === 'setup') {
        return (
            <div className="gameCard battleArena">
                <div className="modeSwitch" role="tablist" aria-label="Game mode">
                    {Object.entries(MODES).map(([key, m]) => (
                        <button
                            key={key}
                            type="button"
                            role="tab"
                            aria-selected={o.mode === key}
                            className={o.mode === key ? 'active' : ''}
                            onClick={() => setOpt('mode')(key)}
                        >
                            <m.Icon aria-hidden="true" /> {m.label}
                        </button>
                    ))}
                </div>
                <p className="bsBlurb">{mode.blurb}</p>

                <div className="bsSetup">
                    <section className="bsPanel">
                        <div className="bsPanelHead">
                            <h3><Users aria-hidden="true" /> Fighters <small>{fighters.length}/{MAX_FIGHTERS}</small></h3>
                            <div className="bsChips">
                                <button type="button" className="bsSmallBtn" onClick={() => addCountries(8)}>+8 countries</button>
                                <button type="button" className="bsSmallBtn" onClick={() => addEmojis(8)}>+8 emoji</button>
                                <button type="button" className="bsSmallBtn" onClick={shuffleColors}><Shuffle aria-hidden="true" /> Colours</button>
                                <button type="button" className="bsSmallBtn danger" onClick={() => setFighters((l) => l.slice(0, 2))}>Clear</button>
                            </div>
                        </div>
                        <ul className="bsFighters">
                            {fighters.map((f) => (
                                <FighterRow
                                    key={f.id}
                                    f={f}
                                    canRemove={fighters.length > 2}
                                    onChange={(nf) => setFighters((l) => l.map((x) => (x.id === nf.id ? nf : x)))}
                                    onRemove={() => setFighters((l) => (l.length > 2 ? l.filter((x) => x.id !== f.id) : l))}
                                />
                            ))}
                        </ul>
                        <button type="button" className="bsAddBtn" onClick={addFighter} disabled={fighters.length >= MAX_FIGHTERS}>
                            <Plus aria-hidden="true" /> Add fighter
                        </button>
                    </section>

                    <section className="bsPanel">
                        <div className="bsPanelHead">
                            <h3><Settings2 aria-hidden="true" /> Options</h3>
                            <button type="button" className="bsSmallBtn" onClick={() => setOptions({ ...DEFAULT_OPTIONS, mode: o.mode })}>Reset</button>
                        </div>

                        {o.mode === 'battle' && (
                            <div className="bsSeg">
                                <span>Arena</span>
                                {['circle', 'square'].map((a) => (
                                    <button key={a} type="button" className={o.arena === a ? 'active' : ''} onClick={() => setOpt('arena')(a)}>
                                        {a === 'circle' ? 'Circle' : 'Square'}
                                    </button>
                                ))}
                            </div>
                        )}
                        {o.mode === 'ring' && (
                            <div className="bsSeg">
                                <span>Winner</span>
                                <button type="button" className={o.ringRule === 'last' ? 'active' : ''} onClick={() => setOpt('ringRule')('last')}>Last inside</button>
                                <button type="button" className={o.ringRule === 'first' ? 'active' : ''} onClick={() => setOpt('ringRule')('first')}>First out</button>
                            </div>
                        )}

                        <div className="bsRanges">
                            <Range label="Speed" value={o.speed} min={0.4} max={2.5} step={0.1} onChange={setOpt('speed')} format={(v) => `${v.toFixed(1)}×`} />
                            <Range label="Ball size" value={o.size} min={0.5} max={1.6} step={0.1} onChange={setOpt('size')} format={(v) => `${v.toFixed(1)}×`} />
                            <Range label="Bounciness" value={o.bounce} min={0.6} max={1.15} step={0.05} onChange={setOpt('bounce')} format={(v) => v.toFixed(2)} />
                            {o.mode === 'battle' && (
                                <>
                                    <Range label="Starting HP" value={o.hp} min={30} max={300} step={10} onChange={setOpt('hp')} />
                                    <Range label="Damage" value={o.damage} min={0.3} max={3} step={0.1} onChange={setOpt('damage')} format={(v) => `${v.toFixed(1)}×`} />
                                </>
                            )}
                            {o.mode === 'ring' && (
                                <>
                                    <Range label="Ring spin" value={o.spin} min={0} max={3} step={0.1} onChange={setOpt('spin')} format={(v) => `${v.toFixed(1)}×`} />
                                    <Range label="Gap size" value={o.gap} min={0.4} max={2.5} step={0.1} onChange={setOpt('gap')} format={(v) => `${v.toFixed(1)}×`} />
                                </>
                            )}
                        </div>

                        <div className="bsToggles">
                            {o.mode !== 'sumo' && <Toggle label="Gravity" checked={o.gravity} onChange={setOpt('gravity')} />}
                            <Toggle label="Power-ups" checked={o.powerups} onChange={setOpt('powerups')} />
                            <Toggle label={o.mode === 'battle' ? 'Saw blades' : 'Bumpers'} checked={o.hazards} onChange={setOpt('hazards')} />
                            {o.mode === 'battle' && <Toggle label="Random stats" checked={o.randomStats} onChange={setOpt('randomStats')} />}
                            {o.mode === 'battle' && <Toggle label="HP rings" checked={o.hpRings} onChange={setOpt('hpRings')} />}
                            <Toggle label="Trails" checked={o.trails} onChange={setOpt('trails')} />
                            <Toggle label="Names" checked={o.names} onChange={setOpt('names')} />
                            <Toggle label="Slow-mo finish" checked={o.slowmo} onChange={setOpt('slowmo')} />
                            <Toggle label="Sound" checked={o.sound} onChange={setOpt('sound')} />
                        </div>

                        {o.powerups && (
                            <div className="bsLegend">
                                {Object.entries(POWERUPS).filter(([, p]) => p.modes.includes(o.mode)).map(([k, p]) => (
                                    <span key={k}><i style={{ background: p.color }}>{p.label}</i>{k === 'heal' ? 'Heal' : k[0].toUpperCase() + k.slice(1)}</span>
                                ))}
                            </div>
                        )}
                    </section>
                </div>

                {topWins.length > 0 && (
                    <div className="bsHall">
                        <Trophy aria-hidden="true" /> Most wins:
                        {topWins.map(([name, n]) => <span key={name}>{name} <b>{n}</b></span>)}
                        <button type="button" className="bsLink" onClick={() => { setWins({}); writeJSON(WINS_KEY, {}); }}>reset</button>
                    </div>
                )}

                <button type="button" className="gameBtn" onClick={start} disabled={fighters.length < 2}>
                    <Play aria-hidden="true" /> Start the battle
                </button>
            </div>
        );
    }

    return (
        <div className="gameCard battleArena running">
            <div className="bsStage">
                <div className="bsCanvasWrap">
                    <canvas
                        ref={canvasRef}
                        className="bsCanvas"
                        width={L}
                        height={L}
                        onPointerDown={onCanvasPointer}
                        role="img"
                        aria-label={`${mode.label} arena, ${board.balls.filter((b) => b.alive).length} fighters left`}
                    />
                    {board.over && board.winner && (
                        <div className="bsWinner">
                            <Avatar f={board.winner.f} size={72} />
                            <div className="title"><Crown aria-hidden="true" /> {board.winner.f.name} wins!</div>
                            <div className="sub">
                                {options.mode === 'ring' && options.ringRule === 'first' ? 'First to escape' : `${board.winner.kills} ${board.winner.kills === 1 ? 'knockout' : 'knockouts'}`}
                                {' · '}
                                {Math.floor(board.t / 60)}:{Math.floor(board.t % 60).toString().padStart(2, '0')}
                                {' · '}
                                {wins[board.winner.f.name] || 1} total {(wins[board.winner.f.name] || 1) === 1 ? 'win' : 'wins'}
                            </div>
                            <div className="actions">
                                <button type="button" className="gameBtn" onClick={start}><RotateCcw aria-hidden="true" /> Rematch</button>
                                <button type="button" className="gameBtn ghost" onClick={() => setPhase('setup')}><Settings2 aria-hidden="true" /> Edit setup</button>
                            </div>
                        </div>
                    )}
                </div>

                <aside className="bsSide">
                    <div className="bsControls">
                        <button type="button" className="bsIconBtn big" onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Resume' : 'Pause'} disabled={board.over}>
                            {paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
                        </button>
                        <div className="bsSeg compact" aria-label="Simulation speed">
                            <FastForward aria-hidden="true" />
                            {[0.5, 1, 2, 4].map((v) => (
                                <button key={v} type="button" className={simSpeed === v ? 'active' : ''} onClick={() => setSimSpeed(v)}>{v}×</button>
                            ))}
                        </div>
                        <button type="button" className="bsIconBtn big" onClick={start} aria-label="Restart"><RotateCcw aria-hidden="true" /></button>
                        <button type="button" className="bsIconBtn big" onClick={() => setPhase('setup')} aria-label="Edit setup"><Settings2 aria-hidden="true" /></button>
                    </div>
                    <p className="bsHint">{paused ? 'Paused' : 'Tap the arena to send a shockwave'}</p>

                    <ol className="bsBoard">
                        {standings.map((b) => (
                            <li key={b.id} className={b.alive ? '' : 'out'}>
                                <Avatar f={b.f} size={24} />
                                <span className="nm">{b.f.name}</span>
                                {options.mode === 'battle' && b.alive && (
                                    <span className="hp" title={`${Math.max(0, b.hp)} HP`}>
                                        <i style={{ width: `${clamp(b.hp / b.maxHp, 0, 1) * 100}%`, background: b.f.color }} />
                                    </span>
                                )}
                                {!b.alive && b.place > 0 && <span className="place">#{b.place}</span>}
                                {b.kills > 0 && <span className="kills"><Skull aria-hidden="true" />{b.kills}</span>}
                            </li>
                        ))}
                    </ol>

                    <ul className="bsFeed" aria-live="polite">
                        {board.feed.map((e) => <li key={e.id} className={e.kind}>{e.text}</li>)}
                    </ul>
                </aside>
            </div>
        </div>
    );
};

export default BattleArena;
