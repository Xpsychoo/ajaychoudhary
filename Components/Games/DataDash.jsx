/* Data Dash: an endless three-lane runner on a neon data highway, drawn on a 2D canvas with a fake-3D road. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Hexagon, Magnet, Pause, Play, RotateCcw, ShieldCheck, Trophy, Volume2, VolumeX, Zap } from 'lucide-react';
import { dashSfx, setDashMuted, unlockDashAudio } from '@/utils/dashSound';

/* ---------- world constants (world units: one lane is 1 wide, the runner is 1 tall) ---------- */

const CB = 6; // camera distance behind the runner
const CH = 2.6; // camera height
const ZMAX = 90; // how far ahead the road is filled
const CLIP = -CB + 0.2; // near clip plane, just in front of the camera: anything cut here is off screen
const NEAR = CLIP; // objects are dropped once they are fully behind the clip plane
const P_HW = 0.26; // runner half width
const OB_HW = 0.42; // obstacle half width
const RUN_H = 1;
const SLIDE_H = 0.45;
const SLIDE_T = 0.62;
const JUMP_PEAK = 1.15;
const STUMBLE_WINDOW = 3.5; // a second stumble inside this many seconds ends the run
const MAGNET_T = 10;
const X2_T = 12;
const BEST_KEY = 'data-dash-best';
const MUTE_KEY = 'data-dash-muted';
const FONT = 'Outfit, system-ui, sans-serif';

