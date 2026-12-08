import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import {
    Bot, Check, Copy, Dices, Globe, LogOut, Monitor, Play, RotateCcw, Trophy, User, Users, Wifi,
} from 'lucide-react';

/* ============================================================================
   Deploy Rush: a dice race with movable blockers, for 2–4 players on one
   device or on separate devices (PeerJS rooms, host is the referee).

   Rules
   - Roll the die and move one pawn exactly that many steps along the lines.
   - No doubling back within a move. Firewalls block the way: you can only
     stop on one, never pass through it.
   - Stop on a firewall to grab it, then drop it anywhere in the inner rings.
   - Stop on a rival's pawn to send it back to base (start corners are safe).
   - Reaching PROD ends the move even with steps left over.
   - A 6 earns another roll. First to deploy the target number of pawns wins.
   ========================================================================== */

const GRID = 13;
const MID = 6;
const CELL = 36;
const PAD = 50;
const SIZE = PAD * 2 + CELL * (GRID - 1);
const BASE = -1;
const HOME = -2;
const STEP_MS = 130;
const PEER_PREFIX = 'deployrush-v1-';
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const SETUP_KEY = 'deploy-rush-setup';

const SEAT_COLORS = ['#29a587', '#00a6de', '#e5484d', '#e0a100'];
const SEAT_NAMES = ['Green', 'Blue', 'Red', 'Amber'];

/* ------------------------------ board ------------------------------ */

const key = (x, y) => `${x},${y}`;
const SPOKES_OUTER = ['6,11', '1,6', '6,1', '11,6'];
const SPOKES_SIDE = ['9,11', '1,9', '3,1', '11,3'];
const SPOKES_INNER = ['4,3', '9,4', '8,9', '3,8'];
const GATES = ['6,5', '5,6', '7,6', '6,7'];
const EXTRA = new Set([...SPOKES_OUTER, ...SPOKES_SIDE, ...SPOKES_INNER, ...GATES]);

// rings at distance 6, 4 and 2 from the centre, joined by short spokes
const NODES = [];
const IDX = {};
for (let y = 0; y < GRID; y += 1) {
    for (let x = 0; x < GRID; x += 1) {
        const d = Math.max(Math.abs(x - MID), Math.abs(y - MID));
        if (d % 2 === 0 || EXTRA.has(key(x, y))) {
            IDX[key(x, y)] = NODES.length;
            NODES.push({ x, y, d, px: PAD + x * CELL, py: PAD + y * CELL });
        }
    }
}
const ADJ = NODES.map(({ x, y }) => [[1, 0], [-1, 0], [0, 1], [0, -1]]
    .map(([dx, dy]) => IDX[key(x + dx, y + dy)])
    .filter((i) => i !== undefined));
const EDGES = [];
ADJ.forEach((list, a) => list.forEach((b) => { if (a < b) EDGES.push([a, b]); }));

const GOAL = IDX[key(MID, MID)];
const CORNERS = [IDX['0,12'], IDX['12,12'], IDX['12,0'], IDX['0,0']];
const CORNER_DIR = [[-1, 1], [1, 1], [1, -1], [-1, -1]];
const ids = (list) => list.map((k) => IDX[k]);
const FIREWALL_SETS = {
    few: ids(GATES),
    normal: ids([...GATES, ...SPOKES_INNER]),
    many: ids([...GATES, ...SPOKES_INNER, ...SPOKES_OUTER]),
};
const canHoldFirewall = (n) => NODES[n].d <= 5 && n !== GOAL;

/** Steps from every node to PROD. Firewalls can be stopped on but not passed through. */
const distances = (blocked) => {
    const dist = new Array(NODES.length).fill(Infinity);
    dist[GOAL] = 0;
    const queue = [GOAL];
    for (let i = 0; i < queue.length; i += 1) {
        const n = queue[i];
        ADJ[n].forEach((nb) => {
            if (dist[nb] !== Infinity) return;
            dist[nb] = dist[n] + 1;
            if (!blocked || !blocked.has(nb)) queue.push(nb);
        });
    }
    return dist;
};
const OPEN_DIST = distances(null);

const basePoint = (seat, k) => {
    const c = NODES[CORNERS[seat]];
    const [dx, dy] = CORNER_DIR[seat];
    const off = [[-9, -9], [9, -9], [-9, 9], [9, 9]][k % 4];
    return { px: c.px + dx * 30 + off[0], py: c.py + dy * 30 + off[1] };
};
const homePoint = (seat, k) => {
    const a = [Math.PI * 0.75, Math.PI * 0.25, -Math.PI * 0.25, -Math.PI * 0.75][seat] + (k - 1.5) * 0.22;
    const g = NODES[GOAL];
    return { px: g.px + Math.cos(a) * 29, py: g.py + Math.sin(a) * 29 };
};

/* ------------------------------ rules ------------------------------ */

const cleanName = (n) => String(n || '').replace(/\s+/g, ' ').trim().slice(0, 16);

const newGame = (lobby) => {
    const players = lobby.seats
        .map((s, seat) => ({ ...s, seat }))
        .filter((s) => ['human', 'remote', 'cpu'].includes(s.kind))
        .map((s) => ({
            seat: s.seat,
            kind: s.kind,
            color: SEAT_COLORS[s.seat],
            name: cleanName(s.name) || `${SEAT_NAMES[s.seat]}${s.kind === 'cpu' ? ' bot' : ''}`,
        }));
    const { pawns, toWin, firewalls } = lobby.opts;
    return {
        id: Math.random().toString(36).slice(2, 8),
        players,
        pawns: players.map(() => Array(pawns).fill(BASE)),
        blockers: [...FIREWALL_SETS[firewalls]],
        toWin: Math.min(toWin, pawns),
        turn: Math.floor(Math.random() * players.length),
        phase: 'roll', // roll | move | place | over
        die: null,
        stuck: false,
        rollSeq: 0,
        seq: 0,
        lastMove: null,
        winner: null,
        log: [{ id: 'start', text: 'Race to PROD! A random player goes first.', color: '#6c757d' }],
    };
};

const occupancy = (g) => {
    const occ = new Map();
    g.pawns.forEach((arr, player) => arr.forEach((pos, pawn) => { if (pos >= 0) occ.set(pos, { player, pawn }); }));
    return occ;
};

