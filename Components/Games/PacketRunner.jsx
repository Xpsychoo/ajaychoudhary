import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Binary, Gauge, Play, RotateCcw, Trophy } from 'lucide-react';

const W = 360;
const H = 210;
const GROUND = 176; // y of the floor line
const SIZE = 22; // the packet is a SIZE×SIZE square
const PX = 48; // packet's fixed x
const GRAVITY = 2300;
const JUMP_V = 680;
const BUFFER = 0.12; // a jump pressed this many seconds before landing still counts
const BEST_KEY = 'packet-runner-best';

/** Scroll speed in px per second, ramping with distance up to a cap. */
const speedFor = (dist) => Math.min(560, 250 + dist * 0.018);

const readBest = () => {
    try {
        const value = Number(window.localStorage.getItem(BEST_KEY));
        return value > 0 ? value : 0;
    } catch {
        return 0;
    }
};

const newGame = () => ({
    y: GROUND - SIZE,
    vy: 0,
    rot: 0,
    jumpQueued: -1, // seconds since the last unused jump press, or -1
    dist: 0,
    bonus: 0,
    obstacles: [], // { kind: 'wall' | 'lag', x, y, w, h }
    bits: [], // { x, y, taken }
    nextSpawn: 420,
    pops: [], // "+10" labels floating up from collected bits
    over: false,
});

const scoreOf = (g) => Math.floor(g.dist / 10) + g.bonus;

/** Puts the next obstacle (and maybe some bits) just off the right edge. */
const spawn = (g) => {
    const x = W + 20;
    const roll = Math.random();
    if (g.dist > 1500 && roll < 0.3) {
        // a lag spike hangs just above the packet's head: stay on the ground to slip under it
        const w = 46 + Math.random() * 40;
        g.obstacles.push({ kind: 'lag', x, y: GROUND - SIZE - 26, w, h: 18 });
    } else {
        const tall = g.dist > 800 && Math.random() < 0.35;
        const w = 16 + Math.random() * 14;
        const h = tall ? 44 + Math.random() * 10 : 24 + Math.random() * 14;
        g.obstacles.push({ kind: 'wall', x, y: GROUND - h, w, h });
        if (Math.random() < 0.5) {
            // an arc of bits over the wall rewards a well-timed jump
            for (let i = -1; i <= 1; i += 1) {
                g.bits.push({ x: x + w / 2 + i * 26 - 6, y: GROUND - h - 34 + Math.abs(i) * 12, taken: false });
            }
        }
    }
    const speed = speedFor(g.dist);
    // gap grows with speed so there is always time to land and jump again
    g.nextSpawn = speed * 0.8 + 90 + Math.random() * 200;
};

const hits = (a, b, pad = 3) =>
    a.x + pad < b.x + b.w && a.x + a.w - pad > b.x && a.y + pad < b.y + b.h && a.y + a.h - pad > b.y;

