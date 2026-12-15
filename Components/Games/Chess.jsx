import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import {
    Activity, ArrowUpDown, Bot, Check, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Copy, Crown, Flag,
    Globe, Handshake, Link2, LogOut, Palette, Play, RotateCcw, Share2, Skull, Swords, Trophy, Undo2, Users,
    Volume2, VolumeX, X,
} from 'lucide-react';
import ChessPiece, { ChessDefs } from '@/Components/Games/ChessPieces';
import {
    Avatar, BOTS, Board, CodeInput, CodeTiles, Confetti, EvalBar, Figurine, MODE_ART, ModeCard, OpponentCard,
    PlayerCard, SidePicker, THEMES, TIME_OPTIONS, ThemePicker, TimePicker, Toggle, timeLabel,
} from '@/Components/Games/ChessUI';
import {
    START_FEN, canMate, colorOf, gameStatus, inCheck, legalMoves, makeMove, parseFen, pickBotMove,
    positionKey, toFen, toSan,
} from '@/utils/chess';
import { playSound, setMuted } from '@/utils/chessSound';

/* ============================================================================
   Chess: vs the bot, two players on one device, or online on two devices
   (PeerJS room, the host's browser is the referee and keeps the clocks).
   ========================================================================== */

const PEER_PREFIX = 'chess-ac-v1-';
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const SETUP_KEY = 'chess-setup';
const SAVE_KEY = 'chess-game';

const other = (c) => (c === 'w' ? 'b' : 'w');
const colorName = (c) => (c === 'w' ? 'White' : 'Black');
const cleanName = (n) => String(n || '').replace(/\s+/g, ' ').trim().slice(0, 16);
const resolveColor = (c) => (c === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : c);

const makeClock = (time) => {
    if (!time || time === 'none') return null;
    const [min, inc] = time.split('+').map(Number);
    return { base: min * 60000, inc: inc * 1000, w: min * 60000, b: min * 60000, since: null };
};

/* ------------------------------ game state (pure) ------------------------------ */

const newGame = ({ mode, players, time, level }) => ({
    id: Math.random().toString(36).slice(2, 8),
    mode,
    players,
    level: level || null,
    startFen: START_FEN,
    history: [], // { san, from, to, fen } with the FEN after the move
    result: null,
    clock: makeClock(time),
    time: time || 'none',
    drawOffer: null,
    paused: false,
    seq: 0,
    startedAt: Date.now(),
    endedAt: null,
});

const fenAt = (g, ply) => (ply > 0 ? g.history[ply - 1].fen : g.startFen);
const currentFen = (g) => fenAt(g, g.history.length);
const turnOf = (g) => currentFen(g).split(' ')[1];
const keysOf = (g) => [g.startFen, ...g.history.map((h) => h.fen)].map(positionKey);

const timeLeft = (g, color, now) => {
    if (!g.clock) return Infinity;
    const running = g.clock.since !== null && !g.result && !g.paused && turnOf(g) === color;
    return g.clock[color] - (running ? now - g.clock.since : 0);
};

const stopClock = (g, now) => {
    if (!g.clock || g.clock.since === null) return g.clock;
    const t = turnOf(g);
    return { ...g.clock, [t]: Math.max(0, g.clock[t] - (now - g.clock.since)), since: null };
};

const finish = (g, result, now) => ({ ...g, result, clock: stopClock(g, now), drawOffer: null });

/** Every change to a game goes through here. Invalid actions return the game unchanged. */
const applyAction = (g0, a, now) => {
    const g = applyCore(g0, a, now);
    if (g === g0) return g;
    if (g.result && !g0.result) return { ...g, endedAt: now };
    if (!g.result && g0.result) return { ...g, endedAt: null };
    return g;
};

const applyCore = (g0, a, now) => {
    if (!g0 || !a) return g0;
    const g = { ...g0, seq: g0.seq + 1 };
    const turn = turnOf(g0);

    switch (a.type) {
        case 'move': {
            if (g0.result || g0.paused || a.color !== turn) return g0;
            const pos = parseFen(currentFen(g0));
            const legal = legalMoves(pos);
            const m = legal.find((x) => x.from === a.from && x.to === a.to && (!x.promo || x.promo === (a.promo || 'q')));
            if (!m) return g0;
            let clock = g0.clock && { ...g0.clock };
            if (clock) {
                if (clock.since !== null) {
                    clock[turn] -= now - clock.since;
                    if (clock[turn] <= 0) {
                        clock[turn] = 0;
                        const winner = canMate(pos, other(turn)) ? other(turn) : null;
                        return { ...g, clock: { ...clock, since: null }, result: { winner, reason: 'timeout' }, drawOffer: null };
                    }
                    clock[turn] += clock.inc;
                }
                clock.since = now; // the clock starts once White has made the first move
            }
            const next = makeMove(pos, m);
            const fen = toFen(next);
            const history = [...g0.history, { san: toSan(pos, m, legal), from: m.from, to: m.to, fen }];
            const out = { ...g, history, clock, drawOffer: null };
            const result = gameStatus(next, keysOf(out));
            return result ? finish(out, result, now) : out;
        }
        case 'resign':
            if (g0.result) return g0;
            return finish(g, { winner: other(a.color), reason: 'resign' }, now);
        case 'offerDraw':
            if (g0.result || g0.drawOffer) return g0;
            return { ...g, drawOffer: a.color };
        case 'acceptDraw':
            if (g0.result || !g0.drawOffer || g0.drawOffer === a.color) return g0;
            return finish(g, { winner: null, reason: 'agreement' }, now);
        case 'declineDraw':
            if (!g0.drawOffer) return g0;
            return { ...g, drawOffer: null };
        case 'timeout': {
            if (g0.result || g0.paused || timeLeft(g0, turn, now) > 0) return g0;
            const pos = parseFen(currentFen(g0));
            const winner = canMate(pos, other(turn)) ? other(turn) : null;
            return { ...g, result: { winner, reason: 'timeout' }, clock: { ...g0.clock, [turn]: 0, since: null }, drawOffer: null };
        }
        case 'undo': {
            const plies = Math.min(a.plies || 1, g0.history.length);
            if (!plies) return g0;
            const history = g0.history.slice(0, g0.history.length - plies);
            const clock = g0.clock && { ...stopClock(g0, now), since: history.length ? now : null };
            return { ...g, history, result: null, clock, drawOffer: null };
        }
        case 'pause':
            if (g0.result || g0.paused) return g0;
            return { ...g, paused: true, clock: stopClock(g0, now) };
        case 'resume':
            if (!g0.paused) return g0;
            return {
                ...g,
                paused: false,
                players: a.players || g0.players,
                clock: g0.clock && { ...g0.clock, since: g0.history.length && !g0.result ? now : null },
            };
        case 'abandon':
            if (g0.result) return g0;
            return { ...finish(g, { winner: a.winner, reason: 'abandon' }, now), paused: false };
        default:
            return g0;
    }
};

/* ------------------------------ helpers ------------------------------ */

const readJson = (k) => {
    try {
        return JSON.parse(window.localStorage.getItem(k)) || null;
    } catch {
        return null;
    }
};
const writeJson = (k, v) => {
    try {
        if (v === null) window.localStorage.removeItem(k);
        else window.localStorage.setItem(k, JSON.stringify(v));
    } catch {
        // storage blocked: nothing is remembered, the game still works
    }
};