const isFree = (g, n) => canHoldFirewall(n) && !g.blockers.includes(n) && !g.pawns.some((arr) => arr.includes(n));

/** Every legal (pawn, destination) for the current roll, with one path to animate along. */
const legalMoves = (g) => {
    if (!g || g.phase !== 'move' || !g.die) return [];
    const p = g.turn;
    const start = CORNERS[g.players[p].seat];
    const occ = occupancy(g);
    const blocked = new Set(g.blockers);
    const out = [];
    let baseDone = false;
    g.pawns[p].forEach((pos, pawn) => {
        if (pos === HOME) return;
        if (pos === BASE) {
            if (baseDone) return; // pawns waiting in base are interchangeable
            baseDone = true;
        }
        const found = new Map();
        const accept = (node, path) => {
            if (node === pos || found.has(node)) return;
            const o = occ.get(node);
            if (o && (o.player === p || node === CORNERS[g.players[o.player].seat])) return;
            found.set(node, path);
        };
        const walk = (node, left, path) => {
            if (left === 0 || node === GOAL) {
                accept(node, path);
                return;
            }
            ADJ[node].forEach((nb) => {
                if (path.includes(nb)) return;
                if (blocked.has(nb) && left > 1) return;
                walk(nb, left - 1, [...path, nb]);
            });
        };
        if (pos === BASE) walk(start, g.die - 1, [start]);
        else walk(pos, g.die, [pos]);
        found.forEach((path, to) => out.push({ pawn, to, path, from: pos }));
    });
    return out;
};

/** Pure state transition. Invalid actions return the state unchanged. */
const applyAction = (g0, a) => {
    if (!g0 || g0.phase === 'over') return g0;
    const g = { ...g0, pawns: g0.pawns.map((x) => [...x]), blockers: [...g0.blockers], seq: g0.seq + 1 };
    const me = g.players[g.turn];
    const say = (text, color = me.color) => {
        g.log = [{ id: `${g.seq}-${g.log.length}-${text.length}`, text, color }, ...g.log].slice(0, 40);
    };
    const endTurn = () => {
        g.stuck = false;
        if (g.die === 6) {
            say(`${me.name} rolled a 6 and goes again`);
        } else {
            g.turn = (g.turn + 1) % g.players.length;
        }
        g.phase = 'roll';
    };

    if (a.type === 'roll') {
        if (g.phase !== 'roll' || !(a.value >= 1 && a.value <= 6)) return g0;
        g.die = a.value;
        g.rollSeq += 1;
        g.phase = 'move';
        g.stuck = legalMoves(g).length === 0;
        say(`${me.name} rolled a ${a.value}`);
        return g;
    }
    if (a.type === 'pass') {
        if (g.phase !== 'move' || !g.stuck) return g0;
        say(`${me.name} has no legal move`);
        endTurn();
        return g;
    }
    if (a.type === 'move') {
        if (g.phase !== 'move') return g0;
        const m = legalMoves(g0).find((x) => x.pawn === a.pawn && x.to === a.to);
        if (!m) return g0;
        g.lastMove = { seq: g.seq, player: g.turn, pawn: m.pawn, from: m.from, path: m.path };
        g.pawns.forEach((arr, pi) => {
            if (pi === g.turn) return;
            arr.forEach((pos, k) => {
                if (pos === m.to) {
                    arr[k] = BASE;
                    say(`${me.name} reverted ${g.players[pi].name} back to base`);
                }
            });
        });
        if (m.to === GOAL) {
            g.pawns[g.turn][m.pawn] = HOME;
            const home = g.pawns[g.turn].filter((x) => x === HOME).length;
            say(`${me.name} deployed to PROD (${home}/${g.toWin})`);
            if (home >= g.toWin) {
                g.phase = 'over';
                g.winner = g.turn;
                say(`${me.name} wins!`);
                return g;
            }
            endTurn();
            return g;
        }
        g.pawns[g.turn][m.pawn] = m.to;
        const fw = g.blockers.indexOf(m.to);
        if (fw >= 0) {
            g.blockers.splice(fw, 1);
            g.phase = 'place';
            say(`${me.name} grabbed a firewall`);
            return g;
        }
        endTurn();
        return g;
    }
    if (a.type === 'place') {
        if (g.phase !== 'place' || !isFree(g0, a.node)) return g0;
        g.blockers.push(a.node);
        say(`${me.name} dropped the firewall`);
        endTurn();
        return g;
    }
    return g0;
};

/* ------------------------------ bot ------------------------------ */

const pawnDistance = (dist, seat, pos) => {
    if (pos === HOME) return Infinity;
    if (pos === BASE) return dist[CORNERS[seat]] + 1;
    return dist[pos];
};

const botAction = (g) => {
    if (g.phase === 'roll') return { type: 'roll' };
    const me = g.players[g.turn];
    if (g.phase === 'move') {
        const moves = legalMoves(g);
        if (!moves.length) return { type: 'pass' };
        const occ = occupancy(g);
        const rivals = [];
        g.pawns.forEach((arr, pi) => { if (pi !== g.turn) arr.forEach((pos) => { if (pos >= 0) rivals.push(NODES[pos]); }); });
        const score = (m) => {
            if (m.to === GOAL) return 1e4;
            let s = (pawnDistance(OPEN_DIST, me.seat, m.from) - OPEN_DIST[m.to]) * 10;
            const victim = occ.get(m.to);
            if (victim && victim.player !== g.turn) s += 35 + (30 - OPEN_DIST[m.to]) * 1.5;
            if (g.blockers.includes(m.to)) s += 18;
            const n = NODES[m.to];
            rivals.forEach((r) => {
                const md = Math.abs(r.x - n.x) + Math.abs(r.y - n.y);
                if (md >= 1 && md <= 6) s -= 4; // a rival could land on us next turn
            });
            return s + Math.random() * 4;
        };
        let best = moves[0];
        let bestScore = -Infinity;
        moves.forEach((m) => {
            const s = score(m);
            if (s > bestScore) { bestScore = s; best = m; }
        });
        return { type: 'move', pawn: best.pawn, to: best.to };
    }
    if (g.phase === 'place') {
        // drop it where it slows down the leading rival the most
        let best = null;
        let bestScore = -Infinity;
        NODES.forEach((_, c) => {
            if (!isFree(g, c)) return;
            const dist = distances(new Set([...g.blockers, c]));
            const bests = g.players.map((pl, pi) => Math.min(60, ...g.pawns[pi].map((pos) => pawnDistance(dist, pl.seat, pos))));
            const rivals = bests.filter((_, pi) => pi !== g.turn);
            const s = Math.min(...rivals) * 10 + rivals.reduce((t, v) => t + v, 0) - bests[g.turn] * 4 + Math.random() * 0.5;
            if (s > bestScore) { bestScore = s; best = c; }
        });
        return { type: 'place', node: best };
    }
    return null;
};