const PacketRunner = () => {
    const [status, setStatus] = useState('idle'); // idle | playing | over
    const [score, setScore] = useState(0);
    const [speed, setSpeed] = useState(1);
    const [best, setBest] = useState(0);
    const canvasRef = useRef(null);
    const game = useRef(newGame());
    const statusRef = useRef('idle');

    useEffect(() => {
        setBest(readBest());
    }, []);

    const draw = useCallback(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        const g = game.current;
        const dpr = window.devicePixelRatio || 1;
        if (canvas.width !== W * dpr) {
            canvas.width = W * dpr;
            canvas.height = H * dpr;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, W, H);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // far-off "network" dots drift slower than the floor for a bit of depth
        ctx.fillStyle = 'rgba(41, 165, 135, 0.18)';
        const off = (g.dist * 0.3) % 40;
        for (let x = -off; x < W; x += 40) {
            for (let y = 24; y < GROUND - 20; y += 36) ctx.fillRect(x + ((y / 36) % 2) * 20, y, 2, 2);
        }

        // floor with moving dashes
        ctx.fillStyle = 'rgba(35, 41, 50, 0.35)';
        ctx.fillRect(0, GROUND, W, 2);
        ctx.fillStyle = 'rgba(35, 41, 50, 0.15)';
        const dash = g.dist % 28;
        for (let x = -dash; x < W; x += 28) ctx.fillRect(x, GROUND + 10, 12, 2);

        ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        g.bits.forEach((b) => {
            if (b.taken) return;
            ctx.fillStyle = '#00a6de';
            ctx.beginPath();
            ctx.arc(b.x + 6, b.y + 6, 7, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#fff';
            ctx.fillText('1', b.x + 6, b.y + 7);
        });

        g.obstacles.forEach((o) => {
            if (o.kind === 'wall') {
                // a little brick firewall
                ctx.fillStyle = '#e5484d';
                ctx.fillRect(o.x, o.y, o.w, o.h);
                ctx.strokeStyle = 'rgba(0, 0, 0, 0.18)';
                ctx.lineWidth = 1;
                for (let y = o.y + 8, row = 0; y < o.y + o.h; y += 8, row += 1) {
                    ctx.beginPath();
                    ctx.moveTo(o.x, y);
                    ctx.lineTo(o.x + o.w, y);
                    ctx.stroke();
                    const mid = o.x + o.w / 2 + (row % 2 ? -o.w / 4 : o.w / 4);
                    ctx.beginPath();
                    ctx.moveTo(mid, y - 8);
                    ctx.lineTo(mid, y);
                    ctx.stroke();
                }
            } else {
                // a jagged lag spike
                ctx.fillStyle = '#e0a100';
                ctx.beginPath();
                ctx.moveTo(o.x, o.y);
                ctx.lineTo(o.x + o.w, o.y);
                ctx.lineTo(o.x + o.w, o.y + o.h - 6);
                for (let x = o.x + o.w; x > o.x; x -= 10) {
                    ctx.lineTo(x - 5, o.y + o.h);
                    ctx.lineTo(Math.max(o.x, x - 10), o.y + o.h - 6);
                }
                ctx.closePath();
                ctx.fill();
                ctx.fillStyle = '#fff';
                ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
                ctx.fillText('LAG', o.x + o.w / 2, o.y + 7);
            }
        });

        // the packet, spinning while airborne
        ctx.save();
        ctx.translate(PX + SIZE / 2, g.y + SIZE / 2);
        ctx.rotate(g.rot);
        ctx.fillStyle = g.over ? '#8f9bab' : '#29a587';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(-SIZE / 2, -SIZE / 2, SIZE, SIZE, 5);
        else ctx.rect(-SIZE / 2, -SIZE / 2, SIZE, SIZE); // older Safari
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.fillText('</>', 0, 1);
        ctx.restore();

        ctx.font = '700 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        g.pops.forEach((p) => {
            ctx.fillStyle = `rgba(0, 166, 222, ${1 - p.t / 0.6})`;
            ctx.fillText('+10', p.x, p.y - p.t * 40);
        });
    }, []);

    const finish = useCallback((finalScore) => {
        statusRef.current = 'over';
        setStatus('over');
        setBest((b) => {
            if (finalScore <= b) return b;
            try {
                window.localStorage.setItem(BEST_KEY, String(finalScore));
            } catch {
                // storage unavailable (private mode etc.): keep the best for this visit only
            }
            return finalScore;
        });
    }, []);

    useEffect(() => {
        if (status !== 'playing') {
            draw();
            return undefined;
        }
        let raf;
        let last = performance.now();
        let shownScore = -1;
        const tick = (now) => {
            const dt = Math.min(0.04, (now - last) / 1000); // clamp so a hidden tab doesn't skip past obstacles
            last = now;
            const g = game.current;
            const v = speedFor(g.dist);
            const move = v * dt;
            g.dist += move;

            const onGround = g.y >= GROUND - SIZE;
            if (g.jumpQueued >= 0) {
                if (onGround) {
                    g.vy = -JUMP_V;
                    g.jumpQueued = -1;
                } else {
                    g.jumpQueued += dt;
                    if (g.jumpQueued > BUFFER) g.jumpQueued = -1;
                }
            }
            g.vy += GRAVITY * dt;
            g.y += g.vy * dt;
            if (g.y >= GROUND - SIZE) {
                g.y = GROUND - SIZE;
                g.vy = 0;
                g.rot = Math.round(g.rot / (Math.PI / 2)) * (Math.PI / 2); // land flat
            } else {
                g.rot += dt * 9;
            }

            g.obstacles.forEach((o) => { o.x -= move; });
            g.bits.forEach((b) => { b.x -= move; });
            g.obstacles = g.obstacles.filter((o) => o.x + o.w > -10);
            g.bits = g.bits.filter((b) => b.x > -20);
            g.nextSpawn -= move;
            if (g.nextSpawn <= 0) spawn(g);

            const me = { x: PX, y: g.y, w: SIZE, h: SIZE };
            g.bits.forEach((b) => {
                if (!b.taken && hits(me, { x: b.x, y: b.y, w: 12, h: 12 }, 0)) {
                    b.taken = true;
                    g.bonus += 10;
                    g.pops.push({ x: b.x + 6, y: b.y, t: 0 });
                }
            });
            g.pops.forEach((p) => { p.t += dt; });
            g.pops = g.pops.filter((p) => p.t < 0.6);

            if (g.obstacles.some((o) => hits(me, o))) {
                g.over = true;
                draw();
                const final = scoreOf(g);
                setScore(final);
                finish(final);
                return;
            }

            const s = scoreOf(g);
            if (s !== shownScore) {
                shownScore = s;
                setScore(s);
                setSpeed(Math.round((v / 250) * 10) / 10);
            }
            draw();
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [status, draw, finish]);

    const start = () => {
        game.current = newGame();
        setScore(0);
        setSpeed(1);
        statusRef.current = 'playing';
        setStatus('playing');
    };

    const jump = useCallback(() => {
        if (statusRef.current === 'playing') game.current.jumpQueued = 0;
    }, []);

    useEffect(() => {
        const onKey = (e) => {
            if (![' ', 'ArrowUp', 'w', 'W'].includes(e.key)) return;
            const tag = e.target?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
            if (statusRef.current !== 'playing') return;
            e.preventDefault(); // keep space / arrow up from scrolling the page
            if (!e.repeat) jump();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [jump]);

    let message = 'Jump the red firewalls, stay low under the yellow lag spikes, and grab bits for +10.';
    if (status === 'playing') message = 'Tap, click or press space to jump';
    if (status === 'over') message = `Packet dropped! You scored ${score}.`;

    return (
        <div className="gameCard packetRunner">
            <div className="scoreBoard">
                <div className="score x"><span><Binary aria-hidden="true" /> Score</span><strong>{score}</strong></div>
                <div className="score"><span><Gauge aria-hidden="true" /> Speed</span><strong>{speed.toFixed(1)}×</strong></div>
                <div className="score"><span><Trophy aria-hidden="true" /> Best</span><strong>{best}</strong></div>
            </div>

            <div className={`status ${status === 'over' ? 'done' : ''}`} aria-live="polite">{message}</div>

            <canvas
                ref={canvasRef}
                className={`gameCanvas ${status}`}
                width={W}
                height={H}
                style={{ aspectRatio: `${W} / ${H}` }}
                onPointerDown={(e) => {
                    e.preventDefault();
                    jump();
                }}
                role="img"
                aria-label={`Packet runner, score ${score}`}
            />

            {status !== 'playing' && (
                <button type="button" className="gameBtn" onClick={start}>
                    {status === 'idle' ? <Play aria-hidden="true" /> : <RotateCcw aria-hidden="true" />}
                    {status === 'idle' ? 'Start game' : 'Play again'}
                </button>
            )}
        </div>
    );
};

export default PacketRunner;