const speedAt = (t) => 14 + 20 * (1 - Math.exp(-t / 150));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const shuffle = (arr) => {
    for (let i = arr.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
};
const POWERS = { magnet: 1, x2: 1, shield: 1 };

const newWorld = () => ({
    t: 0,
    clock: 0,
    dist: 0,
    speed: speedAt(0),
    score: 0,
    bits: 0,
    objs: [],
    parts: [],
    banners: [],
    nextD: 30,
    rows: 0,
    nextPower: 7,
    truckEnd: [-1e9, -1e9, -1e9],
    lastPass: [0, 1, 2],
    magnet: 0,
    x2: 0,
    shield: false,
    crash: 0,
    shake: 0,
    flash: 0,
    combo: 0,
    comboT: 0,
    milestone: 500,
    p: { lane: 0, from: 0, x: 0, prevX: 0, y: 0, vy: 0, grav: 0, air: false, slide: 0, stumbleAt: -99, hurt: 0 },
});

/* ---------- spawning: one row of obstacles at a time, always leaving a way through ---------- */

const laneBusy = (g, lane, from, to) => g.objs.some((o) => o.lane === lane && o.d < to && o.d + (o.len || 0.4) > from);
const truckNear = (g, lane, from, to) => g.objs.some((o) => o.type === 'truck' && o.lane === lane && o.d < to && o.d + o.len > from);

function spawnRow(g) {
    const d = g.nextD;
    const k = Math.min(1, g.t / 140);
    g.rows += 1;

    // a lane is still blocked if a freight car from an earlier row runs past this row
    const margin = Math.max(4, g.speed * 0.3);
    const blocked = [0, 1, 2].map((i) => g.truckEnd[i] > d - margin);
    const plan = [null, null, null];
    let want = Math.random() < 0.3 + 0.35 * k ? 2 : 1;
    if (Math.random() < 0.15 * k) want = 3;
    if (Math.random() < 0.08 || g.rows <= 2) want = g.rows <= 2 ? 1 : 0;
    shuffle([0, 1, 2]).forEach((i) => {
        if (want <= 0 || blocked[i]) return;
        const r = Math.random();
        plan[i] = r < 0.4 ? 'truck' : r < 0.7 ? 'barrier' : 'gate';
        want -= 1;
    });

    // from every lane that was open last row, a car-free lane must be at most one step away
    const passable = () => [0, 1, 2].filter((i) => !blocked[i] && plan[i] !== 'truck');
    const stranded = () => g.lastPass.find((j) => !passable().some((i) => Math.abs(i - j) <= 1));
    for (let guard = 0; guard < 3 && stranded() !== undefined; guard += 1) {
        const need = stranded();
        const fix = [0, 1, 2].filter((i) => plan[i] === 'truck' && Math.abs(i - need) <= 1).sort((a, b) => Math.abs(a - need) - Math.abs(b - need))[0];
        if (fix === undefined) break;
        plan[fix] = Math.random() < 0.5 ? 'barrier' : null;
    }
    if (stranded() !== undefined) plan.fill(null);
    const pass = passable();
    if (pass.length) g.lastPass = pass;

    plan.forEach((type, i) => {
        if (!type) return;
        const lane = i - 1;
        if (type === 'truck') {
            const len = rand(8, 15);
            // an oncoming car only where both neighbouring lanes are free of cars around where it will meet the runner
            const canMove =
                k > 0.2 &&
                Math.random() < 0.32 * k &&
                !laneBusy(g, lane, d - 42, d) &&
                [0, 1, 2].every((j) => j === i || (plan[j] !== 'truck' && !truckNear(g, j - 1, d - 42, d + 5)));
            g.objs.push({ type, lane, d, len, v: canMove ? g.speed * rand(0.22, 0.38) : 0, y0: 0, y1: 1.8 });
            g.truckEnd[i] = Math.max(g.truckEnd[i], d + len);
        } else if (type === 'barrier') {
            g.objs.push({ type, lane, d, len: 0.35, y0: 0, y1: 0.45 });
        } else {
            g.objs.push({ type, lane, d, len: 0.14, y0: 0.72, y1: 1.7 });
        }
    });

    // bits: a line along an open lane, an arc over a barrier or a low run under a gate
    const open = [0, 1, 2].filter((i) => plan[i] !== 'truck' && g.truckEnd[i] < d - 7 && !g.objs.some((o) => o.v && o.lane === i - 1));
    let coinLane = null;
    if (open.length && Math.random() < 0.72) {
        coinLane = pick(open);
        const lane = coinLane - 1;
        if (plan[coinLane] === 'barrier') {
            for (let n = 0; n < 7; n += 1) {
                const off = (n - 3) * 1.25;
                g.objs.push({ type: 'bit', lane, d: d + off, y: 0.35 + 0.95 * (1 - (off / 3.9) ** 2), len: 0.3 });
            }
        } else if (plan[coinLane] === 'gate') {
            for (let n = 0; n < 5; n += 1) g.objs.push({ type: 'bit', lane, d: d + (n - 2) * 1.5, y: 0.28, len: 0.3 });
        } else {
            for (let n = 0; n < 6; n += 1) g.objs.push({ type: 'bit', lane, d: d - 4 + n * 1.6, y: 0.45, len: 0.3 });
        }
    }

    if (g.rows >= g.nextPower) {
        const spots = open.filter((i) => plan[i] === null && i !== coinLane);
        if (spots.length) {
            g.objs.push({ type: pick(g.shield ? ['magnet', 'x2'] : ['magnet', 'x2', 'shield']), lane: pick(spots) - 1, d, y: 0.55, len: 0.4 });
            g.nextPower = g.rows + 14 + Math.floor(Math.random() * 10);
        }
    }

    g.nextD = d + Math.max(11, g.speed * 0.75) + Math.random() * 7;
}

/* ---------- player actions ---------- */

function moveLane(g, dir) {
    const p = g.p;
    const next = clamp(p.lane + dir, -1, 1);
    if (next === p.lane) {
        g.shake = Math.max(g.shake, 0.12);
        dashSfx.wall();
        return;
    }
    p.from = p.lane;
    p.lane = next;
    dashSfx.lane();
}

function jump(g) {
    const p = g.p;
    if (p.air) return;
    const air = 0.62 * (14 / g.speed) ** 0.35;
    p.vy = (4 * JUMP_PEAK) / air;
    p.grav = (8 * JUMP_PEAK) / (air * air);
    p.air = true;
    p.slide = 0;
    dashSfx.jump();
}

function slide(g) {
    const p = g.p;
    p.slide = SLIDE_T;
    if (p.air) p.vy = Math.min(p.vy, -14); // slam back down
    dashSfx.slide();
}

/* ---------- simulation ---------- */

const burst = (g, x, y, d, color, n, power = 1) => {
    for (let i = 0; i < n; i += 1) {
        g.parts.push({
            x,
            y,
            d,
            vx: rand(-1.6, 1.6) * power,
            vy: rand(0.5, 3.2) * power,
            vd: g.speed * rand(0.7, 1.05),
            life: 0,
            max: rand(0.35, 0.8),
            size: rand(0.03, 0.07),
            color,
        });
    }
};

const banner = (g, text, color = '#7cf8ff') => g.banners.push({ text, color, t: 0 });

function crash(g) {
    g.crash = 0.0001;
    g.shake = 0.6;
    burst(g, g.p.x, g.p.y + 0.5, g.dist, '#ff5f7e', 28, 1.6);
    burst(g, g.p.x, g.p.y + 0.5, g.dist, '#7cf8ff', 16, 1.2);
    dashSfx.crash();
}

function stumble(g) {
    const p = g.p;
    if (g.t - p.stumbleAt < STUMBLE_WINDOW) {
        crash(g);
        return;
    }
    p.stumbleAt = g.t;
    p.hurt = STUMBLE_WINDOW;
    g.shake = 0.3;
    banner(g, 'GLITCH! CAREFUL', '#ff5f7e');
    dashSfx.stumble();
}

function collect(g, o) {
    o.gone = true;
    const mul = g.x2 > 0 ? 2 : 1;
    if (o.type === 'bit') {
        g.bits += 1;
        g.score += 10 * mul;
        g.combo += 1;
        g.comboT = 0.7;
        burst(g, o.lane, o.y, o.d, '#ffd166', 4, 0.5);
        dashSfx.bit(g.combo);
        return;
    }
    if (o.type === 'magnet') {
        g.magnet = MAGNET_T;
        banner(g, 'BIT MAGNET', '#ff5fa2');
    } else if (o.type === 'x2') {
        g.x2 = X2_T;
        banner(g, 'DOUBLE SCORE', '#ffd166');
    } else {
        g.shield = true;
        banner(g, 'SHIELD ON', '#7cf8ff');
    }
    burst(g, o.lane, o.y, o.d, '#ffffff', 14, 0.9);
    dashSfx.power();
}

function collide(g, dt) {
    const p = g.p;
    const ph = p.slide > 0 ? SLIDE_H : RUN_H;
    const reach = P_HW + OB_HW;
    for (let i = 0; i < g.objs.length; i += 1) {
        const o = g.objs[i];
        if (o.v) o.d -= o.v * dt;
        if (o.gone) continue;
        const z0 = o.d - g.dist;

        if (o.type === 'bit' || POWERS[o.type]) {
            if (z0 < -1.2 || z0 > 16) continue;
            if (g.magnet > 0 && o.type === 'bit' && z0 < 14) o.mag = true;
            if (o.mag) {
                const a = Math.min(1, dt * 9);
                o.lane += (p.x - o.lane) * a;
                o.y += (p.y + 0.5 - o.y) * a;
                o.d += (g.dist + 0.1 - o.d) * a;
            }
            const z = o.d - g.dist;
            if (Math.abs(o.lane - p.x) < 0.5 && z > -0.5 && z < 0.5 && o.y > p.y - 0.25 && o.y < p.y + ph + 0.35) collect(g, o);
            continue;
        }

        const z1 = z0 + o.len;
        if (z0 > 0.32 || z1 < -0.32) continue;
        if (Math.abs(p.x - o.lane) >= reach) continue;
        if (p.y + ph <= o.y0 + 0.02 || p.y >= o.y1 - 0.02) continue;

        const side = Math.abs(p.prevX - o.lane) >= reach || (o.type === 'truck' && z0 < -0.25);
        if (side) {
            // clipped the side of something while changing lanes: bounce back and stumble
            const back = p.from !== p.lane ? p.from : Math.round(p.prevX);
            p.lane = back;
            p.from = back;
            p.x = p.prevX;
            burst(g, (p.x + o.lane) / 2, p.y + 0.5, g.dist, '#ff9a3d', 8, 0.7);
            stumble(g);
        } else if (g.shield) {
            g.shield = false;
            o.gone = true;
            g.flash = 1;
            g.shake = 0.35;
            burst(g, o.lane, 0.6, o.d, '#7cf8ff', 26, 1.4);
            banner(g, 'SHIELD BROKE', '#7cf8ff');
            dashSfx.shield();
        } else if (o.type === 'barrier') {
            o.gone = true;
            burst(g, o.lane, 0.3, o.d, '#ff9a3d', 16, 1);
            stumble(g);
        } else {
            crash(g);
        }
        if (g.crash) return;
    }
}

function tickEffects(g, dt) {
    g.clock += dt;
    g.parts = g.parts.filter((q) => {
        q.life += dt;
        q.x += q.vx * dt;
        q.y += q.vy * dt;
        q.vy -= 7 * dt;
        q.d += q.vd * dt;
        return q.life < q.max;
    });
    g.banners = g.banners.filter((b) => {
        b.t += dt;
        return b.t < 1.5;
    });
    g.shake = Math.max(0, g.shake - dt);
    g.flash = Math.max(0, g.flash - dt * 2.5);
}

function step(g, dt) {
    const p = g.p;
    tickEffects(g, dt);
    if (g.crash > 0) {
        g.crash += dt;
        g.speed = Math.max(0, g.speed - g.speed * dt * 5);
        g.dist += g.speed * dt;
        return;
    }
    g.t += dt;
    g.speed = speedAt(g.t);
    const dd = g.speed * dt;
    g.dist += dd;
    g.score += dd * (g.x2 > 0 ? 2 : 1);
    g.magnet = Math.max(0, g.magnet - dt);
    g.x2 = Math.max(0, g.x2 - dt);
    g.comboT -= dt;
    if (g.comboT <= 0) g.combo = 0;
    p.hurt = Math.max(0, p.hurt - dt);

    p.prevX = p.x;
    p.x += (p.lane - p.x) * Math.min(1, dt * 18);
    if (Math.abs(p.lane - p.x) < 0.004) p.x = p.lane;
    if (p.air) {
        p.vy -= p.grav * dt;
        p.y += p.vy * dt;
        if (p.y <= 0) {
            p.y = 0;
            p.vy = 0;
            p.air = false;
        }
    }
    if (p.slide > 0) p.slide = Math.max(0, p.slide - dt);

    if (g.dist >= g.milestone) {
        banner(g, `${g.milestone.toLocaleString()} M`, '#ffd166');
        dashSfx.milestone();
        g.milestone += g.milestone < 2000 ? 500 : 1000;
    }

    while (g.nextD < g.dist + ZMAX) spawnRow(g);
    collide(g, dt);
    g.objs = g.objs.filter((o) => !o.gone && o.d + o.len - g.dist > NEAR);
}

/* ---------- drawing ---------- */

const fadeAt = (z) => clamp((ZMAX - z) / 28, 0, 1);

function poly(ctx, pts, fill) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
}

function rrect(ctx, x, y, w, h, r) {
    const rad = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
}

function line(ctx, a, b) {
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
}