/* ------------------------------ storage ------------------------------ */

const DEFAULT_OPTS = { pawns: 3, toWin: 2, firewalls: 'normal' };
const localLobby = () => ({
    seats: [
        { kind: 'human', name: '' },
        { kind: 'cpu', name: '' },
        { kind: 'off', name: '' },
        { kind: 'off', name: '' },
    ],
    opts: { ...DEFAULT_OPTS },
});
const readSetup = () => {
    try {
        return JSON.parse(window.localStorage.getItem(SETUP_KEY)) || {};
    } catch {
        return {};
    }
};
const writeSetup = (patch) => {
    try {
        window.localStorage.setItem(SETUP_KEY, JSON.stringify({ ...readSetup(), ...patch }));
    } catch {
        // storage blocked: settings just aren't remembered
    }
};
const makeCode = () => Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');

const peerError = (err) => {
    switch (err?.type) {
        case 'peer-unavailable': return 'Room not found. Check the code and make sure the host still has the game open.';
        case 'network':
        case 'server-error':
        case 'socket-error':
        case 'socket-closed': return 'Couldn’t reach the matchmaking server. Check your connection and try again.';
        case 'browser-incompatible': return 'This browser doesn’t support online play.';
        default: return 'Something went wrong with the connection. Please try again.';
    }
};

/* ------------------------------ small UI pieces ------------------------------ */

const PIPS = {
    1: [[1, 1]],
    2: [[0, 0], [2, 2]],
    3: [[0, 0], [1, 1], [2, 2]],
    4: [[0, 0], [2, 0], [0, 2], [2, 2]],
    5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]],
    6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
};

const Die = ({ value, rolling, color }) => (
    <svg viewBox="0 0 60 60" className={`drDie ${rolling ? 'rolling' : ''}`} role="img" aria-label={value ? `Die showing ${value}` : 'Die'}>
        <rect x="3" y="3" width="54" height="54" rx="12" style={{ stroke: color }} />
        {(PIPS[value] || []).map(([c, r]) => <circle key={`${c}${r}`} cx={15 + c * 15} cy={15 + r * 15} r="5.5" />)}
    </svg>
);

const KindIcon = ({ kind }) => {
    if (kind === 'cpu') return <Bot aria-label="Bot" />;
    if (kind === 'remote') return <Globe aria-label="Online player" />;
    return <User aria-label="Player" />;
};

const OptionsEditor = ({ opts, onChange, disabled }) => {
    const set = (patch) => onChange({ ...opts, ...patch, toWin: Math.min(patch.toWin ?? opts.toWin, patch.pawns ?? opts.pawns) });
    return (
        <div className="drOptions">
            <div className="drSeg">
                <span>Pawns each</span>
                {[2, 3, 4].map((n) => (
                    <button key={n} type="button" disabled={disabled} className={opts.pawns === n ? 'active' : ''} onClick={() => set({ pawns: n })}>{n}</button>
                ))}
            </div>
            <div className="drSeg">
                <span>Deploy to win</span>
                {[1, 2, 3, 4].filter((n) => n <= opts.pawns).map((n) => (
                    <button key={n} type="button" disabled={disabled} className={opts.toWin === n ? 'active' : ''} onClick={() => set({ toWin: n })}>{n}</button>
                ))}
            </div>
            <div className="drSeg">
                <span>Firewalls</span>
                {[['few', 'Few'], ['normal', 'Normal'], ['many', 'Many']].map(([v, l]) => (
                    <button key={v} type="button" disabled={disabled} className={opts.firewalls === v ? 'active' : ''} onClick={() => set({ firewalls: v })}>{l}</button>
                ))}
            </div>
        </div>
    );
};

const Rules = () => (
    <details className="drRules">
        <summary>How to play</summary>
        <ul>
            <li>Roll, then move one pawn <b>exactly</b> that many steps along the lines. No doubling back mid-move.</li>
            <li><b>Firewalls</b> block the way: you can stop on one but never jump past it. Stop on one to grab it, then drop it anywhere in the inner rings to block someone else.</li>
            <li>Stop on a rival to <b>revert</b> them back to base. Your own start corner is a safe spot.</li>
            <li>Reaching <b>PROD</b> ends your move even with steps left. Roll a 6 to go again.</li>
            <li>First to deploy the target number of pawns wins.</li>
        </ul>
    </details>
);

/* ------------------------------ board ------------------------------ */

