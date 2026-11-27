import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Layers, Play, RotateCcw, Sparkles, Trophy } from 'lucide-react';

const W = 320;
const H = 440;
const BLOCK_H = 26;
const BASE_W = 200;
const PERFECT = 4; // px of slack that still counts as a perfect drop
const BEST_KEY = 'stack-tower-best';
const LAYERS = ['HTML', 'CSS', 'JS', 'TS', 'React', 'Redux', 'Next', 'Node', 'API', 'SQL', 'Redis', 'Docker', 'K8s', 'CI/CD', 'Cloud'];
const COLORS = ['#29a587', '#00a6de', '#e0a100', '#f07b2c', '#e5484d', '#a855f7', '#6aa531', '#1d7a64'];

/** Slider speed in px per second, climbing with the stack height up to a cap. */
const speedFor = (level) => Math.min(380, 140 + level * 9);

const readBest = () => {
    try {
        const value = Number(window.localStorage.getItem(BEST_KEY));
        return value > 0 ? value : 0;
    } catch {
        return 0;
    }
};

const newGame = () => ({
    blocks: [{ x: (W - BASE_W) / 2, w: BASE_W, level: 0 }],
    mover: { x: 0, w: BASE_W, dir: 1, level: 1 },
    debris: [], // trimmed-off pieces falling away
    camera: 0, // how far the view has scrolled up, eased toward its target
    flash: 0, // seconds left on the "perfect" glow
    over: false,
});

const roundRect = (ctx, x, y, w, h, r) => {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
};