const DEFAULT_SETUP = {
    name: '',
    bot: { color: 'w', level: 'medium', time: 'none' },
    local: { white: '', black: '', time: 'none', flip: true },
    online: { color: 'w', time: '10+0' },
    prefs: { theme: 'emerald', sound: true, eval: true },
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

const formatClock = (ms) => {
    if (ms === Infinity) return '';
    const t = Math.max(0, ms);
    if (t < 10000) return `0:0${(t / 1000).toFixed(1)}`;
    const s = Math.ceil(t / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const START_COUNT = { p: 8, n: 2, b: 2, r: 2, q: 1 };

/** Pieces each side has taken, and the material balance from White's side. */
const captures = (board) => {
    const count = { w: {}, b: {} };
    board.forEach((p) => {
        if (!p) return;
        const c = colorOf(p);
        const t = p.toLowerCase();
        count[c][t] = (count[c][t] || 0) + 1;
    });
    const taken = { w: [], b: [] }; // taken.w = black pieces White has captured
    let balance = 0;
    ['q', 'r', 'b', 'n', 'p'].forEach((t) => {
        ['w', 'b'].forEach((c) => {
            const lost = Math.max(0, START_COUNT[t] - (count[c][t] || 0));
            for (let i = 0; i < lost; i += 1) taken[other(c)].push(c === 'w' ? t.toUpperCase() : t);
        });
        balance += ((count.w[t] || 0) - (count.b[t] || 0)) * PIECE_VALUE[t];
    });
    return { taken, balance };
};

const resultText = (g) => {
    const r = g.result;
    if (!r) return '';
    if (r.winner) {
        const w = g.players[r.winner].name;
        const l = g.players[other(r.winner)].name;
        switch (r.reason) {
            case 'checkmate': return `Checkmate! ${w} wins`;
            case 'resign': return `${l} resigned. ${w} wins`;
            case 'timeout': return `${l} ran out of time. ${w} wins`;
            case 'abandon': return `${l} left the game. ${w} wins`;
            default: return `${w} wins`;
        }
    }
    switch (r.reason) {
        case 'stalemate': return 'Stalemate. It’s a draw';
        case 'repetition': return 'Draw by threefold repetition';
        case 'fifty': return 'Draw by the 50-move rule';
        case 'material': return 'Draw: not enough pieces to mate';
        case 'agreement': return 'Draw agreed';
        case 'timeout': return 'Time ran out, but no mating material. Draw';
        default: return 'Draw';
    }
};

/* ------------------------------ main component ------------------------------ */

const Chess = () => {
    const router = useRouter();
    const [tab, setTab] = useState('bot'); // bot | local | online
    const [screen, setScreen] = useState('menu'); // menu | lobby | game
    const [setup, setSetup] = useState(DEFAULT_SETUP);
    const [saved, setSaved] = useState(null);
    const [loaded, setLoaded] = useState(false);
    const [game, setGame] = useState(null);
    const [net, setNet] = useState({ role: 'local', code: '', status: 'idle', error: '' });
    const [lobby, setLobby] = useState({ hostName: '', color: 'w', time: '10+0', guest: null });
    const [joinCode, setJoinCode] = useState('');
    const [copied, setCopied] = useState(false);

    const [selected, setSelected] = useState(null);
    const [drag, setDrag] = useState(null);
    const [promo, setPromo] = useState(null);
    const [viewPly, setViewPly] = useState(null); // null = following the live position
    const [flipped, setFlipped] = useState(false);
    const [localBottom, setLocalBottom] = useState('w');
    const [now, setNow] = useState(0);
    const [thinking, setThinking] = useState(false);

    const peerRef = useRef(null);
    const guestConnRef = useRef(null); // host: the one guest connection
    const hostConnRef = useRef(null); // guest: connection to the host
    const leavingRef = useRef(false);
    const clockOffsetRef = useRef(0); // guest: local time minus host time
    const lastSeenRef = useRef(0); // when we last heard from the other device
    const workerRef = useRef(null);
    const boardRef = useRef(null);
    const dragRef = useRef(null);
    const skipAnimRef = useRef(-1);
    const moveListRef = useRef(null);

    const gameRef = useRef(game);
    const lobbyRef = useRef(lobby);
    const netRef = useRef(net);
    const screenRef = useRef(screen);
    gameRef.current = game;
    lobbyRef.current = lobby;
    netRef.current = net;
    screenRef.current = screen;

    /* ---------- persistence ---------- */
    useEffect(() => {
        const s = readJson(SETUP_KEY);
        if (s) {
            setSetup({
                name: s.name || '',
                bot: { ...DEFAULT_SETUP.bot, ...s.bot },
                local: { ...DEFAULT_SETUP.local, ...s.local },
                online: { ...DEFAULT_SETUP.online, ...s.online },
                prefs: { ...DEFAULT_SETUP.prefs, ...s.prefs },
            });
            if (s.tab && ['bot', 'local', 'online'].includes(s.tab)) setTab(s.tab);
        }
        const g = readJson(SAVE_KEY);
        if (g && g.history && !g.result) setSaved(g);
        setLoaded(true);
    }, []);
    useEffect(() => {
        if (loaded) writeJson(SETUP_KEY, { ...setup, tab });
    }, [setup, tab, loaded]);
    // unfinished bot / same-device games survive a reload
    useEffect(() => {
        if (!loaded || net.role !== 'local' || !game) return;
        if (game.result || !game.history.length) writeJson(SAVE_KEY, null);
        else writeJson(SAVE_KEY, game);
    }, [game, net.role, loaded]);

    // ?room=CODE links open straight onto the join form
    useEffect(() => {
        const room = typeof router.query.room === 'string' ? router.query.room.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5) : '';
        if (room) {
            setTab('online');
            setJoinCode(room);
        }
    }, [router.query.room]);

    // tell the other device we're going, so it doesn't wait for a timeout
    const sayBye = () => {
        [hostConnRef.current, guestConnRef.current].forEach((conn) => {
            try {
                if (conn?.open) conn.send({ t: 'bye' });
            } catch {
                // already closed
            }
        });
    };

    useEffect(() => () => {
        leavingRef.current = true;
        sayBye();
        const peer = peerRef.current;
        setTimeout(() => peer?.destroy(), 250);
        workerRef.current?.terminate();
    }, []);

    const patchSetup = (section, patch) => setSetup((s) => ({ ...s, [section]: { ...s[section], ...patch } }));

    /* ---------- acting on the game ---------- */
    // Only the host (or the single device) changes the game; a guest sends requests to the host.
    const act = useCallback((action) => {
        if (!action) return;
        if (netRef.current.role === 'guest') {
            try {
                hostConnRef.current?.send({ t: 'action', action });
            } catch {
                // connection already gone: the close handler returns to the menu
            }
            return;
        }
        setGame((g) => (g ? applyAction(g, action, Date.now()) : g));
    }, []);

    /* ---------- host networking ---------- */
    const onGuestLeft = useCallback((peerId) => {
        if (guestConnRef.current?.peer !== peerId) return;
        guestConnRef.current = null;
        setLobby((l) => ({ ...l, guest: null }));
        setGame((g) => (g && !g.result ? applyAction(g, { type: 'pause' }, Date.now()) : g));
    }, []);

    const onHostConnection = useCallback((conn) => {
        conn.on('data', (msg) => {
            if (!msg || typeof msg !== 'object') return;
            if (guestConnRef.current?.peer === conn.peer) lastSeenRef.current = Date.now();
            if (msg.t === 'bye') {
                onGuestLeft(conn.peer);
                conn.close();
            } else if (msg.t === 'hello') {
                const g = gameRef.current;
                if (guestConnRef.current && guestConnRef.current.peer !== conn.peer) {
                    conn.send({ t: 'reject', reason: 'That room already has two players.' });
                    setTimeout(() => conn.close(), 400);
                    return;
                }
                if (g && g.result) {
                    // a finished game: drop back to the lobby so the newcomer can be seated
                    setGame(null);
                    setScreen('lobby');
                }
                guestConnRef.current = conn;
                lastSeenRef.current = Date.now();
                const name = cleanName(msg.name) || 'Guest';
                setLobby((l) => ({ ...l, guest: { name, peer: conn.peer } }));
                conn.send({ t: 'welcome' });
                if (g && g.paused) {
                    // the opponent is back: give them their seat again and restart the clock
                    const remote = g.players.w.kind === 'remote' ? 'w' : 'b';
                    const players = { ...g.players, [remote]: { ...g.players[remote], kind: 'remote', name } };
                    setGame((cur) => applyAction(cur, { type: 'resume', players }, Date.now()));
                }
            } else if (msg.t === 'action' && msg.action && typeof msg.action.type === 'string') {
                const g = gameRef.current;
                if (!g || guestConnRef.current?.peer !== conn.peer) return;
                const color = g.players.w.kind === 'remote' ? 'w' : g.players.b.kind === 'remote' ? 'b' : null;
                if (!color || !['move', 'resign', 'offerDraw', 'acceptDraw', 'declineDraw'].includes(msg.action.type)) return;
                act({ ...msg.action, color });
            }
        });
        conn.on('close', () => onGuestLeft(conn.peer));
        conn.on('error', () => onGuestLeft(conn.peer));
    }, [act, onGuestLeft]);

    // the host pushes the lobby + game to the guest whenever either changes
    useEffect(() => {
        if (net.role !== 'host') return;
        const conn = guestConnRef.current;
        if (!conn?.open) return;
        try {
            conn.send({ t: 'sync', lobby, game, hostNow: Date.now() });
        } catch {
            // the guest dropped mid-send; its close handler cleans up
        }
    }, [lobby, game, net.role]);

    const resetToMenu = useCallback((error = '') => {
        leavingRef.current = true;
        sayBye();
        const peer = peerRef.current;
        setTimeout(() => peer?.destroy(), 250); // give the goodbye a moment to go out
        peerRef.current = null;
        hostConnRef.current = null;
        guestConnRef.current = null;
        setGame(null);
        setNet({ role: 'local', code: '', status: 'idle', error });
        setScreen('menu');
        setViewPly(null);
        if (error) setTab('online');
        const g = readJson(SAVE_KEY);
        setSaved(g && !g.result ? g : null);
    }, []);

    const loadPeer = async () => {
        try {
            const { Peer } = await import('peerjs');
            return Peer;
        } catch {
            return null;
        }
    };

    const createRoom = async () => {
        leavingRef.current = false;
        setNet({ role: 'host', code: '', status: 'connecting', error: '' });
        const Peer = await loadPeer();
        if (!Peer) {
            setNet({ role: 'local', code: '', status: 'idle', error: 'Couldn’t load online play. Check your connection.' });
            return;
        }
        const open = (attempt) => {
            const code = makeCode();
            const peer = new Peer(PEER_PREFIX + code);
            peerRef.current = peer;
            peer.on('open', () => {
                setNet({ role: 'host', code, status: 'open', error: '' });
                setLobby({ hostName: cleanName(setup.name), color: setup.online.color, time: setup.online.time, guest: null });
                setGame(null);
                setScreen('lobby');
            });
            peer.on('connection', onHostConnection);
            peer.on('disconnected', () => {
                // lost the matchmaking server; an already connected guest keeps playing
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

    /* ---------- guest networking ---------- */
    const joinRoom = async () => {
        const code = joinCode.toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (code.length !== 5) {
            setNet((n) => ({ ...n, error: 'Room codes are 5 characters long.' }));
            return;
        }
        leavingRef.current = false;
        setNet({ role: 'guest', code, status: 'connecting', error: '' });
        const Peer = await loadPeer();
        if (!Peer) {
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
            conn.on('open', () => conn.send({ t: 'hello', name: cleanName(setup.name) }));
            conn.on('data', (msg) => {
                if (!msg || typeof msg !== 'object') return;
                lastSeenRef.current = Date.now();
                if (msg.t === 'bye') {
                    resetToMenu('The host closed the room.');
                } else if (msg.t === 'welcome') {
                    welcomed = true;
                    clearTimeout(timer);
                    setNet((n) => ({ ...n, status: 'open' }));
                    setScreen((s) => (s === 'menu' ? 'lobby' : s));
                } else if (msg.t === 'sync') {
                    if (typeof msg.hostNow === 'number') clockOffsetRef.current = Date.now() - msg.hostNow;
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

    /* ---------- heartbeat ---------- */
    // WebRTC can take a long time to notice a vanished peer, so both sides ping every few
    // seconds and say goodbye when the tab closes.
    const HEARTBEAT_MS = 3000;
    const DROP_AFTER_MS = 20000;
    useEffect(() => {
        if (net.role === 'local' || net.status !== 'open') return undefined;
        const otherConn = () => (net.role === 'host' ? guestConnRef.current : hostConnRef.current);
        const id = setInterval(() => {
            const conn = otherConn();
            if (!conn) return;
            if (Date.now() - lastSeenRef.current > DROP_AFTER_MS) {
                if (net.role === 'host') {
                    onGuestLeft(conn.peer);
                    conn.close();
                } else {
                    resetToMenu('Lost the connection to the host. Rejoin with the same code.');
                }
                return;
            }
            try {
                if (conn.open) conn.send({ t: 'ping' });
            } catch {
                // a failed send shows up as silence and is handled above
            }
        }, HEARTBEAT_MS);
        window.addEventListener('pagehide', sayBye);
        return () => {
            clearInterval(id);
            window.removeEventListener('pagehide', sayBye);
        };
    }, [net.role, net.status, onGuestLeft, resetToMenu]);

    /* ---------- starting games ---------- */
    const resetBoardUi = () => {
        setSelected(null);
        setPromo(null);
        setDrag(null);
        dragRef.current = null;
        setViewPly(null);
        setFlipped(false);
        setLocalBottom('w');
    };

    const startBot = () => {
        const me = resolveColor(setup.bot.color);
        const you = { name: cleanName(setup.name) || 'You', kind: 'human' };
        const persona = BOTS[setup.bot.level] || BOTS.medium;
        const bot = { name: persona.name, kind: 'cpu', rating: persona.rating, avatar: persona.piece };
        resetBoardUi();
        setGame(newGame({ mode: 'bot', level: setup.bot.level, time: setup.bot.time, players: me === 'w' ? { w: you, b: bot } : { w: bot, b: you } }));
        setScreen('game');
    };

    const startLocal = () => {
        resetBoardUi();
        setGame(newGame({
            mode: 'local',
            time: setup.local.time,
            players: {
                w: { name: cleanName(setup.local.white) || 'White', kind: 'human' },
                b: { name: cleanName(setup.local.black) || 'Black', kind: 'human' },
            },
        }));
        setScreen('game');
    };

    const startOnline = (hostColor = lobbyRef.current.color) => {
        const l = lobbyRef.current;
        if (!l.guest) return;
        const me = resolveColor(hostColor);
        const host = { name: l.hostName || 'Host', kind: 'human' };
        const guest = { name: l.guest.name, kind: 'remote' };
        resetBoardUi();
        setGame(newGame({ mode: 'online', time: l.time, players: me === 'w' ? { w: host, b: guest } : { w: guest, b: host } }));
        setScreen('game');
    };

    const rematch = () => {
        const g = gameRef.current;
        if (!g) return;
        if (g.mode === 'bot') {
            resetBoardUi();
            setGame(newGame({ mode: 'bot', level: g.level, time: g.time, players: g.players }));
        } else if (g.mode === 'local') {
            resetBoardUi();
            setGame(newGame({ mode: 'local', time: g.time, players: { w: g.players.b, b: g.players.w } }));
        } else {
            // players swap colours each rematch
            const hostWasWhite = g.players.w.kind === 'human';
            startOnline(hostWasWhite ? 'b' : 'w');
        }
        setScreen('game');
    };

    const resume = () => {
        if (!saved) return;
        resetBoardUi();
        const g = { ...saved, clock: saved.clock && { ...saved.clock, since: saved.clock.since !== null ? Date.now() : null } };
        setGame(g);
        setScreen('game');
    };

    const backToSetup = () => {
        setGame(null);
        setViewPly(null);
        if (net.role === 'host') setScreen('lobby');
        else {
            setScreen('menu');
            const g = readJson(SAVE_KEY);
            setSaved(g && !g.result ? g : null);
        }
    };

    /* ---------- the bot (runs in a Web Worker when possible) ---------- */
    const botKey = game && !game.result && !game.paused && net.role !== 'guest' && game.players[turnOf(game)].kind === 'cpu'
        ? `${game.id}:${game.seq}` : '';
    useEffect(() => {
        if (!botKey) {
            setThinking(false);
            return undefined;
        }
        const g = gameRef.current;
        const color = turnOf(g);
        const level = g.level || 'medium';
        const fen = currentFen(g);
        const seen = keysOf(g);
        const started = Date.now();
        let cancelled = false;
        setThinking(true);

        const play = (move) => {
            if (cancelled) return;
            const wait = Math.max(0, 450 - (Date.now() - started)); // never reply instantly, it feels robotic
            setTimeout(() => {
                if (cancelled) return;
                const cur = gameRef.current;
                if (!cur || `${cur.id}:${cur.seq}` !== botKey) return;
                setThinking(false);
                if (move) act({ type: 'move', color, ...move });
            }, wait);
        };

        let worker = workerRef.current;
        if (!worker && typeof Worker !== 'undefined') {
            try {
                worker = new Worker(new URL('../../utils/chessBot.worker.js', import.meta.url));
                workerRef.current = worker;
            } catch {
                worker = null;
            }
        }
        if (worker) {
            const onMessage = (e) => {
                if (e.data?.id === botKey) play(e.data.move);
            };
            const onError = () => play(pickBotMove(fen, level, seen));
            worker.addEventListener('message', onMessage);
            worker.addEventListener('error', onError);
            worker.postMessage({ id: botKey, fen, level, seen });
            return () => {
                cancelled = true;
                worker.removeEventListener('message', onMessage);
                worker.removeEventListener('error', onError);
            };
        }
        const t = setTimeout(() => play(pickBotMove(fen, level, seen)), 30);
        return () => {
            cancelled = true;
            clearTimeout(t);
        };
    }, [botKey, act]);

    /* ---------- clocks ---------- */
    const clockRunning = Boolean(game?.clock && game.clock.since !== null && !game.result && !game.paused);
    useEffect(() => {
        if (!clockRunning) return undefined;
        const id = setInterval(() => setNow(Date.now()), 100);
        return () => clearInterval(id);
    }, [clockRunning]);
    const clockNow = (now || Date.now()) - (net.role === 'guest' ? clockOffsetRef.current : 0);

    // the referee flags a player whose time has run out
    useEffect(() => {
        if (!clockRunning || net.role === 'guest') return;
        const t = turnOf(game);
        if (timeLeft(game, t, Date.now()) <= 0) act({ type: 'timeout' });
    }, [now, clockRunning, game, net.role, act]);

    /* ---------- derived state ---------- */
    const livePly = game ? game.history.length : 0;
    const shownPly = viewPly === null ? livePly : Math.min(viewPly, livePly);
    const viewing = Boolean(game) && shownPly !== livePly;
    const fen = game ? fenAt(game, shownPly) : START_FEN;
    const pos = useMemo(() => parseFen(fen), [fen]);
    const turn = pos.turn;
    const legal = useMemo(() => (game && !viewing && !game.result ? legalMoves(pos) : []), [game, viewing, pos]);

    const controls = (color) => {
        if (!game) return false;
        const kind = game.players[color].kind;
        if (net.role === 'guest') return kind === 'remote';
        return kind === 'human';
    };
    const myColor = !game ? 'w'
        : game.mode === 'local' ? null
            : net.role === 'guest' ? (game.players.w.kind === 'remote' ? 'w' : 'b')
                : (game.players.w.kind === 'human' ? 'w' : 'b');
    const interactive = Boolean(game) && !viewing && !game.result && !game.paused && controls(turn) && !promo;

    // same-device games turn the board towards whoever is moving, after a short beat
    useEffect(() => {
        if (!game || game.mode !== 'local' || !setup.local.flip || game.result) return undefined;
        const t = setTimeout(() => setLocalBottom(turnOf(game)), 650);
        return () => clearTimeout(t);
    }, [game, setup.local.flip]);

    let bottom = 'w';
    if (game) {
        if (game.mode === 'local') bottom = setup.local.flip ? localBottom : 'w';
        else bottom = myColor;
    }
    if (flipped) bottom = other(bottom);

    const lastMove = shownPly > 0 ? game.history[shownPly - 1] : null;
    const animate = Boolean(lastMove) && skipAnimRef.current !== `${game?.id}:${shownPly}`;
    const checkSq = inCheck(pos) ? pos.b.indexOf(turn === 'w' ? 'K' : 'k') : -1;
    const targets = useMemo(() => {
        const map = new Map();
        if (selected !== null) legal.filter((m) => m.from === selected).forEach((m) => map.set(m.to, m));
        return map;
    }, [legal, selected]);
    const { taken, balance } = useMemo(() => captures(pos.b), [pos]);

    // clear any selection when the position changes under us
    useEffect(() => {
        setSelected(null);
        setPromo(null);
    }, [fen]);

    // bring the board into view when a game starts (the page header pushes it below the fold)
    const cardRef = useRef(null);
    const gameId = game?.id;
    useEffect(() => {
        if (screen !== 'game' || !cardRef.current) return;
        const top = cardRef.current.getBoundingClientRect().top + window.scrollY - 84; // clear the fixed navbar
        if (Math.abs(window.scrollY - top) > 40) window.scrollTo({ top, behavior: 'smooth' });
    }, [screen, gameId]);

    // keep the latest move in view in the move list
    useEffect(() => {
        const el = moveListRef.current;
        if (!el) return;
        // scroll only the list itself, never the page
        const active = el.querySelector('.current');
        if (active) {
            const row = active.parentElement;
            if (row.offsetTop < el.scrollTop) el.scrollTop = row.offsetTop - 6;
            else if (row.offsetTop + row.offsetHeight > el.scrollTop + el.clientHeight) el.scrollTop = row.offsetTop + row.offsetHeight - el.clientHeight + 6;
        } else if (viewPly === null) el.scrollTop = el.scrollHeight;
    }, [livePly, shownPly, viewPly]);

    /* ---------- moving pieces ---------- */
    const tryMove = (from, to, viaDrag = false) => {
        const options = legal.filter((m) => m.from === from && m.to === to);
        if (!options.length) return false;
        if (options.length > 1) {
            setPromo({ from, to, color: turn, viaDrag });
            return true;
        }
        if (viaDrag) skipAnimRef.current = `${game.id}:${livePly + 1}`;
        act({ type: 'move', color: turn, from, to });
        setSelected(null);
        return true;
    };

    const onPromo = (t) => {
        if (!promo) return;
        if (promo.viaDrag) skipAnimRef.current = `${game.id}:${livePly + 1}`;
        act({ type: 'move', color: promo.color, from: promo.from, to: promo.to, promo: t });
        setPromo(null);
        setSelected(null);
    };

    const ownPiece = (sq) => {
        const p = pos.b[sq];
        return Boolean(p) && colorOf(p) === turn;
    };

    const tapSquare = (sq) => {
        if (!interactive) return;
        if (selected !== null && targets.has(sq)) {
            tryMove(selected, sq);
            return;
        }
        if (ownPiece(sq)) setSelected(selected === sq ? null : sq);
        else setSelected(null);
    };

    const squareAt = (clientX, clientY) => {
        const el = boardRef.current;
        if (!el) return -1;
        const rect = el.getBoundingClientRect();
        const c = Math.floor(((clientX - rect.left) / rect.width) * 8);
        const r = Math.floor(((clientY - rect.top) / rect.height) * 8);
        if (c < 0 || c > 7 || r < 0 || r > 7) return -1;
        const i = r * 8 + c;
        return bottom === 'w' ? i : 63 - i;
    };

    const onPointerDown = (e) => {
        if (!interactive || (e.pointerType === 'mouse' && e.button !== 0)) return;
        const sq = squareAt(e.clientX, e.clientY);
        if (sq < 0) return;
        if (selected !== null && targets.has(sq)) {
            tryMove(selected, sq);
            return;
        }
        if (!ownPiece(sq)) {
            setSelected(null);
            return;
        }
        e.preventDefault();
        const wasSelected = selected === sq;
        setSelected(sq);
        const rect = boardRef.current.getBoundingClientRect();
        const size = rect.width / 8;
        dragRef.current = { from: sq, x0: e.clientX, y0: e.clientY, moved: false, wasSelected, rect, size };
        try {
            boardRef.current.setPointerCapture(e.pointerId);
        } catch {
            // capture unsupported: dragging still works while the pointer stays over the board
        }
    };

    const onPointerMove = (e) => {
        const d = dragRef.current;
        if (!d) return;
        const dist = Math.hypot(e.clientX - d.x0, e.clientY - d.y0);
        if (!d.moved && dist < 5) return;
        d.moved = true;
        setDrag({ from: d.from, moved: true, x: e.clientX - d.rect.left - d.size / 2, y: e.clientY - d.rect.top - d.size / 2 });
    };

    const onPointerUp = (e) => {
        const d = dragRef.current;
        dragRef.current = null;
        setDrag(null);
        if (!d) return;
        try {
            boardRef.current?.releasePointerCapture(e.pointerId);
        } catch {
            // already released
        }
        if (!d.moved) {
            if (d.wasSelected) setSelected(null); // a second tap on the same piece deselects it
            return;
        }
        const to = squareAt(e.clientX, e.clientY);
        if (to >= 0 && to !== d.from) tryMove(d.from, to, true);
    };

    /* ---------- history navigation ---------- */
    const goTo = useCallback((ply) => {
        const g = gameRef.current;
        if (!g) return;
        const p = Math.max(0, Math.min(ply, g.history.length));
        setViewPly(p >= g.history.length ? null : p);
        setSelected(null);
    }, []);

    useEffect(() => {
        if (screen !== 'game') return undefined;
        const onKey = (e) => {
            const tag = e.target?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
            if (e.key === 'ArrowLeft') {
                e.preventDefault();
                goTo(shownPly - 1);
            } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                goTo(shownPly + 1);
            } else if (e.key === 'Escape') {
                setSelected(null);
                setPromo(null);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [screen, shownPly, goTo]);

    /* ---------- in-game actions ---------- */
    const undo = () => {
        if (!game || net.role !== 'local') return;
        let plies = 1;
        if (game.mode === 'bot') {
            const human = game.players.w.kind === 'human' ? 'w' : 'b';
            plies = turnOf(game) === human ? 2 : 1;
            // if the bot opened and only its move is on the board, there is nothing of ours to take back
            if (game.history.length < plies || (plies === 2 && game.history.length === 1)) return;
        }
        setViewPly(null);
        act({ type: 'undo', plies });
    };

    const resign = () => {
        if (!game || game.result) return;
        const color = game.mode === 'local' ? turnOf(game) : myColor;
        // eslint-disable-next-line no-alert
        if (!window.confirm(`${game.mode === 'local' ? `${game.players[color].name}, resign` : 'Resign'} this game?`)) return;
        act({ type: 'resign', color });
    };

    const offerDraw = () => {
        if (!game || game.result) return;
        if (game.mode === 'local') {
            // eslint-disable-next-line no-alert
            if (window.confirm('Agree to a draw?')) {
                setGame((g) => applyAction(applyAction(g, { type: 'offerDraw', color: 'w' }, Date.now()), { type: 'acceptDraw', color: 'b' }, Date.now()));
            }
            return;
        }
        act({ type: 'offerDraw', color: myColor });
    };

    const shareLink = typeof window !== 'undefined' && net.code ? `${window.location.origin}/games/chess?room=${net.code}` : '';
    const copyLink = async () => {
        try {
            await navigator.clipboard.writeText(shareLink);
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
        } catch {
            // clipboard blocked: the code is still on screen
        }
    };

    /* ---------- preferences: board style, sound, evaluation bar ---------- */
    const prefs = setup.prefs;
    const setPref = (patch) => setSetup((s) => ({ ...s, prefs: { ...s.prefs, ...patch } }));
    useEffect(() => {
        setMuted(!prefs.sound);
    }, [prefs.sound]);

    /* ---------- sounds ---------- */
    const soundPlyRef = useRef({ id: null, ply: 0 });
    useEffect(() => {
        if (!game) return;
        const prev = soundPlyRef.current;
        soundPlyRef.current = { id: game.id, ply: shownPly };
        if (prev.id !== game.id) {
            if (!game.history.length) playSound('start');
            return;
        }
        if (prev.ply === shownPly || shownPly === 0) return;
        const { san } = game.history[shownPly - 1];
        if (san.includes('#') || game.result) return; // the result jingle covers the final move
        if (san.includes('+')) playSound('check');
        else if (san.includes('=')) playSound('promote');
        else if (san.includes('x')) playSound('capture');
        else if (san.startsWith('O-O')) playSound('castle');
        else playSound('move');
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [shownPly, game?.id]);

    const resultKey = game?.result ? `${game.id}:${game.result.reason}` : '';
    useEffect(() => {
        if (!resultKey) return;
        const g = gameRef.current;
        const { winner } = g.result;
        if (!winner) playSound('draw');
        else if (g.mode === 'local' || winner === myColor) playSound('win');
        else playSound('lose');
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [resultKey]);

    const offerKey = game?.drawOffer && game.drawOffer !== myColor ? `${game.id}:${game.seq}` : '';
    useEffect(() => {
        if (offerKey) playSound('notify');
    }, [offerKey]);

    /* ---------- evaluation bar (not shown in online games) ---------- */
    const [evaluation, setEvaluation] = useState(null);
    const evalWorkerRef = useRef(null);
    const showEval = Boolean(game) && game.mode !== 'online' && prefs.eval;
    useEffect(() => {
        if (!showEval) return undefined;
        let cancelled = false;
        const t = setTimeout(() => {
            let w = evalWorkerRef.current;
            if (!w && typeof Worker !== 'undefined') {
                try {
                    w = new Worker(new URL('../../utils/chessBot.worker.js', import.meta.url));
                    evalWorkerRef.current = w;
                } catch {
                    w = null;
                }
            }
            if (!w) return;
            w.onmessage = (e) => {
                if (!cancelled && e.data?.id === fen && e.data.evaluation) setEvaluation({ fen, ...e.data.evaluation });
            };
            w.postMessage({ id: fen, type: 'eval', fen });
        }, 150);
        return () => {
            cancelled = true;
            clearTimeout(t);
        };
    }, [fen, showEval]);
    useEffect(() => () => evalWorkerRef.current?.terminate(), []);

    const shareRoom = async () => {
        try {
            await navigator.share({ title: 'Chess with me', text: `Join my chess room: ${net.code}`, url: shareLink });
        } catch {
            // cancelled or unsupported
        }
    };
    const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
    const [codeCopied, setCodeCopied] = useState(false);
    const copyCode = async () => {
        try {
            await navigator.clipboard.writeText(net.code);
            setCodeCopied(true);
            setTimeout(() => setCodeCopied(false), 1600);
        } catch {
            // clipboard blocked
        }
    };

    const cycleTheme = () => {
        const i = THEMES.findIndex((t) => t.key === prefs.theme);
        setPref({ theme: THEMES[(i + 1) % THEMES.length].key });
    };

    /* ================= menu ================= */
    if (screen === 'menu') {
        const cta = { bot: startBot, local: startLocal };
        return (
            <div className="gameCard chess chArena">
                <ChessDefs />
                <div className="chFloaters" aria-hidden="true">
                    {['n', 'Q', 'r', 'B', 'k', 'P'].map((p, i) => <ChessPiece key={p} piece={p} className={`f${i}`} />)}
                </div>

                <span className="chEyebrow"><Swords aria-hidden="true" /> Choose your battle</span>
                <div className="chModes">
                    <ModeCard active={tab === 'bot'} onClick={() => setTab('bot')} title="vs Bot" sub="Three AI rivals" art={MODE_ART.bot} />
                    <ModeCard active={tab === 'local'} onClick={() => setTab('local')} title="Pass & Play" sub="Two players, one screen" art={MODE_ART.local} />
                    <ModeCard active={tab === 'online'} onClick={() => setTab('online')} title="Online" sub="Challenge a friend" art={MODE_ART.online} />
                </div>

                {saved && tab !== 'online' && (
                    <div className="chResume">
                        <span className="txt">
                            <Play aria-hidden="true" />
                            <span>Unfinished: <b>{saved.players.w.name}</b> vs <b>{saved.players.b.name}</b> · move {Math.ceil(saved.history.length / 2) || 1}</span>
                        </span>
                        <span className="chBtnRow">
                            <button type="button" className="chBtn primary sm" onClick={resume}>Resume</button>
                            <button type="button" className="chIconBtn" onClick={() => { writeJson(SAVE_KEY, null); setSaved(null); }} aria-label="Discard saved game"><X aria-hidden="true" /></button>
                        </span>
                    </div>
                )}

                <div className="chPanel" key={tab}>
                    {tab === 'bot' && (
                        <>
                            <h3 className="chStep"><span>1</span> Pick your opponent</h3>
                            <div className="chOpps">
                                {Object.keys(BOTS).map((lvl) => (
                                    <OpponentCard key={lvl} level={lvl} active={setup.bot.level === lvl} onClick={() => patchSetup('bot', { level: lvl })} />
                                ))}
                            </div>
                            <h3 className="chStep"><span>2</span> Choose your side</h3>
                            <SidePicker value={setup.bot.color} onChange={(color) => patchSetup('bot', { color })} />
                            <h3 className="chStep"><span>3</span> Time control</h3>
                            <TimePicker value={setup.bot.time} onChange={(time) => patchSetup('bot', { time })} />
                        </>
                    )}

                    {tab === 'local' && (
                        <>
                            <h3 className="chStep"><span>1</span> Who&apos;s playing?</h3>
                            <div className="chVsNames">
                                <label className="chNameCard side-w">
                                    <Avatar name={setup.local.white || 'White'} side="w" size="lg" />
                                    <span className="lbl">White</span>
                                    <input className="chInput" value={setup.local.white} maxLength={16} placeholder="Player 1" onChange={(e) => patchSetup('local', { white: e.target.value })} />
                                </label>
                                <span className="chVsBadge sm">VS</span>
                                <label className="chNameCard side-b">
                                    <Avatar name={setup.local.black || 'Black'} side="b" size="lg" />
                                    <span className="lbl">Black</span>
                                    <input className="chInput" value={setup.local.black} maxLength={16} placeholder="Player 2" onChange={(e) => patchSetup('local', { black: e.target.value })} />
                                </label>
                            </div>
                            <h3 className="chStep"><span>2</span> Time control</h3>
                            <TimePicker value={setup.local.time} onChange={(time) => patchSetup('local', { time })} />
                            <Toggle checked={setup.local.flip} onChange={(flip) => patchSetup('local', { flip })} label="Turn the board to face whoever is moving" Icon={ArrowUpDown} />
                        </>
                    )}

                    {tab === 'online' && (
                        <>
                            <h3 className="chStep"><span>1</span> Your player tag</h3>
                            <label className="chTag">
                                <Avatar name={setup.name || 'Player'} size="lg" />
                                <input className="chInput" value={setup.name} maxLength={16} placeholder="Enter your name" onChange={(e) => setSetup((s) => ({ ...s, name: e.target.value }))} />
                            </label>
                            <h3 className="chStep"><span>2</span> Create or join a room</h3>
                            <div className="chOnline">
                                <div className="chOnlineBox host">
                                    <span className="ico"><Crown aria-hidden="true" /></span>
                                    <h4>Host a match</h4>
                                    <p>Get a room code to send to a friend. Keep this tab open while you play.</p>
                                    <button type="button" className="chBtn primary" onClick={createRoom} disabled={net.status === 'connecting'}>
                                        <Users aria-hidden="true" /> {net.status === 'connecting' && net.role === 'host' ? 'Opening room…' : 'Create room'}
                                    </button>
                                </div>
                                <div className="chOnlineBox join">
                                    <span className="ico"><Link2 aria-hidden="true" /></span>
                                    <h4>Join a match</h4>
                                    <CodeInput value={joinCode} onChange={setJoinCode} onEnter={joinRoom} />
                                    <button type="button" className="chBtn ghost" onClick={joinRoom} disabled={net.status === 'connecting' || joinCode.length !== 5}>
                                        <Globe aria-hidden="true" /> {net.status === 'connecting' && net.role === 'guest' ? 'Connecting…' : 'Join room'}
                                    </button>
                                </div>
                            </div>
                            {net.error && <p className="chError" role="alert">{net.error}</p>}
                        </>
                    )}

                    <details className="chCustomize">
                        <summary><Palette aria-hidden="true" /> Board style &amp; sound</summary>
                        <ThemePicker value={prefs.theme} onChange={(theme) => setPref({ theme })} />
                        <div className="chToggles">
                            <Toggle checked={prefs.sound} onChange={(sound) => setPref({ sound })} label="Sound effects" Icon={Volume2} />
                            <Toggle checked={prefs.eval} onChange={(v) => setPref({ eval: v })} label="Evaluation bar (offline games)" Icon={Activity} />
                        </div>
                    </details>
                </div>

                {tab !== 'online' && (
                    <button type="button" className="chBtn primary xl" onClick={cta[tab]}>
                        <Swords aria-hidden="true" /> {tab === 'bot' ? `Challenge ${BOTS[setup.bot.level].name}` : 'Start match'}
                    </button>
                )}
            </div>
        );
    }

    /* ================= online lobby ================= */
    if (screen === 'lobby') {
        const isHost = net.role === 'host';
        const setLobbyOpt = (patch) => {
            setLobby((l) => ({ ...l, ...patch }));
            setSetup((s) => ({ ...s, online: { ...s.online, ...patch } }));
        };
        const hostSide = lobby.color;
        const guestSide = hostSide === 'random' ? 'random' : other(hostSide);
        const sideText = (c) => ({ w: 'Plays White', b: 'Plays Black', random: 'Side decided at random' }[c]);
        const slot = (name, side, kind, you, tag) => (
            <div className={`chSlot ${you ? 'mine' : ''}`}>
                <Avatar name={name} side={side === 'random' ? null : side} kind={kind} size="xl" />
                <span className="nm">{name}{you && <em>YOU</em>}</span>
                <span className="meta">{tag} · {sideText(side)}</span>
            </div>
        );
        return (
            <div className="gameCard chess chArena lobby">
                <ChessDefs />
                <span className="chEyebrow"><Globe aria-hidden="true" /> Private room</span>
                <CodeTiles code={net.code} />
                <div className="chBtnRow">
                    <button type="button" className="chBtn ghost sm" onClick={copyCode}>{codeCopied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />} {codeCopied ? 'Copied' : 'Copy code'}</button>
                    {isHost && <button type="button" className="chBtn ghost sm" onClick={copyLink}>{copied ? <Check aria-hidden="true" /> : <Link2 aria-hidden="true" />} {copied ? 'Link copied' : 'Copy invite link'}</button>}
                    {isHost && canShare && <button type="button" className="chBtn ghost sm" onClick={shareRoom}><Share2 aria-hidden="true" /> Share</button>}
                </div>

                <div className="chVs">
                    {slot(lobby.hostName || 'Host', hostSide, 'human', isHost, 'Host')}
                    <div className="chVsBadge"><Swords aria-hidden="true" /><span>VS</span></div>
                    {lobby.guest ? (
                        <div className="chSlotIn">{slot(lobby.guest.name, guestSide, 'remote', !isHost, 'Challenger')}</div>
                    ) : (
                        <div className="chSlot waiting">
                            <span className="chRadar" aria-hidden="true"><i /><i /><i /><Users /></span>
                            <span className="nm">Waiting for a challenger</span>
                            <span className="meta">Send them the code or invite link</span>
                        </div>
                    )}
                </div>

                <div className="chPanel compact">
                    <h3 className="chStep"><span><Crown aria-hidden="true" /></span> {isHost ? 'Your side' : 'Host plays'}</h3>
                    <SidePicker value={lobby.color} onChange={(color) => setLobbyOpt({ color })} disabled={!isHost} />
                    <h3 className="chStep"><span><Activity aria-hidden="true" /></span> Time control</h3>
                    {isHost ? <TimePicker value={lobby.time} onChange={(time) => setLobbyOpt({ time })} /> : <p className="chReadonly">{timeLabel(lobby.time)}</p>}
                </div>

                {isHost ? (
                    <button type="button" className={`chBtn primary xl ${lobby.guest ? 'ready' : ''}`} onClick={() => startOnline()} disabled={!lobby.guest}>
                        <Swords aria-hidden="true" /> {lobby.guest ? 'Start match' : 'Waiting for a challenger…'}
                    </button>
                ) : (
                    <p className="chWaitHost"><span className="chThinking"><i /><i /><i /></span> Waiting for the host to start the match</p>
                )}
                <button type="button" className="chLinkBtn muted" onClick={() => resetToMenu()}>
                    <LogOut aria-hidden="true" /> {isHost ? 'Close room' : 'Leave room'}
                </button>
            </div>
        );
    }

    /* ================= game ================= */
    const top = other(bottom);
    const authority = net.role !== 'guest';
    const showClock = Boolean(game.clock);
    const lowTime = (c) => showClock && timeLeft(game, c, clockNow) < 20000;
    const youLabel = (c) => game.mode !== 'local' && c === myColor;
    const remoteColor = game.players.w.kind === 'remote' ? 'w' : game.players.b.kind === 'remote' ? 'b' : null;
    const liveTurn = turnOf(game);
    const liveInCheck = !game.result && inCheck(parseFen(currentFen(game)));

    let status;
    let statusKind = 'turn';
    if (game.result) {
        status = resultText(game);
        statusKind = 'done';
    } else if (game.paused) {
        status = authority ? 'Opponent disconnected. Waiting for them to rejoin…' : 'Paused';
        statusKind = 'warn';
    } else if (game.mode === 'local') status = `${game.players[liveTurn].name} to move`;
    else if (controls(liveTurn)) status = 'Your move';
    else status = game.players[liveTurn].kind === 'cpu' ? `${game.players[liveTurn].name} is thinking…` : `Waiting for ${game.players[liveTurn].name}…`;
    if (liveInCheck) statusKind = 'check';

    const theyOfferedDraw = game.drawOffer && !game.result && game.mode === 'online' && game.drawOffer !== myColor;
    const iOfferedDraw = game.drawOffer && !game.result && game.mode === 'online' && game.drawOffer === myColor;

    // the result screen, from this player's point of view
    const winnerColor = game.result?.winner;
    let outcome = 'draw';
    if (winnerColor) outcome = game.mode === 'local' || winnerColor === myColor ? 'win' : 'lose';
    let headline = 'DRAW';
    if (outcome === 'win') headline = game.mode === 'local' ? `${game.players[winnerColor].name} wins` : 'VICTORY';
    if (outcome === 'lose') headline = 'DEFEAT';
    const durationMs = game.endedAt && game.startedAt ? game.endedAt - game.startedAt : 0;
    const duration = durationMs ? `${Math.floor(durationMs / 60000)}:${String(Math.floor((durationMs % 60000) / 1000)).padStart(2, '0')}` : '–';
    const Emblem = outcome === 'win' ? Crown : outcome === 'lose' ? Skull : Handshake;

    const overlay = game.result && !viewing ? (
        <div className={`chResult ${outcome}`}>
            {outcome === 'win' && <Confetti />}
            <span className="emblem"><Emblem aria-hidden="true" /></span>
            <div className="headline">{headline}</div>
            <div className="sub">{resultText(game)}</div>
            <div className="stats">
                <span><b>{Math.ceil(game.history.length / 2)}</b>moves</span>
                <span><b>{duration}</b>time</span>
                <span><b>{(TIME_OPTIONS.find((o) => o.key === game.time) || TIME_OPTIONS[0]).cat}</b>mode</span>
            </div>
            <div className="actions">
                {authority ? (
                    <>
                        <button type="button" className="chBtn primary" onClick={rematch}><RotateCcw aria-hidden="true" /> {game.mode === 'bot' ? 'Play again' : 'Rematch'}</button>
                        <button type="button" className="chBtn ghost" onClick={backToSetup}>{net.role === 'host' ? 'Back to lobby' : 'New setup'}</button>
                    </>
                ) : (
                    <span className="wait"><span className="chThinking"><i /><i /><i /></span> Waiting for the host to start a rematch</span>
                )}
            </div>
            <button type="button" className="chLinkBtn" onClick={() => goTo(livePly - 1)}>Review the game</button>
        </div>
    ) : null;

    const pairs = [];
    for (let i = 0; i < game.history.length; i += 2) pairs.push([game.history[i], game.history[i + 1]]);

    const card = (c) => {
        const left = showClock ? timeLeft(game, c, clockNow) : Infinity;
        return (
            <PlayerCard
                player={game.players[c]}
                side={c}
                you={youLabel(c)}
                taken={taken[c]}
                balance={c === 'w' ? balance : -balance}
                clockText={showClock ? formatClock(left) : ''}
                clockPct={showClock ? left / Math.max(game.clock.base, 1) : 0}
                active={!game.result && !game.paused && liveTurn === c}
                low={lowTime(c)}
                thinking={thinking && liveTurn === c}
            />
        );
    };

    const canUndo = net.role === 'local' && game.history.length > 0 && !(game.mode === 'bot' && game.history.length === 1 && game.players[liveTurn].kind === 'human' && game.players.w.kind === 'cpu');
    const modeLabel = game.mode === 'bot' ? 'vs Bot' : game.mode === 'local' ? 'Pass & Play' : 'Online';
    const mated = game.result?.reason === 'checkmate' && !viewing;

    return (
        <div className="gameCard chess chArena playing" ref={cardRef}>
            <ChessDefs />
            <div className="chStage">
                <div className="chMain">
                    {card(top)}
                    <div className="chBoardRow">
                        {showEval && <EvalBar evaluation={evaluation} bottom={bottom} />}
                        <Board
                            fen={fen}
                            bottom={bottom}
                            lastMove={lastMove}
                            animate={animate}
                            interactive={interactive}
                            selected={selected}
                            targets={targets}
                            checkSq={checkSq}
                            onPointerDown={onPointerDown}
                            onPointerMove={onPointerMove}
                            onPointerUp={onPointerUp}
                            onKeyTap={tapSquare}
                            drag={drag}
                            boardRef={boardRef}
                            promo={promo}
                            onPromo={onPromo}
                            onCancelPromo={() => setPromo(null)}
                            overlay={overlay}
                            theme={prefs.theme}
                            gameKey={game.id}
                            mated={mated}
                        />
                    </div>
                    {card(bottom)}
                </div>

                <aside className="chSide">
                    <div className="chSideHead">
                        <span className="chModeTag">
                            <Swords aria-hidden="true" /> {modeLabel}
                            {net.role !== 'local' && <b>{net.code}</b>}
                            {net.role === 'host' && (
                                <button type="button" className="chIconBtn sm" onClick={copyLink} aria-label="Copy invite link" title="Copy invite link">
                                    {copied ? <Check aria-hidden="true" /> : <Link2 aria-hidden="true" />}
                                </button>
                            )}
                        </span>
                        <span className="chQuick">
                            <button type="button" className="chIconBtn" onClick={() => setPref({ sound: !prefs.sound })} aria-label={prefs.sound ? 'Mute sounds' : 'Turn sounds on'} title={prefs.sound ? 'Mute' : 'Unmute'}>
                                {prefs.sound ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
                            </button>
                            <button type="button" className="chIconBtn" onClick={cycleTheme} aria-label="Change board style" title={`Board: ${THEMES.find((t) => t.key === prefs.theme)?.name}`}>
                                <Palette aria-hidden="true" />
                            </button>
                            {game.mode !== 'online' && (
                                <button type="button" className={`chIconBtn ${prefs.eval ? 'on' : ''}`} onClick={() => setPref({ eval: !prefs.eval })} aria-label="Toggle evaluation bar" title="Evaluation bar">
                                    <Activity aria-hidden="true" />
                                </button>
                            )}
                        </span>
                    </div>

                    <div className={`chStatus ${statusKind}`} aria-live="polite">
                        <span className="dot" aria-hidden="true">
                            {statusKind === 'done' ? <Trophy /> : <ChessPiece piece={liveTurn === 'w' ? 'K' : 'k'} />}
                        </span>
                        <span className="txt">
                            <b>{statusKind === 'check' ? 'Check!' : statusKind === 'done' ? 'Game over' : statusKind === 'warn' ? 'Paused' : `${colorName(liveTurn)} to move`}</b>
                            <span>{status}</span>
                        </span>
                    </div>

                    {viewing && (
                        <div className="chBanner">
                            <span>Reviewing move {Math.ceil(shownPly / 2) || 0}{shownPly === 0 ? ' (start)' : ''}</span>
                            <button type="button" className="chBtn primary sm" onClick={() => goTo(livePly)}>Back to live</button>
                        </div>
                    )}

                    {game.paused && authority && remoteColor && (
                        <div className="chBanner warn">
                            <span>Wait, or finish the game now:</span>
                            <div className="chBtnRow">
                                <button type="button" className="chBtn ghost sm" onClick={() => act({ type: 'abandon', winner: other(remoteColor) })}>
                                    <Trophy aria-hidden="true" /> Claim the win
                                </button>
                                <button
                                    type="button"
                                    className="chBtn ghost sm"
                                    onClick={() => act({
                                        type: 'resume',
                                        players: { ...game.players, [remoteColor]: { name: BOTS.medium.name, kind: 'cpu', rating: BOTS.medium.rating, avatar: BOTS.medium.piece } },
                                    })}
                                >
                                    <Bot aria-hidden="true" /> Bot plays on
                                </button>
                            </div>
                        </div>
                    )}

                    {theyOfferedDraw && (
                        <div className="chBanner offer">
                            <span><Handshake aria-hidden="true" /> {game.players[game.drawOffer].name} offers a draw</span>
                            <div className="chBtnRow">
                                <button type="button" className="chBtn primary sm" onClick={() => act({ type: 'acceptDraw', color: myColor })}><Check aria-hidden="true" /> Accept</button>
                                <button type="button" className="chBtn danger sm" onClick={() => act({ type: 'declineDraw', color: myColor })}><X aria-hidden="true" /> Decline</button>
                            </div>
                        </div>
                    )}
                    {iOfferedDraw && <div className="chBanner muted"><span><Handshake aria-hidden="true" /> Draw offered. Waiting for a reply…</span></div>}

                    <div className="chMovesBox">
                        <div className="chMovesHead"><span>Moves</span><span>{game.history.length ? `${Math.ceil(game.history.length / 2)} played` : ''}</span></div>
                        <ol className="chMoves" ref={moveListRef} aria-label="Moves">
                            {pairs.length === 0 && <li className="empty">Make the first move. White starts.</li>}
                            {pairs.map(([w, b], i) => (
                                // eslint-disable-next-line react/no-array-index-key
                                <li key={i}>
                                    <span className="no">{i + 1}</span>
                                    <button type="button" className={shownPly === i * 2 + 1 ? 'current' : ''} onClick={() => goTo(i * 2 + 1)}><Figurine san={w.san} side="w" /></button>
                                    {b ? <button type="button" className={shownPly === i * 2 + 2 ? 'current' : ''} onClick={() => goTo(i * 2 + 2)}><Figurine san={b.san} side="b" /></button> : <span />}
                                </li>
                            ))}
                        </ol>
                        <div className="chNav" role="group" aria-label="Step through moves">
                            <button type="button" onClick={() => goTo(0)} disabled={shownPly === 0} aria-label="First position"><ChevronsLeft aria-hidden="true" /></button>
                            <button type="button" onClick={() => goTo(shownPly - 1)} disabled={shownPly === 0} aria-label="Previous move"><ChevronLeft aria-hidden="true" /></button>
                            <button type="button" onClick={() => goTo(shownPly + 1)} disabled={!viewing} aria-label="Next move"><ChevronRight aria-hidden="true" /></button>
                            <button type="button" onClick={() => goTo(livePly)} disabled={!viewing} aria-label="Latest move"><ChevronsRight aria-hidden="true" /></button>
                            <button type="button" onClick={() => setFlipped((f) => !f)} aria-label="Flip board" title="Flip board"><ArrowUpDown aria-hidden="true" /></button>
                        </div>
                    </div>

                    <div className="chActions">
                        {net.role === 'local' && !game.result && (
                            <button type="button" className="chAct" onClick={undo} disabled={!canUndo}><Undo2 aria-hidden="true" /><span>Undo</span></button>
                        )}
                        {game.mode !== 'bot' && !game.result && !game.paused && (
                            <button type="button" className="chAct" onClick={offerDraw} disabled={Boolean(game.drawOffer)}><Handshake aria-hidden="true" /><span>{game.mode === 'local' ? 'Draw' : 'Offer draw'}</span></button>
                        )}
                        {!game.result && (
                            <button type="button" className="chAct danger" onClick={resign} disabled={game.paused}><Flag aria-hidden="true" /><span>Resign</span></button>
                        )}
                        {authority && !game.result && (
                            <button type="button" className="chAct" onClick={backToSetup}><RotateCcw aria-hidden="true" /><span>{net.role === 'host' ? 'End game' : 'New game'}</span></button>
                        )}
                        {net.role !== 'local' && (
                            <button type="button" className="chAct danger" onClick={() => resetToMenu()}><LogOut aria-hidden="true" /><span>{net.role === 'host' ? 'Close room' : 'Leave'}</span></button>
                        )}
                    </div>
                </aside>
            </div>
        </div>
    );
};

export default Chess;