const Board = ({ game, moves, selected, hoverTo, setHoverTo, interactive, onPawn, onNode, anim, animNow }) => {
    const placing = interactive && game.phase === 'place';
    const destFor = new Map();
    if (interactive && game.phase === 'move') moves.filter((m) => m.pawn === selected).forEach((m) => destFor.set(m.to, m));
    const movable = new Set(interactive && game.phase === 'move' ? moves.map((m) => m.pawn) : []);
    const occ = occupancy(game);
    const hoverMove = hoverTo !== null ? destFor.get(hoverTo) : null;
    const current = game.players[game.turn];

    const pawnPos = (pi, k) => {
        const seat = game.players[pi].seat;
        if (anim && anim.player === pi && anim.pawn === k) {
            const pts = [...(anim.from === BASE ? [basePoint(seat, k)] : []), ...anim.path.map((n) => NODES[n])];
            const t = Math.min(pts.length - 1, Math.max(0, (animNow - anim.t0) / STEP_MS));
            const i = Math.min(pts.length - 2, Math.floor(t));
            if (i < 0) return pts[0];
            const f = t - i;
            const hop = Math.sin(f * Math.PI) * 6;
            return { px: pts[i].px + (pts[i + 1].px - pts[i].px) * f, py: pts[i].py + (pts[i + 1].py - pts[i].py) * f - hop };
        }
        const pos = game.pawns[pi][k];
        if (pos >= 0) return NODES[pos];
        if (pos === BASE) return basePoint(seat, k);
        return homePoint(seat, k);
    };

    return (
        <svg className="drBoard" viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label="Deploy Rush board">
            <defs>
                <pattern id="drBrick" width="10" height="6" patternUnits="userSpaceOnUse">
                    <rect width="10" height="6" fill="#e5484d" />
                    <path d="M0 3H10M5 0V3M0 3V6M10 3V6" stroke="rgba(0,0,0,0.25)" strokeWidth="1" />
                </pattern>
            </defs>

            {/* bases */}
            {game.players.map((pl) => {
                const p = basePoint(pl.seat, 0);
                const q = basePoint(pl.seat, 3);
                return (
                    <rect
                        key={`base${pl.seat}`}
                        x={Math.min(p.px, q.px) - 13}
                        y={Math.min(p.py, q.py) - 13}
                        width={44}
                        height={44}
                        rx={12}
                        fill={pl.color}
                        opacity={pl === current && game.phase !== 'over' ? 0.28 : 0.14}
                    />
                );
            })}

            {/* tracks */}
            {EDGES.map(([a, b]) => (
                <line key={`${a}-${b}`} x1={NODES[a].px} y1={NODES[a].py} x2={NODES[b].px} y2={NODES[b].py} className="drTrack" />
            ))}
            {hoverMove && (
                <polyline
                    className="drPreview"
                    style={{ stroke: current.color }}
                    points={[...(hoverMove.from === BASE ? [basePoint(current.seat, hoverMove.pawn)] : []), ...hoverMove.path.map((n) => NODES[n])]
                        .map((p) => `${p.px},${p.py}`).join(' ')}
                />
            )}

            {/* nodes */}
            {NODES.map((n, i) => {
                if (i === GOAL) return null;
                const corner = CORNERS.indexOf(i);
                const owner = corner >= 0 ? game.players.find((p) => p.seat === corner) : null;
                return (
                    <circle
                        key={`n${i}`}
                        cx={n.px}
                        cy={n.py}
                        r={corner >= 0 ? 11 : 6.5}
                        className="drNode"
                        style={owner ? { stroke: owner.color, strokeWidth: 3 } : undefined}
                    />
                );
            })}

            {/* PROD */}
            <g className="drGoal">
                <circle cx={NODES[GOAL].px} cy={NODES[GOAL].py} r={20} />
                <text x={NODES[GOAL].px} y={NODES[GOAL].py + 1}>PROD</text>
            </g>

            {/* firewalls */}
            {game.blockers.map((b) => (
                <rect key={`fw${b}`} x={NODES[b].px - 10} y={NODES[b].py - 10} width={20} height={20} rx={4} fill="url(#drBrick)" className="drFirewall" />
            ))}

            {/* drop targets while placing a firewall */}
            {placing && NODES.map((n, i) => (isFree(game, i) ? (
                <circle
                    key={`pl${i}`}
                    cx={n.px}
                    cy={n.py}
                    r={10}
                    className="drPlace"
                    onClick={() => onNode(i)}
                    role="button"
                    aria-label="Drop the firewall here"
                />
            ) : null))}

            {/* move destinations */}
            {[...destFor.values()].map((m) => {
                const victim = occ.get(m.to);
                const kind = m.to === GOAL ? 'goal' : victim ? 'capture' : game.blockers.includes(m.to) ? 'grab' : '';
                return (
                    <circle
                        key={`d${m.to}`}
                        cx={NODES[m.to].px}
                        cy={NODES[m.to].py}
                        r={m.to === GOAL ? 24 : 14}
                        className={`drDest ${kind}`}
                        onClick={() => onNode(m.to)}
                        onPointerEnter={() => setHoverTo(m.to)}
                        onPointerLeave={() => setHoverTo(null)}
                        role="button"
                        aria-label="Move here"
                    />
                );
            })}

            {/* pawns */}
            {game.pawns.map((arr, pi) => arr.map((pos, k) => {
                const pl = game.players[pi];
                const p = pawnPos(pi, k);
                const home = pos === HOME && !(anim && anim.player === pi && anim.pawn === k);
                const r = pos >= 0 || (anim && anim.player === pi && anim.pawn === k) ? 10 : home ? 5 : 7.5;
                const canPick = pi === game.turn && movable.has(k);
                return (
                    <g
                        key={`p${pi}-${k}`}
                        className={`drPawn ${canPick ? 'pickable' : ''} ${canPick && selected === k ? 'selected' : ''}`}
                        onClick={canPick ? () => onPawn(k) : undefined}
                        role={canPick ? 'button' : undefined}
                        aria-label={canPick ? `${pl.name} pawn ${k + 1}` : undefined}
                    >
                        {canPick && <circle cx={p.px} cy={p.py} r={r + 6} className="halo" style={{ stroke: pl.color }} />}
                        <circle cx={p.px} cy={p.py} r={r} fill={pl.color} className="body" />
                        {!home && <circle cx={p.px - r * 0.3} cy={p.py - r * 0.3} r={r * 0.3} fill="rgba(255,255,255,0.45)" />}
                    </g>
                );
            }))}
        </svg>
    );
};

/* ------------------------------ main component ------------------------------ */