const StackTower = () => {
    const [status, setStatus] = useState('idle'); // idle | playing | over
    const [score, setScore] = useState(0);
    const [streak, setStreak] = useState(0);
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

        // block level n sits at this canvas y; the camera lifts everything as the tower grows
        const yFor = (level) => H - 30 - (level + 1) * BLOCK_H + g.camera;

        ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        const drawBlock = (b, alpha = 1) => {
            const y = yFor(b.level);
            if (y > H || y < -BLOCK_H) return;
            ctx.globalAlpha = alpha;
            ctx.fillStyle = COLORS[b.level % COLORS.length];
            roundRect(ctx, b.x, y, b.w, BLOCK_H - 3, 6);
            ctx.fill();
            ctx.fillStyle = 'rgba(0, 0, 0, 0.15)';
            ctx.fillRect(b.x + 3, y + BLOCK_H - 7, Math.max(0, b.w - 6), 3);
            if (b.w > 34) {
                ctx.fillStyle = '#fff';
                ctx.fillText(LAYERS[b.level % LAYERS.length], b.x + b.w / 2, y + (BLOCK_H - 3) / 2);
            }
            ctx.globalAlpha = 1;
        };

        // ground
        ctx.fillStyle = 'rgba(35, 41, 50, 0.12)';
        ctx.fillRect(0, H - 30 + g.camera, W, 30);

        g.blocks.forEach((b) => drawBlock(b));
        g.debris.forEach((d) => {
            ctx.save();
            ctx.translate(d.x + d.w / 2, d.y + BLOCK_H / 2);
            ctx.rotate(d.rot);
            ctx.globalAlpha = Math.max(0, 1 - d.t / 1.2);
            ctx.fillStyle = COLORS[d.level % COLORS.length];
            ctx.fillRect(-d.w / 2, -BLOCK_H / 2, d.w, BLOCK_H - 3);
            ctx.restore();
            ctx.globalAlpha = 1;
        });

        if (!g.over && statusRef.current === 'playing') {
            drawBlock({ x: g.mover.x, w: g.mover.w, level: g.mover.level });
        }

        if (g.flash > 0) {
            const top = g.blocks[g.blocks.length - 1];
            ctx.strokeStyle = `rgba(255, 213, 74, ${g.flash / 0.5})`;
            ctx.lineWidth = 3;
            roundRect(ctx, top.x - 3, yFor(top.level) - 3, top.w + 6, BLOCK_H + 3, 8);
            ctx.stroke();
        }
    }, []);

    // one animation loop while playing (and a little longer so falling debris settles)
    useEffect(() => {
        if (status === 'idle') {
            draw();
            return undefined;
        }
        let raf;
        let last = performance.now();
        let settle = 1.5;
        const tick = (now) => {
            const dt = Math.min(0.05, (now - last) / 1000); // clamp so a hidden tab doesn't teleport the block
            last = now;
            const g = game.current;

            if (!g.over) {
                const m = g.mover;
                m.x += m.dir * speedFor(m.level) * dt;
                if (m.x + m.w > W) {
                    m.x = W - m.w;
                    m.dir = -1;
                } else if (m.x < 0) {
                    m.x = 0;
                    m.dir = 1;
                }
            } else {
                settle -= dt;
            }

            const target = Math.max(0, (g.blocks.length - 9) * BLOCK_H);
            g.camera += (target - g.camera) * Math.min(1, dt * 6);
            g.flash = Math.max(0, g.flash - dt);
            g.debris.forEach((d) => {
                d.vy += 900 * dt;
                d.y += d.vy * dt;
                d.x += d.vx * dt;
                d.rot += d.spin * dt;
                d.t += dt;
            });
            g.debris = g.debris.filter((d) => d.t < 1.2);

            draw();
            if (!g.over || settle > 0) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [status, draw]);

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

    const drop = useCallback(() => {
        if (statusRef.current !== 'playing') return;
        const g = game.current;
        const top = g.blocks[g.blocks.length - 1];
        const m = g.mover;
        const yNow = H - 30 - (m.level + 1) * BLOCK_H + g.camera;

        let left = Math.max(m.x, top.x);
        let right = Math.min(m.x + m.w, top.x + top.w);
        const overlap = right - left;

        if (overlap <= 0) {
            g.debris.push({ x: m.x, w: m.w, y: yNow, vx: m.dir * 60, vy: 0, rot: 0, spin: m.dir * 3, t: 0, level: m.level });
            g.over = true;
            finish(g.blocks.length - 1);
            return;
        }

        const perfect = Math.abs(m.x - top.x) <= PERFECT;
        if (perfect) {
            left = top.x;
            right = top.x + top.w;
            g.flash = 0.5;
            setStreak((s) => s + 1);
        } else {
            // the overhang breaks off and tumbles away
            const cutX = m.x < top.x ? m.x : right;
            const cutW = m.w - overlap;
            const side = m.x < top.x ? -1 : 1;
            g.debris.push({ x: cutX, w: cutW, y: yNow, vx: side * 80, vy: -40, rot: 0, spin: side * 4, t: 0, level: m.level });
            setStreak(0);
        }

        const placed = { x: left, w: right - left, level: m.level };
        g.blocks.push(placed);
        setScore(g.blocks.length - 1);
        // the next block enters from alternating sides so the rhythm changes
        const fromLeft = m.level % 2 === 0;
        g.mover = { x: fromLeft ? 0 : W - placed.w, w: placed.w, dir: fromLeft ? 1 : -1, level: m.level + 1 };
    }, [finish]);

    const start = () => {
        game.current = newGame();
        setScore(0);
        setStreak(0);
        statusRef.current = 'playing';
        setStatus('playing');
    };

    useEffect(() => {
        const onKey = (e) => {
            if (e.key !== ' ' && e.key !== 'Enter' && e.key !== 'ArrowDown') return;
            const tag = e.target?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
            if (statusRef.current !== 'playing') return;
            e.preventDefault(); // keep space from scrolling the page
            drop();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [drop]);

    let message = 'Drop each layer onto the stack. Any overhang gets cut off, so line them up perfectly.';
    if (status === 'playing') message = streak >= 2 ? `Perfect ×${streak}!` : 'Tap, click or press space to drop';
    if (status === 'over') message = `Stack overflow! You built ${score} layer${score === 1 ? '' : 's'} high.`;

    return (
        <div className="gameCard stackTower">
            <div className="scoreBoard">
                <div className="score x"><span><Layers aria-hidden="true" /> Height</span><strong>{score}</strong></div>
                <div className="score"><span><Sparkles aria-hidden="true" /> Perfect</span><strong>{streak}</strong></div>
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
                    drop();
                }}
                role="img"
                aria-label={`Stack tower, ${score} layers high`}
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

export default StackTower;