/** Draws the faces of a box that face the camera. Returns the front face rectangle (null if it is behind the camera). */
function box(ctx, V, b, c) {
    const { x0, x1, y0, y1 } = b;
    const cut = b.z0 < CLIP;
    const z0 = Math.max(b.z0, CLIP);
    const { z1 } = b;
    if (z1 <= z0) return null;
    const P = V.proj;
    if (c.top && y1 < CH) poly(ctx, [P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], c.top);
    if (c.side) {
        if (x0 > V.camX) poly(ctx, [P(x0, y0, z0), P(x0, y1, z0), P(x0, y1, z1), P(x0, y0, z1)], c.side);
        if (x1 < V.camX) poly(ctx, [P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)], c.side);
    }
    if (cut) return null;
    const [ax, ay] = P(x0, y1, z0);
    const [bx, by] = P(x1, y0, z0);
    const f = { x: ax, y: ay, w: bx - ax, h: by - ay };
    if (c.front) {
        ctx.fillStyle = c.front;
        ctx.fillRect(f.x, f.y, f.w, f.h);
    }
    return f;
}

const seeded = (seed) => {
    let s = seed;
    return () => {
        s = (s + 0x6d2b79f5) | 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};

/** The sky, sun and skyline above the horizon, painted once per canvas size. */
function makeSky(W, H, dpr) {
    const w = Math.ceil(W + 60);
    const h = Math.ceil(H * 0.3) + 2;
    const c = document.createElement('canvas');
    c.width = Math.ceil(w * dpr);
    c.height = Math.ceil(h * dpr);
    const x = c.getContext('2d');
    x.scale(dpr, dpr);
    const sky = x.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#04050f');
    sky.addColorStop(0.55, '#130a33');
    sky.addColorStop(1, '#3d0f5c');
    x.fillStyle = sky;
    x.fillRect(0, 0, w, h);

    const r = seeded(7);
    for (let i = 0; i < 70; i += 1) {
        x.fillStyle = `rgba(255,255,255,${0.15 + r() * 0.6})`;
        x.fillRect(r() * w, r() * h * 0.7, r() < 0.15 ? 1.6 : 1, r() < 0.15 ? 1.6 : 1);
    }

    // a striped neon sun sitting on the horizon
    const sr = Math.min(w * 0.2, h * 0.75);
    const sx = w / 2;
    const sy = h;
    const sun = x.createLinearGradient(0, sy - sr, 0, sy);
    sun.addColorStop(0, '#ffe680');
    sun.addColorStop(0.5, '#ff8a5c');
    sun.addColorStop(1, '#ff2e97');
    x.save();
    x.shadowColor = 'rgba(255, 70, 160, 0.8)';
    x.shadowBlur = 40;
    x.fillStyle = sun;
    x.beginPath();
    x.arc(sx, sy, sr, Math.PI, 0);
    x.fill();
    x.restore();
    x.fillStyle = sky;
    for (let i = 0; i < 6; i += 1) {
        const yy = sy - sr * 0.55 + i * sr * 0.1;
        x.fillRect(sx - sr, yy, sr * 2, 1 + i * 1.3);
    }

    // two layers of city blocks
    const layers = [
        { color: '#1c1046', rim: 'rgba(255, 95, 162, 0.35)', min: 0.18, max: 0.5, win: 0.12 },
        { color: '#090a1f', rim: 'rgba(124, 248, 255, 0.35)', min: 0.08, max: 0.34, win: 0.25 },
    ];
    layers.forEach((L) => {
        let bx = -10;
        while (bx < w) {
            const bw = 12 + r() * 30;
            const bh = h * (L.min + r() * (L.max - L.min));
            x.fillStyle = L.color;
            x.fillRect(bx, h - bh, bw, bh);
            x.fillStyle = L.rim;
            x.fillRect(bx, h - bh, bw, 1);
            for (let wy = h - bh + 4; wy < h - 3; wy += 5) {
                for (let wx = bx + 3; wx < bx + bw - 3; wx += 5) {
                    if (r() < L.win) {
                        x.fillStyle = r() < 0.5 ? 'rgba(124,248,255,0.55)' : 'rgba(255,209,102,0.45)';
                        x.fillRect(wx, wy, 1.6, 1.6);
                    }
                }
            }
            bx += bw + r() * 4;
        }
    });
    return c;
}

function drawTruck(ctx, V, o, z0) {
    const L = o.lane;
    const z1 = z0 + o.len;
    const moving = o.v > 0;
    const P = V.proj;
    const cut = z0 < CLIP;

    if (moving && !cut) {
        // headlight beams on the road warn that this one is coming at you
        const beam = ctx.createLinearGradient(...P(L, 0, z0), ...P(L, 0, Math.max(CLIP, z0 - 8)));
        beam.addColorStop(0, 'rgba(255, 220, 140, 0.32)');
        beam.addColorStop(1, 'rgba(255, 220, 140, 0)');
        poly(ctx, [P(L - 0.3, 0, z0), P(L + 0.3, 0, z0), P(L + 0.62, 0, Math.max(CLIP, z0 - 8)), P(L - 0.62, 0, Math.max(CLIP, z0 - 8))], beam);
    }

    box(ctx, V, { x0: L - 0.4, x1: L + 0.4, y0: 0, y1: 0.16, z0: z0 + 0.4, z1: z1 - 0.4 }, { side: '#04050c' });
    const pal = moving
        ? { top: '#4a2a1a', side: '#2a160e', front: '#3a1e12', stripe: '#ffb648' }
        : { top: '#232a66', side: '#121637', front: '#1a1f4d', stripe: '#7cf8ff' };
    const f = box(ctx, V, { x0: L - 0.46, x1: L + 0.46, y0: 0.16, y1: 1.8, z0, z1 }, { top: pal.top, side: pal.side, front: pal.front });

    // trim and stripes are thin quads lying on the faces (not stroked lines), so they keep
    // the right size in perspective even when the car is right beside the camera
    const zz0 = Math.max(z0, CLIP);
    const sideX = L - 0.46 > V.camX ? L - 0.46 : L + 0.46 < V.camX ? L + 0.46 : null;
    const alpha = ctx.globalAlpha;
    if (sideX !== null) {
        const band = (ya, yb, za, zb, fill) => poly(ctx, [P(sideX, ya, za), P(sideX, yb, za), P(sideX, yb, zb), P(sideX, ya, zb)], fill);
        for (let z = z0 + 2.4; z < z1 - 0.3; z += 2.4) if (z > zz0) band(0.16, 1.8, z, z + 0.06, 'rgba(255,255,255,0.07)');
        band(1.02, 1.08, zz0, z1, pal.stripe);
        ctx.globalAlpha = alpha * 0.5;
        band(1.6, 1.64, zz0, z1, pal.stripe);
    }
    ctx.globalAlpha = alpha * 0.6;
    poly(ctx, [P(L - 0.04, 1.8, zz0), P(L + 0.04, 1.8, zz0), P(L + 0.04, 1.8, z1), P(L - 0.04, 1.8, z1)], pal.stripe);
    ctx.globalAlpha = alpha;
    if (!f) return;

    const { x, y, w, h } = f;
    if (moving) {
        // cab: windshield, headlights and a flashing beacon
        const glass = ctx.createLinearGradient(0, y + h * 0.08, 0, y + h * 0.4);
        glass.addColorStop(0, '#ffcf7a');
        glass.addColorStop(1, '#6a3412');
        ctx.fillStyle = glass;
        rrect(ctx, x + w * 0.1, y + h * 0.08, w * 0.8, h * 0.32, w * 0.06);
        ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        for (let i = 0; i < 4; i += 1) ctx.fillRect(x + w * 0.2, y + h * (0.55 + i * 0.07), w * 0.6, Math.max(1, h * 0.025));
        [0.17, 0.83].forEach((fx) => {
            const cx = x + w * fx;
            const cy = y + h * 0.86;
            ctx.fillStyle = 'rgba(255, 230, 160, 0.3)';
            ctx.beginPath();
            ctx.arc(cx, cy, w * 0.17, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#fff6d8';
            ctx.beginPath();
            ctx.arc(cx, cy, w * 0.07, 0, Math.PI * 2);
            ctx.fill();
        });
        if (Math.floor(V.clock * 6) % 2 === 0) {
            ctx.fillStyle = '#ff4d4d';
            ctx.fillRect(x + w * 0.42, y - h * 0.05, w * 0.16, h * 0.05);
        }
    } else {
        // the back of a freight car: doors, a logo and tail lights
        ctx.strokeStyle = 'rgba(124,248,255,0.25)';
        ctx.lineWidth = Math.max(1, w * 0.012);
        ctx.strokeRect(x + w * 0.08, y + h * 0.08, w * 0.84, h * 0.8);
        line(ctx, [x + w / 2, y + h * 0.08], [x + w / 2, y + h * 0.88]);
        const hx = x + w / 2;
        const hy = y + h * 0.4;
        const hr = w * 0.13;
        ctx.strokeStyle = '#7cf8ff';
        ctx.lineWidth = Math.max(1, w * 0.025);
        ctx.beginPath();
        for (let i = 0; i < 6; i += 1) {
            const a = (Math.PI / 3) * i + Math.PI / 6;
            ctx[i ? 'lineTo' : 'moveTo'](hx + Math.cos(a) * hr, hy + Math.sin(a) * hr);
        }
        ctx.closePath();
        ctx.stroke();
        ctx.fillStyle = '#ff3b5c';
        ctx.fillRect(x + w * 0.1, y + h * 0.9, w * 0.14, h * 0.05);
        ctx.fillRect(x + w * 0.76, y + h * 0.9, w * 0.14, h * 0.05);
    }
    ctx.strokeStyle = pal.stripe;
    ctx.lineWidth = Math.max(1, w * 0.015);
    ctx.strokeRect(x, y, w, h);
}

function drawBarrier(ctx, V, o, z0) {
    const L = o.lane;
    const f = box(ctx, V, { x0: L - 0.44, x1: L + 0.44, y0: 0, y1: 0.45, z0, z1: z0 + o.len }, { top: '#ffb15c', side: '#6d1630' });
    if (!f) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(f.x, f.y, f.w, f.h);
    ctx.clip();
    const grad = ctx.createLinearGradient(0, f.y, 0, f.y + f.h);
    grad.addColorStop(0, '#ff4f6d');
    grad.addColorStop(1, '#a8102e');
    ctx.fillStyle = grad;
    ctx.fillRect(f.x, f.y, f.w, f.h);
    ctx.fillStyle = 'rgba(255, 214, 90, 0.9)';
    const sw = f.w / 7;
    for (let i = -2; i < 9; i += 2) {
        ctx.beginPath();
        ctx.moveTo(f.x + i * sw, f.y + f.h);
        ctx.lineTo(f.x + (i + 1) * sw, f.y + f.h);
        ctx.lineTo(f.x + (i + 1) * sw + f.h, f.y);
        ctx.lineTo(f.x + i * sw + f.h, f.y);
        ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = Math.max(1, f.h * 0.08);
    line(ctx, [f.x, f.y], [f.x + f.w, f.y]);
}

function drawGate(ctx, V, o, z0) {
    const L = o.lane;
    const z1 = z0 + o.len;
    [L - 0.5, L + 0.43].forEach((px) => box(ctx, V, { x0: px, x1: px + 0.07, y0: 0, y1: 1.72, z0, z1 }, { top: '#6670c0', side: '#262b5a', front: '#4b5398' }));
    const f = box(ctx, V, { x0: L - 0.47, x1: L + 0.47, y0: 0.72, y1: 1.7, z0, z1 }, { top: 'rgba(255, 130, 200, 0.7)', side: 'rgba(120, 20, 90, 0.8)' });
    if (!f) return;
    const grad = ctx.createLinearGradient(f.x, f.y, f.x + f.w, f.y + f.h);
    grad.addColorStop(0, 'rgba(255, 46, 120, 0.82)');
    grad.addColorStop(1, 'rgba(150, 40, 255, 0.72)');
    ctx.fillStyle = grad;
    ctx.fillRect(f.x, f.y, f.w, f.h);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    const gap = Math.max(3, f.h / 9);
    for (let yy = f.y + gap / 2; yy < f.y + f.h; yy += gap) ctx.fillRect(f.x, yy, f.w, Math.max(1, gap * 0.25));
    if (f.w > 38) {
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.font = `800 ${Math.round(f.h * 0.36)}px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('403', f.x + f.w / 2, f.y + f.h * 0.48);
    }
    ctx.strokeStyle = '#ffe1f0';
    ctx.lineWidth = Math.max(1.5, f.h * 0.06);
    line(ctx, [f.x, f.y + f.h], [f.x + f.w, f.y + f.h]);
}

function hexPath(ctx, cx, cy, r, sx = 1) {
    ctx.beginPath();
    for (let i = 0; i < 6; i += 1) {
        const a = (Math.PI / 3) * i - Math.PI / 2;
        ctx[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r * sx, cy + Math.sin(a) * r);
    }
    ctx.closePath();
}

function drawBit(ctx, V, o, z) {
    const [sx, sy] = V.proj(o.lane, o.y, z);
    const r = (0.15 * V.FX) / (z + CB);
    if (r < 0.7) return;
    if (r > 3) {
        ctx.fillStyle = 'rgba(255, 209, 102, 0.2)';
        ctx.beginPath();
        ctx.arc(sx, sy, r * 2, 0, Math.PI * 2);
        ctx.fill();
    }
    const spin = Math.max(0.22, Math.abs(Math.cos(V.clock * 4 + o.d * 0.6)));
    ctx.fillStyle = '#ffc940';
    hexPath(ctx, sx, sy, r, spin);
    ctx.fill();
    if (r < 3) return;
    ctx.strokeStyle = 'rgba(140, 70, 0, 0.6)';
    ctx.lineWidth = Math.max(1, r * 0.18);
    hexPath(ctx, sx, sy, r * 0.55, spin);
    ctx.stroke();
}

const POWER_COLORS = { magnet: '#ff5fa2', x2: '#ffd166', shield: '#7cf8ff' };

function drawPower(ctx, V, o, z) {
    const y = o.y + Math.sin(V.clock * 3 + o.d) * 0.1;
    const [sx, sy] = V.proj(o.lane, y, z);
    const s = V.FX / (z + CB);
    const r = 0.3 * s;
    if (r < 1) return;
    const color = POWER_COLORS[o.type];
    const beam = ctx.createLinearGradient(0, sy - s * 2.4, 0, sy);
    beam.addColorStop(0, 'rgba(255,255,255,0)');
    beam.addColorStop(1, `${color}55`);
    ctx.fillStyle = beam;
    ctx.fillRect(sx - r * 0.45, sy - s * 2.4, r * 0.9, s * 2.4);
    ctx.fillStyle = 'rgba(8, 10, 30, 0.85)';
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.2, r * 0.16);
    ctx.beginPath();
    ctx.arc(sx, sy, r, V.clock * 3, V.clock * 3 + Math.PI * 1.6);
    ctx.stroke();
    ctx.lineWidth = Math.max(1.2, r * 0.14);
    if (o.type === 'magnet') {
        ctx.beginPath();
        ctx.arc(sx, sy - r * 0.05, r * 0.38, Math.PI, 0, true);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(sx - r * 0.38, sy - r * 0.05);
        ctx.lineTo(sx - r * 0.38, sy - r * 0.4);
        ctx.moveTo(sx + r * 0.38, sy - r * 0.05);
        ctx.lineTo(sx + r * 0.38, sy - r * 0.4);
        ctx.stroke();
    } else if (o.type === 'x2') {
        ctx.fillStyle = color;
        ctx.font = `800 ${Math.round(r * 0.9)}px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('x2', sx, sy + r * 0.04);
    } else {
        hexPath(ctx, sx, sy, r * 0.5);
        ctx.stroke();
    }
}

function drawRunner(ctx, g, V) {
    const p = g.p;
    const u = V.FX / CB;
    const [gx, gy] = V.proj(p.x, 0, 0);
    const lift = clamp(1 - p.y / 1.8, 0.3, 1);
    ctx.fillStyle = `rgba(0, 0, 0, ${0.5 * lift})`;
    ctx.beginPath();
    ctx.ellipse(gx, gy, 0.32 * u * lift, 0.07 * u * lift, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(124, 248, 255, ${0.12 * lift})`;
    ctx.beginPath();
    ctx.ellipse(gx, gy, 0.5 * u * lift, 0.1 * u * lift, 0, 0, Math.PI * 2);
    ctx.fill();

    const [bx, by] = V.proj(p.x, p.y, 0);
    ctx.save();
    ctx.translate(bx, by);
    const fall = g.crash ? Math.min(1.5, g.crash * 4) : 0;
    ctx.rotate((p.lane - p.x) * 0.35 + fall * (p.lane >= 0 ? 1 : -1));
    if (p.hurt > 0 && Math.floor(g.clock * 14) % 2 === 0) ctx.globalAlpha = 0.45;

    const run = g.dist * 1.2;
    const sliding = p.slide > 0 && !p.air;
    const body = '#262c66';
    const dark = '#141838';
    const rim = 'rgba(124, 248, 255, 0.75)';
    const pulse = 0.6 + 0.4 * Math.sin(g.clock * 8);

    if (sliding) {
        ctx.strokeStyle = 'rgba(124,248,255,0.35)';
        ctx.lineWidth = Math.max(1, u * 0.02);
        for (let i = 0; i < 3; i += 1) line(ctx, [-0.3 * u, -(0.1 + i * 0.1) * u], [-0.55 * u, -(0.1 + i * 0.1) * u]);
        ctx.fillStyle = dark;
        rrect(ctx, -0.12 * u, -0.5 * u, 0.24 * u, 0.16 * u, 0.06 * u);
        ctx.fill();
        ctx.fillStyle = body;
        rrect(ctx, -0.25 * u, -0.4 * u, 0.5 * u, 0.36 * u, 0.12 * u);
        ctx.fill();
        ctx.strokeStyle = rim;
        ctx.lineWidth = Math.max(1, u * 0.015);
        ctx.stroke();
        ctx.fillStyle = `rgba(124, 248, 255, ${0.5 + 0.4 * pulse})`;
        rrect(ctx, -0.15 * u, -0.33 * u, 0.3 * u, 0.2 * u, 0.05 * u);
        ctx.fill();
        ctx.fillStyle = dark;
        ctx.fillRect(-0.2 * u, -0.06 * u, 0.12 * u, 0.06 * u);
        ctx.fillRect(0.08 * u, -0.06 * u, 0.12 * u, 0.06 * u);
    } else {
        const legLift = (s) => (p.air ? 0.16 : Math.max(0, s) * 0.17);
        const sw = Math.sin(run);
        [
            [-0.13, legLift(sw)],
            [0.01, legLift(-sw)],
        ].forEach(([lx, up]) => {
            ctx.fillStyle = dark;
            rrect(ctx, lx * u, -0.46 * u, 0.12 * u, (0.46 - up) * u, 0.04 * u);
            ctx.fill();
            ctx.fillStyle = '#7cf8ff';
            ctx.fillRect(lx * u, -(up + 0.05) * u, 0.12 * u, 0.05 * u);
        });
        // arms swing against the legs
        ctx.fillStyle = dark;
        rrect(ctx, -0.32 * u, (-0.84 + sw * 0.05) * u, 0.1 * u, 0.32 * u, 0.04 * u);
        ctx.fill();
        rrect(ctx, 0.22 * u, (-0.84 - sw * 0.05) * u, 0.1 * u, 0.32 * u, 0.04 * u);
        ctx.fill();
        const torso = ctx.createLinearGradient(0, -0.88 * u, 0, -0.42 * u);
        torso.addColorStop(0, '#323a86');
        torso.addColorStop(1, '#171b44');
        ctx.fillStyle = torso;
        rrect(ctx, -0.22 * u, -0.88 * u, 0.44 * u, 0.46 * u, 0.1 * u);
        ctx.fill();
        ctx.strokeStyle = rim;
        ctx.lineWidth = Math.max(1, u * 0.014);
        ctx.stroke();
        // glowing data pack on the back
        ctx.fillStyle = '#0b0e2a';
        rrect(ctx, -0.15 * u, -0.82 * u, 0.3 * u, 0.3 * u, 0.06 * u);
        ctx.fill();
        for (let i = 0; i < 3; i += 1) {
            ctx.fillStyle = `rgba(124, 248, 255, ${0.35 + 0.55 * ((Math.sin(g.clock * 9 - i) + 1) / 2)})`;
            ctx.fillRect(-0.1 * u, (-0.77 + i * 0.08) * u, 0.2 * u, 0.035 * u);
        }
        if (p.air) {
            const flame = ctx.createLinearGradient(0, -0.52 * u, 0, -0.2 * u);
            flame.addColorStop(0, 'rgba(255, 95, 162, 0.9)');
            flame.addColorStop(1, 'rgba(255, 180, 70, 0)');
            ctx.fillStyle = flame;
            ctx.beginPath();
            ctx.moveTo(-0.08 * u, -0.52 * u);
            ctx.lineTo(0.08 * u, -0.52 * u);
            ctx.lineTo(0, (-0.2 + 0.05 * pulse) * u);
            ctx.fill();
        }
        // helmet, visor glints at the edges, antenna
        ctx.fillStyle = body;
        rrect(ctx, -0.15 * u, -1.13 * u, 0.3 * u, 0.26 * u, 0.11 * u);
        ctx.fill();
        ctx.fillStyle = '#7cf8ff';
        ctx.fillRect(-0.16 * u, -1.03 * u, 0.03 * u, 0.08 * u);
        ctx.fillRect(0.13 * u, -1.03 * u, 0.03 * u, 0.08 * u);
        ctx.strokeStyle = '#8e97d8';
        ctx.lineWidth = Math.max(1, u * 0.012);
        line(ctx, [0.06 * u, -1.12 * u], [0.1 * u, -1.25 * u]);
        ctx.fillStyle = '#ff5fa2';
        ctx.beginPath();
        ctx.arc(0.1 * u, -1.26 * u, 0.03 * u, 0, Math.PI * 2);
        ctx.fill();
    }

    if (g.shield) {
        const cy = sliding ? -0.25 * u : -0.58 * u;
        const rad = (sliding ? 0.5 : 0.74) * u;
        const glow = ctx.createRadialGradient(0, cy, rad * 0.4, 0, cy, rad);
        glow.addColorStop(0, 'rgba(124, 248, 255, 0)');
        glow.addColorStop(1, 'rgba(124, 248, 255, 0.2)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, cy, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(124, 248, 255, ${0.5 + 0.3 * pulse})`;
        ctx.lineWidth = Math.max(1.2, u * 0.012);
        ctx.setLineDash([u * 0.1, u * 0.06]);
        ctx.lineDashOffset = -g.clock * u * 0.4;
        ctx.beginPath();
        ctx.arc(0, cy, rad, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
    }
    if (g.magnet > 0) {
        ctx.strokeStyle = `rgba(255, 95, 162, ${0.35 + 0.35 * pulse})`;
        ctx.lineWidth = Math.max(1, u * 0.02);
        const r0 = 0.5 + 0.08 * pulse;
        ctx.beginPath();
        ctx.arc(0, -0.55 * u, r0 * u, Math.PI * 0.8, Math.PI * 1.2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, -0.55 * u, r0 * u, -Math.PI * 0.2, Math.PI * 0.2);
        ctx.stroke();
    }
    ctx.restore();
}

/** Everything that only depends on the canvas size: the sky picture and the fixed gradients. */
function makeView(ctx, W, H, dpr) {
    const HY = H * 0.3;
    const ground = ctx.createLinearGradient(0, HY, 0, H);
    ground.addColorStop(0, '#1d0a3d');
    ground.addColorStop(0.25, '#0b0720');
    ground.addColorStop(1, '#05040e');
    const haze = ctx.createLinearGradient(0, HY - 24, 0, HY + 40);
    haze.addColorStop(0, 'rgba(255, 70, 170, 0)');
    haze.addColorStop(0.4, 'rgba(255, 70, 170, 0.35)');
    haze.addColorStop(1, 'rgba(255, 70, 170, 0)');
    const road = ctx.createLinearGradient(0, HY, 0, H);
    road.addColorStop(0, '#1b1550');
    road.addColorStop(1, '#0a0b22');
    return { W, H, sky: makeSky(W, H, dpr), ground, haze, road };
}

function render(ctx, g, view) {
    const { W, H, sky } = view;
    const p = g.p;
    const camX = p.x * 0.55;
    const HY = H * 0.3;
    const GY = H * 0.86;
    const FX = (Math.min(0.84 * W, 0.8 * H) * CB) / 3;
    const FY = ((GY - HY) * CB) / CH;
    const cx = W / 2;
    const proj = (x, y, z) => {
        const s = 1 / (z + CB);
        return [cx + (x - camX) * FX * s, HY + (CH - y) * FY * s];
    };
    const V = { proj, camX, FX, clock: g.clock };

    ctx.save();
    if (g.shake > 0) ctx.translate((Math.random() - 0.5) * g.shake * 18, (Math.random() - 0.5) * g.shake * 18);

    // sky and ground
    if (sky) ctx.drawImage(sky, -30 - camX * 16, 0, W + 60, HY + 2);
    ctx.fillStyle = view.ground;
    ctx.fillRect(-20, HY, W + 40, H - HY + 20);
    ctx.fillStyle = view.haze;
    ctx.fillRect(-20, HY - 24, W + 40, 64);

    // grid floor
    ctx.lineWidth = 1;
    const off5 = g.dist % 5;
    for (let m = 0; m < 19; m += 1) {
        const z = m * 5 - off5;
        if (z + CB < 1) continue;
        const [, y] = proj(0, 0, z);
        ctx.strokeStyle = `rgba(255, 70, 200, ${0.32 * fadeAt(z)})`;
        line(ctx, [-20, y], [W + 20, y]);
    }
    ctx.strokeStyle = 'rgba(255, 70, 200, 0.22)';
    for (let k = 1; k <= 9; k += 1) {
        [-1, 1].forEach((sgn) => {
            const x = sgn * (1.6 + k * 1.5);
            line(ctx, proj(x, 0, NEAR + 1), proj(x, 0, ZMAX));
        });
    }

    // the road
    poly(ctx, [proj(-1.55, 0, ZMAX), proj(1.55, 0, ZMAX), proj(1.55, 0, NEAR + 1), proj(-1.55, 0, NEAR + 1)], view.road);
    const off3 = g.dist % 3;
    for (let m = 0; m < 30; m += 1) {
        const z = m * 3 - off3;
        if (z + CB < 1.5) continue;
        poly(ctx, [proj(-1.55, 0, z), proj(1.55, 0, z), proj(1.55, 0, z + 1.5), proj(-1.55, 0, z + 1.5)], 'rgba(124, 248, 255, 0.035)');
    }
    const off6 = g.dist % 6;
    [-0.5, 0.5].forEach((lx) => {
        for (let m = 0; m < 16; m += 1) {
            const z0 = m * 6 - off6;
            if (z0 + CB < 1.5) continue;
            const a = fadeAt(z0);
            poly(ctx, [proj(lx - 0.025, 0, z0), proj(lx + 0.025, 0, z0), proj(lx + 0.025, 0, z0 + 2.4), proj(lx - 0.025, 0, z0 + 2.4)], `rgba(190, 205, 255, ${0.5 * a})`);
        }
    });
    [-1.55, 1.55].forEach((ex) => {
        ctx.strokeStyle = 'rgba(124, 248, 255, 0.22)';
        ctx.lineWidth = 6;
        line(ctx, proj(ex, 0, NEAR + 1), proj(ex, 0, ZMAX));
        ctx.strokeStyle = '#7cf8ff';
        ctx.lineWidth = 2;
        line(ctx, proj(ex, 0, NEAR + 1), proj(ex, 0, ZMAX));
    });

    // roadside pylons and the odd gateway arch
    const off10 = g.dist % 10;
    for (let m = 17; m >= 0; m -= 1) {
        const z = m * 10 - off10;
        if (z + CB < 1.2) continue;
        const a = fadeAt(z);
        const idx = Math.round((g.dist + z) / 10);
        const s = FX / (z + CB);
        [-1.95, 1.95].forEach((px, side) => {
            const color = (idx + side) % 2 ? '255, 95, 162' : '124, 248, 255';
            ctx.strokeStyle = `rgba(150, 160, 230, ${0.5 * a})`;
            ctx.lineWidth = clamp(s * 0.04, 1, 6);
            line(ctx, proj(px, 0, z), proj(px, 1.5, z));
            const [tx, ty] = proj(px, 1.55, z);
            ctx.fillStyle = `rgba(${color}, ${0.25 * a})`;
            ctx.beginPath();
            ctx.arc(tx, ty, s * 0.16, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = `rgba(${color}, ${a})`;
            ctx.beginPath();
            ctx.arc(tx, ty, Math.max(1, s * 0.055), 0, Math.PI * 2);
            ctx.fill();
        });
    }
    const off80 = g.dist % 80;
    for (let m = 1; m >= 0; m -= 1) {
        const z = m * 80 - off80 + 40;
        if (z + CB < 2 || z > ZMAX) continue;
        const a = fadeAt(z);
        const s = FX / (z + CB);
        ctx.strokeStyle = `rgba(255, 95, 162, ${0.85 * a})`;
        ctx.lineWidth = clamp(s * 0.08, 1.5, 10);
        ctx.beginPath();
        const l0 = proj(-1.95, 0, z);
        const l1 = proj(-1.95, 3, z);
        const r1 = proj(1.95, 3, z);
        const r0 = proj(1.95, 0, z);
        ctx.moveTo(l0[0], l0[1]);
        ctx.lineTo(l1[0], l1[1]);
        ctx.lineTo(r1[0], r1[1]);
        ctx.lineTo(r0[0], r0[1]);
        ctx.stroke();
        ctx.strokeStyle = `rgba(124, 248, 255, ${0.6 * a})`;
        ctx.lineWidth = clamp(s * 0.03, 1, 5);
        line(ctx, proj(-1.95, 2.8, z), proj(1.95, 2.8, z));
    }

    // obstacles, pickups and the runner, far to near
    const items = [];
    g.objs.forEach((o) => {
        const z = o.d - g.dist;
        if (z < ZMAX && !o.gone) items.push([z, o]);
    });
    items.push([0.05, null]);
    items.sort((a, b) => b[0] - a[0]);
    items.forEach(([z, o]) => {
        if (!o) {
            drawRunner(ctx, g, V);
            return;
        }
        ctx.globalAlpha = fadeAt(z);
        if (o.type === 'truck') drawTruck(ctx, V, o, z);
        else if (o.type === 'barrier') drawBarrier(ctx, V, o, z);
        else if (o.type === 'gate') drawGate(ctx, V, o, z);
        else if (o.type === 'bit') drawBit(ctx, V, o, z);
        else drawPower(ctx, V, o, z);
        ctx.globalAlpha = 1;
    });

    g.parts.forEach((q) => {
        const z = q.d - g.dist;
        if (z + CB < 0.8) return;
        const [sx, sy] = proj(q.x, q.y, z);
        ctx.globalAlpha = clamp(1 - q.life / q.max, 0, 1);
        ctx.fillStyle = q.color;
        const r = Math.max(1, (q.size * FX) / (z + CB));
        ctx.fillRect(sx - r / 2, sy - r / 2, r, r);
    });
    ctx.globalAlpha = 1;

    // speed streaks once it gets fast
    if (!g.crash && g.speed > 21) {
        const n = Math.floor((g.speed - 21) * 1.2);
        ctx.strokeStyle = 'rgba(200, 230, 255, 0.16)';
        ctx.lineWidth = 1;
        for (let i = 0; i < n; i += 1) {
            const ang = Math.random() * Math.PI * 2;
            const r0 = rand(0.5, 0.75) * Math.max(W, H);
            const r1 = r0 + rand(30, 90);
            line(ctx, [cx + Math.cos(ang) * r0, HY + Math.sin(ang) * r0 * 0.8], [cx + Math.cos(ang) * r1, HY + Math.sin(ang) * r1 * 0.8]);
        }
    }
    ctx.restore();

    if (p.hurt > 0 || g.crash) {
        const a = g.crash ? 0.5 : (p.hurt / STUMBLE_WINDOW) * 0.45;
        const vig = ctx.createRadialGradient(cx, H * 0.55, Math.min(W, H) * 0.3, cx, H * 0.55, Math.max(W, H) * 0.75);
        vig.addColorStop(0, 'rgba(255, 40, 80, 0)');
        vig.addColorStop(1, `rgba(255, 40, 80, ${a})`);
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, W, H);
    }
    if (g.flash > 0) {
        ctx.fillStyle = `rgba(200, 250, 255, ${g.flash * 0.35})`;
        ctx.fillRect(0, 0, W, H);
    }

    // banners: the newest pops in near the top
    const b = g.banners[g.banners.length - 1];
    if (b) {
        const pop = Math.min(1, b.t / 0.18);
        const a = b.t < 1.1 ? 1 : 1 - (b.t - 1.1) / 0.4;
        const size = Math.round(Math.min(W * 0.075, 34) * (0.7 + 0.3 * pop));
        ctx.globalAlpha = clamp(a, 0, 1);
        ctx.font = `900 ${size}px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = Math.max(3, size * 0.16);
        ctx.strokeStyle = 'rgba(5, 4, 20, 0.85)';
        ctx.strokeText(b.text, cx, HY * 0.62 + (1 - pop) * 12);
        ctx.fillStyle = b.color;
        ctx.fillText(b.text, cx, HY * 0.62 + (1 - pop) * 12);
        ctx.globalAlpha = 1;
    }
}

/* ---------- React shell ---------- */

const HUD0 = { score: 0, bits: 0, magnet: 0, x2: 0, shield: false };

const DataDash = () => {
    const wrapRef = useRef(null);
    const canvasRef = useRef(null);
    const gRef = useRef(newWorld());
    const phaseRef = useRef('ready');
    const swipeRef = useRef(null);
    const finishRef = useRef(() => {});
    const [phase, setPhaseState] = useState('ready');
    const [hud, setHud] = useState(HUD0);
    const [best, setBest] = useState(0);
    const [result, setResult] = useState(null);
    const [muted, setMuted] = useState(false);

    const setPhase = useCallback((next) => {
        phaseRef.current = next;
        setPhaseState(next);
    }, []);

    useEffect(() => {
        try {
            setBest(Number(localStorage.getItem(BEST_KEY)) || 0);
            setMuted(localStorage.getItem(MUTE_KEY) === '1');
        } catch {
            /* storage blocked: play without saving */
        }
    }, []);

    useEffect(() => {
        setDashMuted(muted);
    }, [muted]);

    const toggleMute = () => {
        const next = !muted;
        setMuted(next);
        try {
            localStorage.setItem(MUTE_KEY, next ? '1' : '0');
        } catch {
            /* ignore */
        }
    };

    const start = useCallback(() => {
        unlockDashAudio();
        gRef.current = newWorld();
        banner(gRef.current, 'GO!', '#7cf8ff');
        setHud(HUD0);
        setResult(null);
        setPhase('play');
        dashSfx.start();
    }, [setPhase]);

    const pause = useCallback(() => {
        if (phaseRef.current === 'play' && !gRef.current.crash) setPhase('paused');
    }, [setPhase]);

    const resume = useCallback(() => {
        if (phaseRef.current === 'paused') {
            unlockDashAudio();
            setPhase('play');
        }
    }, [setPhase]);

    const act = useCallback((action) => {
        const g = gRef.current;
        if (phaseRef.current !== 'play' || g.crash) return;
        unlockDashAudio();
        if (action === 'left') moveLane(g, -1);
        else if (action === 'right') moveLane(g, 1);
        else if (action === 'jump') jump(g);
        else slide(g);
    }, []);

    finishRef.current = () => {
        const g = gRef.current;
        const score = Math.floor(g.score);
        let prev = 0;
        try {
            prev = Number(localStorage.getItem(BEST_KEY)) || 0;
            if (score > prev) localStorage.setItem(BEST_KEY, String(score));
        } catch {
            /* ignore */
        }
        const top = Math.max(prev, score);
        setBest(top);
        setResult({ score, dist: Math.floor(g.dist), bits: g.bits, best: top, isBest: score > prev && score > 0 });
        setPhase('over');
    };

    // the loop: always running so the ready screen and the crash keep moving
    useEffect(() => {
        const canvas = canvasRef.current;
        const wrap = wrapRef.current;
        const ctx = canvas.getContext('2d');
        let W = 1;
        let H = 1;
        let dpr = 1;
        let view = null;
        let visible = true;
        let dirty = true;
        let raf = 0;
        let last = performance.now();
        let hudAt = 0;
        let hudKey = '';

        const resize = () => {
            const r = wrap.getBoundingClientRect();
            W = Math.max(1, r.width);
            H = Math.max(1, r.height);
            const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
            dpr = Math.min(coarse ? 1.5 : 2, window.devicePixelRatio || 1);
            canvas.width = Math.round(W * dpr);
            canvas.height = Math.round(H * dpr);
            view = makeView(ctx, W, H, dpr);
            dirty = true;
        };
        resize();
        const ro = new ResizeObserver(resize);
        ro.observe(wrap);
        const io = new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;
        });
        io.observe(wrap);

        const frame = (now) => {
            raf = requestAnimationFrame(frame);
            const dt = Math.min(0.05, (now - last) / 1000);
            last = now;
            const g = gRef.current;
            const ph = phaseRef.current;
            if (!visible && ph !== 'play') return;
            if (ph === 'play') {
                const n = Math.max(1, Math.ceil((g.speed * dt) / 0.3));
                for (let i = 0; i < n; i += 1) step(g, dt / n);
                if (g.crash > 1.1) finishRef.current();
            } else if (ph === 'over') {
                step(g, dt);
            } else if (ph === 'ready') {
                tickEffects(g, dt);
                g.dist += 9 * dt;
            }
            // a paused game or a finished crash is a still picture: draw it once, then rest
            const still = ph === 'paused' || (ph === 'over' && g.speed < 0.05 && !g.parts.length && !g.banners.length && !g.shake);
            if (!still || dirty) {
                ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
                render(ctx, g, view);
                dirty = false;
            }

            if (ph === 'play' && now - hudAt > 100) {
                hudAt = now;
                const next = {
                    score: Math.floor(g.score),
                    bits: g.bits,
                    magnet: Math.ceil((g.magnet / MAGNET_T) * 20) / 20,
                    x2: Math.ceil((g.x2 / X2_T) * 20) / 20,
                    shield: g.shield,
                };
                const key = JSON.stringify(next);
                if (key !== hudKey) {
                    hudKey = key;
                    setHud(next);
                }
            }
        };
        raf = requestAnimationFrame(frame);
        return () => {
            cancelAnimationFrame(raf);
            ro.disconnect();
            io.disconnect();
        };
    }, []);

    // keyboard
    useEffect(() => {
        const KEYS = { ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right', ArrowUp: 'jump', w: 'jump', W: 'jump', ' ': 'jump', ArrowDown: 'slide', s: 'slide', S: 'slide' };
        const onKey = (e) => {
            const t = e.target;
            if (t && t.closest && t.closest('input, textarea, select, [contenteditable="true"]')) return;
            const ph = phaseRef.current;
            const k = e.key;
            if (ph === 'play') {
                if (KEYS[k]) {
                    e.preventDefault();
                    if (!e.repeat) act(KEYS[k]);
                } else if (k === 'p' || k === 'P' || k === 'Escape') {
                    e.preventDefault();
                    pause();
                }
                return;
            }
            if (t && t.closest && t.closest('button, a')) return; // let the focused button handle its own Enter/Space
            if (ph === 'paused' && ['p', 'P', 'Escape', ' ', 'Enter'].includes(k)) {
                e.preventDefault();
                resume();
            } else if ((ph === 'ready' || ph === 'over') && (k === 'Enter' || k === ' ')) {
                e.preventDefault();
                start();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [act, pause, resume, start]);

    // pause when the tab or window loses focus
    useEffect(() => {
        const onBlur = () => setTimeout(() => !document.hasFocus() && pause(), 0);
        const onVis = () => document.hidden && pause();
        window.addEventListener('blur', onBlur);
        document.addEventListener('visibilitychange', onVis);
        return () => {
            window.removeEventListener('blur', onBlur);
            document.removeEventListener('visibilitychange', onVis);
        };
    }, [pause]);

    // swipes (touch or mouse drag): one action per gesture
    const onPointerDown = (e) => {
        if (e.target.closest('button')) return;
        swipeRef.current = { x: e.clientX, y: e.clientY, id: e.pointerId, done: false };
    };
    const onPointerMove = (e) => {
        const s = swipeRef.current;
        if (!s || s.done || s.id !== e.pointerId) return;
        const dx = e.clientX - s.x;
        const dy = e.clientY - s.y;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) return;
        s.done = true;
        if (Math.abs(dx) > Math.abs(dy)) act(dx < 0 ? 'left' : 'right');
        else act(dy < 0 ? 'jump' : 'slide');
    };
    const onPointerUp = () => {
        swipeRef.current = null;
    };

    const live = phase === 'play' || phase === 'paused';

    return (
        <div className="gameCard dataDash">
            <div
                ref={wrapRef}
                className={`ddStage ${phase}`}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
            >
                <canvas ref={canvasRef} className="ddCanvas" role="img" aria-label="Data Dash: a three-lane runner on a neon highway" />

                {live && (
                    <div className="ddHud">
                        <div className="ddScore">
                            <small>Score</small>
                            <b>{hud.score.toLocaleString()}</b>
                            {hud.x2 > 0 && <em>x2</em>}
                        </div>
                        <div className="ddTop">
                            <span className="ddBits" aria-label={`${hud.bits} bits`}>
                                <Hexagon aria-hidden="true" />
                                {hud.bits}
                            </span>
                            <button type="button" className="ddIcon" onClick={toggleMute} aria-label={muted ? 'Sound on' : 'Mute'} title={muted ? 'Sound on' : 'Mute'}>
                                {muted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
                            </button>
                            <button type="button" className="ddIcon" onClick={pause} aria-label="Pause" title="Pause (P)">
                                <Pause aria-hidden="true" />
                            </button>
                        </div>
                        <div className="ddPowers">
                            {hud.magnet > 0 && (
                                <span className="ddPow magnet" style={{ '--p': hud.magnet }} title="Bit magnet">
                                    <Magnet aria-hidden="true" />
                                </span>
                            )}
                            {hud.x2 > 0 && (
                                <span className="ddPow x2" style={{ '--p': hud.x2 }} title="Double score">
                                    <Zap aria-hidden="true" />
                                </span>
                            )}
                            {hud.shield && (
                                <span className="ddPow shield" style={{ '--p': 1 }} title="Shield">
                                    <ShieldCheck aria-hidden="true" />
                                </span>
                            )}
                        </div>
                    </div>
                )}

                {phase === 'ready' && (
                    <div className="ddOverlay">
                        <span className="ddEyebrow">Endless runner</span>
                        <h2 className="ddLogo">
                            <span>Data</span>
                            <span>Dash</span>
                        </h2>
                        <p className="ddLead">Race down a three-lane data highway. Dodge the freight, jump the firewalls, slide under the gates and grab every bit.</p>
                        <ul className="ddHow">
                            <li>
                                <span className="k">
                                    <ArrowLeft aria-hidden="true" />
                                    <ArrowRight aria-hidden="true" />
                                </span>
                                Switch lane
                            </li>
                            <li>
                                <span className="k">
                                    <ArrowUp aria-hidden="true" />
                                </span>
                                Jump
                            </li>
                            <li>
                                <span className="k">
                                    <ArrowDown aria-hidden="true" />
                                </span>
                                Slide
                            </li>
                        </ul>
                        <p className="ddTouch">On a phone, swipe left, right, up or down.</p>
                        <button type="button" className="ddBtn primary" onClick={start}>
                            <Play aria-hidden="true" /> Start run
                        </button>
                        {best > 0 && (
                            <span className="ddBest">
                                <Trophy aria-hidden="true" /> Best {best.toLocaleString()}
                            </span>
                        )}
                    </div>
                )}

                {phase === 'paused' && (
                    <div className="ddOverlay dim">
                        <h2 className="ddHead">Paused</h2>
                        <div className="ddActions">
                            <button type="button" className="ddBtn primary" onClick={resume}>
                                <Play aria-hidden="true" /> Resume
                            </button>
                            <button type="button" className="ddBtn" onClick={start}>
                                <RotateCcw aria-hidden="true" /> Restart
                            </button>
                        </div>
                    </div>
                )}

                {phase === 'over' && result && (
                    <div className="ddOverlay dim">
                        <span className="ddEyebrow danger">Connection lost</span>
                        <h2 className={`ddHead ${result.isBest ? 'win' : ''}`}>{result.isBest ? 'New record!' : 'Run over'}</h2>
                        <div className="ddFinal">{result.score.toLocaleString()}</div>
                        <div className="ddStats">
                            <div>
                                <b>{result.dist.toLocaleString()}m</b>
                                <small>Distance</small>
                            </div>
                            <div>
                                <b>{result.bits}</b>
                                <small>Bits</small>
                            </div>
                            <div>
                                <b>{result.best.toLocaleString()}</b>
                                <small>Best</small>
                            </div>
                        </div>
                        <div className="ddActions">
                            <button type="button" className="ddBtn primary" onClick={start}>
                                <RotateCcw aria-hidden="true" /> Run again
                            </button>
                        </div>
                        <span className="ddHint">or press Enter</span>
                    </div>
                )}
            </div>
            <p className="ddKeys">
                <kbd>←</kbd> <kbd>→</kbd> lanes · <kbd>↑</kbd> / <kbd>Space</kbd> jump · <kbd>↓</kbd> slide · <kbd>P</kbd> pause
            </p>
        </div>
    );
};

export default DataDash;