const DeployRush = () => {
    const router = useRouter();
    const [tab, setTab] = useState('local'); // local | online (menu only)
    const [screen, setScreen] = useState('menu'); // menu | lobby | game
    const [lobby, setLobby] = useState(localLobby);
    const [game, setGame] = useState(null);
    const [net, setNet] = useState({ role: 'local', code: '', mySeat: 0, status: 'idle', error: '' });
    const [myName, setMyName] = useState('');
    const [joinCode, setJoinCode] = useState('');
    const [copied, setCopied] = useState(false);
    const [selected, setSelected] = useState(null);
    const [hoverTo, setHoverTo] = useState(null);
    const [rollFace, setRollFace] = useState(null);
    const [anim, setAnim] = useState(null);
    const [animNow, setAnimNow] = useState(0);
    const [loaded, setLoaded] = useState(false);

    const peerRef = useRef(null);
    const connsRef = useRef(new Map()); // host: peerId -> { conn, seat }
    const hostConnRef = useRef(null); // guest: connection to the host
    const lobbyRef = useRef(lobby);
    const gameRef = useRef(game);
    const leavingRef = useRef(false);
    lobbyRef.current = lobby;
    gameRef.current = game;

    /* ---------- persistence ---------- */
    useEffect(() => {
        const saved = readSetup();
        if (saved.name) setMyName(saved.name);
        if (saved.lobby?.seats?.length === 4) setLobby({ seats: saved.lobby.seats, opts: { ...DEFAULT_OPTS, ...saved.lobby.opts } });
        setLoaded(true);
    }, []);
    useEffect(() => {
        if (loaded && net.role === 'local') writeSetup({ lobby });
    }, [lobby, net.role, loaded]);
    useEffect(() => {
        if (loaded) writeSetup({ name: myName });
    }, [myName, loaded]);

    // ?room=CODE links open straight onto the join form
    useEffect(() => {
        const room = typeof router.query.room === 'string' ? router.query.room.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5) : '';
        if (room) {
            setTab('online');
            setJoinCode(room);
        }
    }, [router.query.room]);

    useEffect(() => () => {
        leavingRef.current = true;
        peerRef.current?.destroy();
    }, []);

    /* ---------- acting on the game ---------- */
    // Only the host (or the single device in local play) changes the state; guests send requests.
    const act = useCallback((action, fromSeat) => {
        if (!action) return;
        if (net.role === 'guest') {
            try {
                hostConnRef.current?.send({ t: 'action', action });
            } catch {
                // connection already gone: the close handler takes the player back to the menu
            }
            return;
        }
        const a = action.type === 'roll' ? { ...action, value: 1 + Math.floor(Math.random() * 6) } : action;
        setGame((g) => {
            if (!g) return g;
            if (fromSeat !== undefined) {
                const cur = g.players[g.turn];
                if (cur.seat !== fromSeat || cur.kind !== 'remote') return g;
            }
            return applyAction(g, a);
        });
    }, [net.role]);

    /* ---------- host networking ---------- */
    const dropPeer = useCallback((peerId) => {
        const info = connsRef.current.get(peerId);
        if (!info) return;
        connsRef.current.delete(peerId);
        setLobby((l) => {
            if (l.seats[info.seat]?.peer !== peerId) return l;
            const seats = [...l.seats];
            seats[info.seat] = { kind: 'open', name: '' };
            return { ...l, seats };
        });
        setGame((g) => {
            if (!g) return g;
            const pi = g.players.findIndex((p) => p.seat === info.seat && p.kind === 'remote');
            if (pi < 0) return g;
            const players = g.players.map((p, i) => (i === pi ? { ...p, kind: 'cpu' } : p));
            const log = [{ id: `left-${g.seq}-${pi}`, text: `${g.players[pi].name} left, a bot took over`, color: '#6c757d' }, ...g.log];
            return { ...g, players, log };
        });
    }, []);

    const onHostConnection = useCallback((conn) => {
        conn.on('data', (msg) => {
            if (!msg || typeof msg !== 'object') return;
            if (msg.t === 'hello') {
                const seat = lobbyRef.current.seats.findIndex((s) => s.kind === 'open');
                if (gameRef.current || seat < 0) {
                    conn.send({ t: 'reject', reason: gameRef.current ? 'That game has already started.' : 'That room is full.' });
                    setTimeout(() => conn.close(), 400);
                    return;
                }
                connsRef.current.set(conn.peer, { conn, seat });
                setLobby((l) => {
                    const seats = [...l.seats];
                    seats[seat] = { kind: 'remote', name: cleanName(msg.name) || SEAT_NAMES[seat], peer: conn.peer };
                    return { ...l, seats };
                });
                conn.send({ t: 'welcome', seat });
            } else if (msg.t === 'action') {
                const info = connsRef.current.get(conn.peer);
                if (info && msg.action && typeof msg.action.type === 'string') act(msg.action, info.seat);
            }
        });
        conn.on('close', () => dropPeer(conn.peer));
        conn.on('error', () => dropPeer(conn.peer));
    }, [act, dropPeer]);

    // the host pushes the full lobby + game to every guest whenever either changes
    useEffect(() => {
        if (net.role !== 'host') return;
        connsRef.current.forEach(({ conn }) => {
            if (!conn.open) return;
            try {
                conn.send({ t: 'sync', lobby, game });
            } catch {
                // that guest dropped mid-send; its close handler cleans up
            }
        });
    }, [lobby, game, net.role]);

    const resetToMenu = useCallback((error = '') => {
        leavingRef.current = true;
        peerRef.current?.destroy();
        peerRef.current = null;
        hostConnRef.current = null;
        connsRef.current = new Map();
        const saved = readSetup();
        setLobby(saved.lobby?.seats?.length === 4 ? { seats: saved.lobby.seats, opts: { ...DEFAULT_OPTS, ...saved.lobby.opts } } : localLobby());
        setGame(null);
        setNet({ role: 'local', code: '', mySeat: 0, status: 'idle', error });
        setScreen('menu');
        if (error) setTab('online');
    }, []);

    const createRoom = async () => {
        leavingRef.current = false;
        setNet({ role: 'host', code: '', mySeat: 0, status: 'connecting', error: '' });
        let Peer;
        try {
            ({ Peer } = await import('peerjs'));
        } catch {
            setNet((n) => ({ ...n, role: 'local', status: 'idle', error: 'Couldn’t load online play. Check your connection.' }));
            return;
        }
        const open = (attempt) => {
            const code = makeCode();
            const peer = new Peer(PEER_PREFIX + code);
            peerRef.current = peer;
            peer.on('open', () => {
                setNet({ role: 'host', code, mySeat: 0, status: 'open', error: '' });
                setLobby((l) => ({
                    opts: l.opts,
                    seats: [
                        { kind: 'human', name: cleanName(myName) },
                        { kind: 'open', name: '' },
                        { kind: 'open', name: '' },
                        { kind: 'off', name: '' },
                    ],
                }));
                setGame(null);
                setScreen('lobby');
            });
            peer.on('connection', onHostConnection);
            peer.on('disconnected', () => {
                // lost the matchmaking server; players already connected keep playing
                if (!leavingRef.current && !peer.destroyed) peer.reconnect();
            });
            peer.on('error', (err) => {
                if (err.type === 'unavailable-id' && attempt < 4) {
                    peer.destroy();
                    open(attempt + 1);
                    return;
                }
                if (peerRef.current !== peer || leavingRef.current) return;
                if (screenRef.current === 'menu') resetToMenu(peerError(err));
            });
        };
        open(0);
    };

    const screenRef = useRef(screen);
    screenRef.current = screen;

    /* ---------- guest networking ---------- */
    const joinRoom = async () => {
        const code = joinCode.toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (code.length !== 5) {
            setNet((n) => ({ ...n, error: 'Room codes are 5 characters long.' }));
            return;
        }
        leavingRef.current = false;
        setNet({ role: 'guest', code, mySeat: -1, status: 'connecting', error: '' });
        let Peer;
        try {
            ({ Peer } = await import('peerjs'));
        } catch {
            resetToMenu('Couldn’t load online play. Check your connection.');
            return;
        }
        const peer = new Peer();
        peerRef.current = peer;
        let welcomed = false;
        const timer = setTimeout(() => {
            if (!welcomed && peerRef.current === peer) resetToMenu('Couldn’t connect to that room. Check the code, or try another network.');
        }, 15000);
        peer.on('open', () => {
            const conn = peer.connect(PEER_PREFIX + code, { reliable: true });
            hostConnRef.current = conn;
            conn.on('open', () => conn.send({ t: 'hello', name: cleanName(myName) }));
            conn.on('data', (msg) => {
                if (!msg || typeof msg !== 'object') return;
                if (msg.t === 'welcome') {
                    welcomed = true;
                    clearTimeout(timer);
                    setNet((n) => ({ ...n, mySeat: msg.seat, status: 'open' }));
                    setScreen('lobby');
                } else if (msg.t === 'sync') {
                    setLobby(msg.lobby);
                    setGame(msg.game);
                    setScreen(msg.game ? 'game' : 'lobby');
                } else if (msg.t === 'reject') {
                    clearTimeout(timer);
                    resetToMenu(msg.reason || 'The host couldn’t let you in.');
                }
            });
            conn.on('close', () => {
                clearTimeout(timer);
                if (!leavingRef.current && peerRef.current === peer) resetToMenu('The host closed the room.');
            });
        });
        peer.on('error', (err) => {
            clearTimeout(timer);
            if (!leavingRef.current && peerRef.current === peer) resetToMenu(peerError(err));
        });
    };

    /* ---------- starting / restarting ---------- */
    const activeSeats = lobby.seats.filter((s) => ['human', 'remote', 'cpu'].includes(s.kind)).length;
    const startGame = () => {
        if (activeSeats < 2) return;
        setSelected(null);
        setAnim(null);
        setGame(newGame(lobbyRef.current));
        setScreen('game');
    };
    const backToSetup = () => {
        setGame(null);
        setScreen(net.role === 'local' ? 'menu' : 'lobby');
    };

    /* ---------- bots and automatic passes (authority only) ---------- */
    useEffect(() => {
        if (!game || net.role === 'guest' || game.phase === 'over') return undefined;
        const cur = game.players[game.turn];
        const mustPass = game.phase === 'move' && game.stuck;
        if (cur.kind !== 'cpu' && !mustPass) return undefined;
        const moved = game.lastMove && game.lastMove.seq === game.seq;
        const delay = (mustPass ? 1100 : 650) + (moved ? game.lastMove.path.length * STEP_MS : 0);
        const t = setTimeout(() => act(mustPass ? { type: 'pass' } : botAction(game)), delay);
        return () => clearTimeout(t);
    }, [game, net.role, act]);

    /* ---------- animations ---------- */
    const lastMoveKey = game?.lastMove ? `${game.id}-${game.lastMove.seq}` : '';
    useEffect(() => {
        const lm = gameRef.current?.lastMove;
        if (!lastMoveKey || !lm) return;
        setAnim({ ...lm, t0: performance.now() });
    }, [lastMoveKey]);
    useEffect(() => {
        if (!anim) return undefined;
        let raf;
        const loop = () => {
            const now = performance.now();
            if (now - anim.t0 > (anim.path.length - (anim.from === BASE ? 0 : 1)) * STEP_MS) {
                setAnim(null);
                return;
            }
            setAnimNow(now);
            raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
        return () => cancelAnimationFrame(raf);
    }, [anim]);

    const rollKey = game?.rollSeq ? `${game.id}-${game.rollSeq}` : '';
    useEffect(() => {
        if (!rollKey) return undefined;
        let n = 0;
        const id = setInterval(() => {
            n += 1;
            setRollFace(1 + Math.floor(Math.random() * 6));
            if (n >= 8) {
                clearInterval(id);
                setRollFace(null);
            }
        }, 55);
        return () => clearInterval(id);
    }, [rollKey]);

    /* ---------- whose turn is it on this device ---------- */
    const cur = game ? game.players[game.turn] : null;
    const myTurn = Boolean(game && game.phase !== 'over' && cur && (net.role === 'guest'
        ? cur.seat === net.mySeat && cur.kind === 'remote'
        : cur.kind === 'human'));
    const busy = Boolean(anim) || rollFace !== null;
    const moves = useMemo(() => legalMoves(game), [game]);
    const movablePawns = useMemo(() => [...new Set(moves.map((m) => m.pawn))], [moves]);

    const turnKey = game ? `${game.id}-${game.seq}` : '';
    const onlyPawn = movablePawns.length === 1 ? movablePawns[0] : null;
    useEffect(() => {
        setSelected(onlyPawn);
        setHoverTo(null);
    }, [turnKey, onlyPawn]);

    const roll = useCallback(() => {
        if (myTurn && !busy && game.phase === 'roll') act({ type: 'roll' }, net.role === 'guest' ? net.mySeat : undefined);
    }, [myTurn, busy, game, act, net]);

    useEffect(() => {
        const onKey = (e) => {
            if (e.key !== ' ' && e.key !== 'Enter') return;
            const tag = e.target?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON' || tag === 'SELECT' || tag === 'SUMMARY') return;
            if (!myTurn || game?.phase !== 'roll') return;
            e.preventDefault();
            roll();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [roll, myTurn, game]);

    const onNode = (node) => {
        if (!myTurn || busy) return;
        if (game.phase === 'place') act({ type: 'place', node });
        else if (game.phase === 'move' && selected !== null) act({ type: 'move', pawn: selected, to: node });
    };

    const shareLink = typeof window !== 'undefined' && net.code ? `${window.location.origin}/games/deploy-rush?room=${net.code}` : '';
    const copyLink = async () => {
        try {
            await navigator.clipboard.writeText(shareLink);
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
        } catch {
            // clipboard blocked: the code is still on screen
        }
    };

    const setSeat = (i, patch) => setLobby((l) => {
        const seats = [...l.seats];
        seats[i] = { ...seats[i], ...patch };
        return { ...l, seats };
    });

    /* ================= menu ================= */
    if (screen === 'menu') {
        return (
            <div className="gameCard deployRush">
                <div className="modeSwitch" role="tablist" aria-label="Where are you playing?">
                    <button type="button" role="tab" aria-selected={tab === 'local'} className={tab === 'local' ? 'active' : ''} onClick={() => setTab('local')}>
                        <Monitor aria-hidden="true" /> Same device
                    </button>
                    <button type="button" role="tab" aria-selected={tab === 'online'} className={tab === 'online' ? 'active' : ''} onClick={() => setTab('online')}>
                        <Wifi aria-hidden="true" /> Online room
                    </button>
                </div>

                {tab === 'local' ? (
                    <>
                        <p className="drIntro">Up to 4 players taking turns on this screen. Fill any seat with a bot.</p>
                        <ul className="drSeats">
                            {lobby.seats.map((s, i) => (
                                // eslint-disable-next-line react/no-array-index-key
                                <li key={i} className={s.kind === 'off' ? 'off' : ''}>
                                    <span className="dot" style={{ background: SEAT_COLORS[i] }} />
                                    <input
                                        className="drInput"
                                        value={s.name}
                                        maxLength={16}
                                        placeholder={`${SEAT_NAMES[i]}${s.kind === 'cpu' ? ' bot' : ''}`}
                                        onChange={(e) => setSeat(i, { name: e.target.value })}
                                        disabled={s.kind === 'off'}
                                        aria-label={`${SEAT_NAMES[i]} seat name`}
                                    />
                                    <div className="drSeg tight">
                                        {[['human', 'Player'], ['cpu', 'Bot'], ['off', 'Off']].map(([k, l]) => (
                                            <button key={k} type="button" className={s.kind === k ? 'active' : ''} onClick={() => setSeat(i, { kind: k })}>{l}</button>
                                        ))}
                                    </div>
                                </li>
                            ))}
                        </ul>
                        <OptionsEditor opts={lobby.opts} onChange={(opts) => setLobby((l) => ({ ...l, opts }))} />
                        <Rules />
                        <button type="button" className="gameBtn" onClick={startGame} disabled={activeSeats < 2}>
                            <Play aria-hidden="true" /> {activeSeats < 2 ? 'Turn on at least 2 seats' : 'Start game'}
                        </button>
                    </>
                ) : (
                    <>
                        <p className="drIntro">Play with friends on their own phones or computers. Create a room and share the code, or join one.</p>
                        <label className="drField">
                            <span>Your name</span>
                            <input className="drInput" value={myName} maxLength={16} placeholder="Player" onChange={(e) => setMyName(e.target.value)} />
                        </label>
                        <div className="drOnline">
                            <div className="drOnlineBox">
                                <h3>Host a game</h3>
                                <p>You’ll get a 5-letter code to share. Keep this tab open while you play.</p>
                                <button type="button" className="gameBtn" onClick={createRoom} disabled={net.status === 'connecting'}>
                                    <Users aria-hidden="true" /> {net.status === 'connecting' && net.role === 'host' ? 'Creating…' : 'Create room'}
                                </button>
                            </div>
                            <div className="drOnlineBox">
                                <h3>Join a game</h3>
                                <input
                                    className="drInput code"
                                    value={joinCode}
                                    maxLength={5}
                                    placeholder="CODE"
                                    onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                                    onKeyDown={(e) => { if (e.key === 'Enter') joinRoom(); }}
                                    aria-label="Room code"
                                />
                                <button type="button" className="gameBtn ghost" onClick={joinRoom} disabled={net.status === 'connecting' || joinCode.length !== 5}>
                                    <Globe aria-hidden="true" /> {net.status === 'connecting' && net.role === 'guest' ? 'Joining…' : 'Join room'}
                                </button>
                            </div>
                        </div>
                        {net.error && <p className="drError" role="alert">{net.error}</p>}
                        <Rules />
                    </>
                )}
            </div>
        );
    }

    /* ================= online lobby ================= */
    if (screen === 'lobby') {
        const isHost = net.role === 'host';
        return (
            <div className="gameCard deployRush">
                <div className="drCode">
                    <span>Room code</span>
                    <strong>{net.code}</strong>
                    {isHost && (
                        <button type="button" className="drSmallBtn" onClick={copyLink}>
                            {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />} {copied ? 'Link copied' : 'Copy invite link'}
                        </button>
                    )}
                </div>
                <p className="drIntro">
                    {isHost ? 'Friends join from Game Zone → Deploy Rush → Online room, or straight from your invite link.' : 'You’re in! Waiting for the host to start the game…'}
                </p>
                <ul className="drSeats">
                    {lobby.seats.map((s, i) => {
                        const mine = (isHost && i === 0) || (!isHost && i === net.mySeat);
                        let label = s.name || SEAT_NAMES[i];
                        if (s.kind === 'open') label = 'Waiting for a player…';
                        if (s.kind === 'off') label = 'Closed';
                        if (s.kind === 'cpu') label = s.name || `${SEAT_NAMES[i]} bot`;
                        return (
                            // eslint-disable-next-line react/no-array-index-key
                            <li key={i} className={`${s.kind} ${mine ? 'mine' : ''}`}>
                                <span className="dot" style={{ background: SEAT_COLORS[i] }} />
                                <span className="who">
                                    {['human', 'remote', 'cpu'].includes(s.kind) && <KindIcon kind={isHost && s.kind === 'human' ? 'human' : s.kind === 'human' ? 'remote' : s.kind} />}
                                    {label}{mine && <em> (you)</em>}
                                </span>
                                {isHost && i !== 0 && s.kind !== 'remote' && (
                                    <div className="drSeg tight">
                                        {[['open', 'Open'], ['cpu', 'Bot'], ['off', 'Closed']].map(([k, l]) => (
                                            <button key={k} type="button" className={s.kind === k ? 'active' : ''} onClick={() => setSeat(i, { kind: k, name: '' })}>{l}</button>
                                        ))}
                                    </div>
                                )}
                                {s.kind === 'remote' && <span className="tag">joined</span>}
                            </li>
                        );
                    })}
                </ul>
                <OptionsEditor opts={lobby.opts} onChange={(opts) => setLobby((l) => ({ ...l, opts }))} disabled={!isHost} />
                <div className="drBtnRow">
                    {isHost && (
                        <button type="button" className="gameBtn" onClick={startGame} disabled={activeSeats < 2}>
                            <Play aria-hidden="true" /> {activeSeats < 2 ? 'Need 2 players or bots' : 'Start game'}
                        </button>
                    )}
                    <button type="button" className="gameBtn ghost" onClick={() => resetToMenu()}>
                        <LogOut aria-hidden="true" /> {isHost ? 'Close room' : 'Leave'}
                    </button>
                </div>
            </div>
        );
    }

    /* ================= game ================= */
    const winner = game.phase === 'over' ? game.players[game.winner] : null;
    const authority = net.role !== 'guest';
    let hint = '';
    if (winner) hint = `${winner.name} wins!`;
    else if (game.phase === 'roll') hint = myTurn ? 'Your turn: roll the die' : `${cur.name} is rolling…`;
    else if (game.phase === 'move' && game.stuck) hint = 'No legal move. Passing…';
    else if (game.phase === 'move') hint = myTurn ? (selected === null ? 'Pick a glowing pawn' : 'Pick where to move') : `${cur.name} is moving…`;
    else if (game.phase === 'place') hint = myTurn ? 'Drop the firewall on any orange spot' : `${cur.name} is placing a firewall…`;

    return (
        <div className="gameCard deployRush playing">
            <div className="drStage">
                <div className="drBoardWrap">
                    <Board
                        game={game}
                        moves={moves}
                        selected={selected}
                        hoverTo={hoverTo}
                        setHoverTo={setHoverTo}
                        interactive={myTurn && !busy}
                        onPawn={setSelected}
                        onNode={onNode}
                        anim={anim}
                        animNow={animNow}
                    />
                    {winner && !anim && (
                        <div className="drWinner">
                            <Trophy aria-hidden="true" />
                            <div className="title" style={{ color: winner.color }}>{winner.name} wins!</div>
                            <div className="actions">
                                {authority ? (
                                    <>
                                        <button type="button" className="gameBtn" onClick={startGame}><RotateCcw aria-hidden="true" /> Play again</button>
                                        <button type="button" className="gameBtn ghost" onClick={backToSetup}>{net.role === 'host' ? 'Back to lobby' : 'Change setup'}</button>
                                    </>
                                ) : (
                                    <span className="sub">Waiting for the host to start a rematch…</span>
                                )}
                            </div>
                        </div>
                    )}
                </div>

                <aside className="drSide">
                    {net.role !== 'local' && (
                        <div className="drRoomTag">
                            <Wifi aria-hidden="true" /> Room <b>{net.code}</b>
                            {net.role === 'host' && (
                                <button type="button" className="drSmallBtn" onClick={copyLink}>
                                    {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                                </button>
                            )}
                        </div>
                    )}
                    <ul className="drPlayers">
                        {game.players.map((p, pi) => {
                            const home = game.pawns[pi].filter((x) => x === HOME).length;
                            const me = net.role === 'guest' ? p.seat === net.mySeat : net.role === 'host' && p.seat === 0;
                            return (
                                <li key={p.seat} className={pi === game.turn && !winner ? 'turn' : ''} style={{ '--pc': p.color }}>
                                    <span className="dot" />
                                    <span className="nm">
                                        <KindIcon kind={net.role === 'guest' && p.kind === 'human' ? 'remote' : p.kind} />
                                        {p.name}{me && <em> (you)</em>}
                                    </span>
                                    <span className="home" title={`${home} of ${game.toWin} deployed`}>
                                        {Array.from({ length: game.toWin }, (_, k) => <i key={k} className={k < home ? 'on' : ''} />)}
                                    </span>
                                </li>
                            );
                        })}
                    </ul>

                    <div className="drDieBox" style={{ '--pc': cur.color }}>
                        <Die value={rollFace ?? game.die} rolling={rollFace !== null} color={cur.color} />
                        <div className="drDieText">
                            <p className="hint" aria-live="polite">{hint}</p>
                            {myTurn && game.phase === 'roll' && (
                                <button type="button" className="gameBtn" onClick={roll} disabled={busy}>
                                    <Dices aria-hidden="true" /> Roll
                                </button>
                            )}
                        </div>
                    </div>

                    <ul className="drLog">
                        {game.log.slice(0, 8).map((e) => <li key={e.id} style={{ '--lc': e.color }}>{e.text}</li>)}
                    </ul>

                    <div className="drBtnRow small">
                        {authority && !winner && (
                            <button type="button" className="drSmallBtn" onClick={backToSetup}>
                                <RotateCcw aria-hidden="true" /> {net.role === 'host' ? 'End game' : 'New game'}
                            </button>
                        )}
                        {net.role !== 'local' && (
                            <button type="button" className="drSmallBtn danger" onClick={() => resetToMenu()}>
                                <LogOut aria-hidden="true" /> {net.role === 'host' ? 'Close room' : 'Leave'}
                            </button>
                        )}
                    </div>
                </aside>
            </div>
        </div>
    );
};

export default DeployRush;
