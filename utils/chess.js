/* ============================================================================
   Chess rules + a small bot. No dependencies, no DOM: shared by the Chess
   component and the bot's Web Worker.

   Squares are 0..63, row-major from a8 (0) to h1 (63). Pieces use FEN letters:
   uppercase = white, lowercase = black, null = empty.
   ========================================================================== */

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const FILES = 'abcdefgh';
export const sqName = (s) => `${FILES[s & 7]}${8 - (s >> 3)}`;
export const colorOf = (p) => (p ? (p === p.toUpperCase() ? 'w' : 'b') : null);
const typeOf = (p) => p.toLowerCase();
const other = (c) => (c === 'w' ? 'b' : 'w');

/* ------------------------------ lookup tables ------------------------------ */

const onBoard = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
const jumps = (offsets) => Array.from({ length: 64 }, (_, s) => offsets
    .map(([dr, dc]) => [(s >> 3) + dr, (s & 7) + dc])
    .filter(([r, c]) => onBoard(r, c))
    .map(([r, c]) => r * 8 + c));
const rays = (dirs) => Array.from({ length: 64 }, (_, s) => dirs.map(([dr, dc]) => {
    const out = [];
    let r = (s >> 3) + dr;
    let c = (s & 7) + dc;
    while (onBoard(r, c)) {
        out.push(r * 8 + c);
        r += dr;
        c += dc;
    }
    return out;
}));

const KNIGHT = jumps([[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]);
const KING = jumps([[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]]);
const DIAG = rays([[-1, -1], [-1, 1], [1, -1], [1, 1]]);
const ORTHO = rays([[-1, 0], [1, 0], [0, -1], [0, 1]]);

/* ------------------------------ FEN ------------------------------ */

export const parseFen = (fen) => {
    const [placement, turn = 'w', castle = '-', ep = '-', half = '0', full = '1'] = fen.trim().split(/\s+/);
    const b = [];
    placement.split('/').forEach((row) => {
        [...row].forEach((ch) => {
            if (/\d/.test(ch)) for (let i = 0; i < Number(ch); i += 1) b.push(null);
            else b.push(ch);
        });
    });
    return {
        b,
        turn,
        castle: castle === '-' ? '' : castle,
        ep: ep === '-' ? -1 : (8 - Number(ep[1])) * 8 + FILES.indexOf(ep[0]),
        half: Number(half) || 0,
        full: Number(full) || 1,
    };
};

export const toFen = (pos) => {
    const rows = [];
    for (let r = 0; r < 8; r += 1) {
        let row = '';
        let empty = 0;
        for (let c = 0; c < 8; c += 1) {
            const p = pos.b[r * 8 + c];
            if (p) {
                if (empty) row += empty;
                empty = 0;
                row += p;
            } else empty += 1;
        }
        rows.push(row + (empty || ''));
    }
    return `${rows.join('/')} ${pos.turn} ${pos.castle || '-'} ${pos.ep >= 0 ? sqName(pos.ep) : '-'} ${pos.half} ${pos.full}`;
};

/** The part of a FEN that decides threefold repetition (no move counters). */
export const positionKey = (fen) => fen.split(' ').slice(0, 4).join(' ');

/* ------------------------------ attacks ------------------------------ */

export const isAttacked = (b, sq, by) => {
    const r = sq >> 3;
    const c = sq & 7;
    // pawns: a white pawn attacks upwards, so it sits one row below the target
    const pr = by === 'w' ? r + 1 : r - 1;
    const pawn = by === 'w' ? 'P' : 'p';
    if (pr >= 0 && pr < 8) {
        if (c > 0 && b[pr * 8 + c - 1] === pawn) return true;
        if (c < 7 && b[pr * 8 + c + 1] === pawn) return true;
    }
    const n = by === 'w' ? 'N' : 'n';
    const k = by === 'w' ? 'K' : 'k';
    if (KNIGHT[sq].some((t) => b[t] === n)) return true;
    if (KING[sq].some((t) => b[t] === k)) return true;
    const bishop = by === 'w' ? 'B' : 'b';
    const rook = by === 'w' ? 'R' : 'r';
    const queen = by === 'w' ? 'Q' : 'q';
    for (const ray of DIAG[sq]) {
        for (const t of ray) {
            const p = b[t];
            if (p) {
                if (p === bishop || p === queen) return true;
                break;
            }
        }
    }
    for (const ray of ORTHO[sq]) {
        for (const t of ray) {
            const p = b[t];
            if (p) {
                if (p === rook || p === queen) return true;
                break;
            }
        }
    }
    return false;
};

const kingSquare = (b, color) => b.indexOf(color === 'w' ? 'K' : 'k');
export const inCheck = (pos, color = pos.turn) => {
    const k = kingSquare(pos.b, color);
    return k >= 0 && isAttacked(pos.b, k, other(color));
};

/* ------------------------------ move generation ------------------------------ */

const PROMOS = ['q', 'r', 'b', 'n'];

/** Pseudo-legal moves (may leave the king in check). Castling is fully checked here. */
const genMoves = (pos, capturesOnly = false) => {
    const { b, turn } = pos;
    const moves = [];
    const add = (from, to, extra) => moves.push({ from, to, p: b[from], cap: b[to], ...extra });

    for (let s = 0; s < 64; s += 1) {
        const p = b[s];
        if (!p || colorOf(p) !== turn) continue;
        const t = typeOf(p);
        if (t === 'p') {
            const dir = turn === 'w' ? -8 : 8;
            const startRow = turn === 'w' ? 6 : 1;
            const lastRow = turn === 'w' ? 0 : 7;
            const c = s & 7;
            const pushPawn = (to, extra) => {
                if (to >> 3 === lastRow) PROMOS.forEach((promo) => add(s, to, { ...extra, promo }));
                else add(s, to, extra);
            };
            const one = s + dir;
            if (!capturesOnly && !b[one]) {
                pushPawn(one);
                const two = s + dir * 2;
                if (s >> 3 === startRow && !b[two]) add(s, two, { flag: 'double' });
            } else if (capturesOnly && !b[one] && one >> 3 === lastRow) {
                pushPawn(one); // promotions count as "noisy" moves for quiescence
            }
            [-1, 1].forEach((dc) => {
                if (c + dc < 0 || c + dc > 7) return;
                const to = one + dc;
                if (b[to] && colorOf(b[to]) !== turn) pushPawn(to);
                else if (to === pos.ep) add(s, to, { flag: 'ep', cap: turn === 'w' ? 'p' : 'P' });
            });
        } else if (t === 'n' || t === 'k') {
            (t === 'n' ? KNIGHT : KING)[s].forEach((to) => {
                const q = b[to];
                if (q ? colorOf(q) !== turn : !capturesOnly) add(s, to);
            });
        } else {
            const dirs = t === 'b' ? DIAG[s] : t === 'r' ? ORTHO[s] : [...DIAG[s], ...ORTHO[s]];
            dirs.forEach((ray) => {
                for (const to of ray) {
                    const q = b[to];
                    if (q) {
                        if (colorOf(q) !== turn) add(s, to);
                        break;
                    }
                    if (!capturesOnly) add(s, to);
                }
            });
        }
    }

    if (!capturesOnly) {
        const them = other(turn);
        const rights = pos.castle;
        const castle = (king, rook, rightChar, empty, safe, rookCh) => {
            if (!rights.includes(rightChar) || b[king] !== (turn === 'w' ? 'K' : 'k') || b[rook] !== rookCh) return;
            if (empty.some((x) => b[x])) return;
            if (safe.some((x) => isAttacked(b, x, them))) return;
            add(king, safe[2], { flag: rook > king ? 'castleK' : 'castleQ' });
        };
        if (turn === 'w') {
            castle(60, 63, 'K', [61, 62], [60, 61, 62], 'R');
            castle(60, 56, 'Q', [59, 58, 57], [60, 59, 58], 'R');
        } else {
            castle(4, 7, 'k', [5, 6], [4, 5, 6], 'r');
            castle(4, 0, 'q', [3, 2, 1], [4, 3, 2], 'r');
        }
    }
    return moves;
};

const CORNER_RIGHT = { 63: 'K', 56: 'Q', 7: 'k', 0: 'q' };

export const makeMove = (pos, m) => {
    const b = pos.b.slice();
    const { turn } = pos;
    const piece = b[m.from];
    b[m.from] = null;
    b[m.to] = m.promo ? (turn === 'w' ? m.promo.toUpperCase() : m.promo) : piece;
    if (m.flag === 'ep') b[m.to + (turn === 'w' ? 8 : -8)] = null;
    if (m.flag === 'castleK') {
        b[m.to - 1] = b[m.to + 1];
        b[m.to + 1] = null;
    } else if (m.flag === 'castleQ') {
        b[m.to + 1] = b[m.to - 2];
        b[m.to - 2] = null;
    }

    let { castle } = pos;
    if (castle) {
        if (piece === 'K') castle = castle.replace(/[KQ]/g, '');
        if (piece === 'k') castle = castle.replace(/[kq]/g, '');
        [m.from, m.to].forEach((s) => {
            if (CORNER_RIGHT[s]) castle = castle.replace(CORNER_RIGHT[s], '');
        });
    }

    // only record an en passant square when a pawn can actually take there,
    // so repetition detection isn't fooled by an unusable one
    let ep = -1;
    if (m.flag === 'double') {
        const target = (m.from + m.to) / 2;
        const enemyPawn = turn === 'w' ? 'p' : 'P';
        const c = m.to & 7;
        if ((c > 0 && b[m.to - 1] === enemyPawn) || (c < 7 && b[m.to + 1] === enemyPawn)) ep = target;
    }

    return {
        b,
        turn: other(turn),
        castle,
        ep,
        half: typeOf(piece) === 'p' || m.cap ? 0 : pos.half + 1,
        full: turn === 'b' ? pos.full + 1 : pos.full,
    };
};

export const legalMoves = (pos) => genMoves(pos).filter((m) => !inCheck(makeMove(pos, m), pos.turn));

/* ------------------------------ notation ------------------------------ */

export const toSan = (pos, m, legal = legalMoves(pos)) => {
    let san;
    if (m.flag === 'castleK') san = 'O-O';
    else if (m.flag === 'castleQ') san = 'O-O-O';
    else {
        const t = typeOf(m.p);
        const capture = Boolean(m.cap);
        if (t === 'p') {
            san = `${capture ? `${FILES[m.from & 7]}x` : ''}${sqName(m.to)}${m.promo ? `=${m.promo.toUpperCase()}` : ''}`;
        } else {
            const rivals = legal.filter((o) => o.to === m.to && o.from !== m.from && o.p === m.p);
            let dis = '';
            if (rivals.length) {
                const sameFile = rivals.some((o) => (o.from & 7) === (m.from & 7));
                const sameRank = rivals.some((o) => o.from >> 3 === m.from >> 3);
                if (!sameFile) dis = FILES[m.from & 7];
                else if (!sameRank) dis = String(8 - (m.from >> 3));
                else dis = sqName(m.from);
            }
            san = `${t.toUpperCase()}${dis}${capture ? 'x' : ''}${sqName(m.to)}`;
        }
    }
    const next = makeMove(pos, m);
    if (inCheck(next)) san += legalMoves(next).length ? '+' : '#';
    return san;
};

/* ------------------------------ game status ------------------------------ */

const insufficientMaterial = (b) => {
    const minors = [];
    for (let s = 0; s < 64; s += 1) {
        const p = b[s];
        if (!p || typeOf(p) === 'k') continue;
        const t = typeOf(p);
        if (t === 'p' || t === 'r' || t === 'q') return false;
        minors.push({ t, light: ((s >> 3) + (s & 7)) % 2 === 0 });
    }
    if (minors.length <= 1) return true;
    // only bishops, all on the same colour of square
    return minors.every((m) => m.t === 'b') && minors.every((m) => m.light === minors[0].light);
};

/** Can `color` still possibly deliver mate? Used to turn a flag-fall into a draw. */
export const canMate = (pos, color) => {
    const pieces = pos.b.filter((p) => p && colorOf(p) === color && typeOf(p) !== 'k');
    if (!pieces.length) return false;
    if (pieces.length === 1 && 'nb'.includes(typeOf(pieces[0]))) return false;
    return true;
};

/** null while the game goes on, otherwise { winner: 'w' | 'b' | null, reason }. */
export const gameStatus = (pos, keys = []) => {
    const moves = legalMoves(pos);
    if (!moves.length) {
        return inCheck(pos) ? { winner: other(pos.turn), reason: 'checkmate' } : { winner: null, reason: 'stalemate' };
    }
    if (insufficientMaterial(pos.b)) return { winner: null, reason: 'material' };
    if (pos.half >= 100) return { winner: null, reason: 'fifty' };
    const last = keys[keys.length - 1];
    if (last && keys.filter((k) => k === last).length >= 3) return { winner: null, reason: 'repetition' };
    return null;
};

/* ------------------------------ evaluation ------------------------------ */

const VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

// Piece-square tables from white's side, a8 first (Tomasz Michniewski's simplified evaluation).
const PST = {
    p: [
        0, 0, 0, 0, 0, 0, 0, 0,
        50, 50, 50, 50, 50, 50, 50, 50,
        10, 10, 20, 30, 30, 20, 10, 10,
        5, 5, 10, 25, 25, 10, 5, 5,
        0, 0, 0, 20, 20, 0, 0, 0,
        5, -5, -10, 0, 0, -10, -5, 5,
        5, 10, 10, -20, -20, 10, 10, 5,
        0, 0, 0, 0, 0, 0, 0, 0,
    ],
    n: [
        -50, -40, -30, -30, -30, -30, -40, -50,
        -40, -20, 0, 0, 0, 0, -20, -40,
        -30, 0, 10, 15, 15, 10, 0, -30,
        -30, 5, 15, 20, 20, 15, 5, -30,
        -30, 0, 15, 20, 20, 15, 0, -30,
        -30, 5, 10, 15, 15, 10, 5, -30,
        -40, -20, 0, 5, 5, 0, -20, -40,
        -50, -40, -30, -30, -30, -30, -40, -50,
    ],
    b: [
        -20, -10, -10, -10, -10, -10, -10, -20,
        -10, 0, 0, 0, 0, 0, 0, -10,
        -10, 0, 5, 10, 10, 5, 0, -10,
        -10, 5, 5, 10, 10, 5, 5, -10,
        -10, 0, 10, 10, 10, 10, 0, -10,
        -10, 10, 10, 10, 10, 10, 10, -10,
        -10, 5, 0, 0, 0, 0, 5, -10,
        -20, -10, -10, -10, -10, -10, -10, -20,
    ],
    r: [
        0, 0, 0, 0, 0, 0, 0, 0,
        5, 10, 10, 10, 10, 10, 10, 5,
        -5, 0, 0, 0, 0, 0, 0, -5,
        -5, 0, 0, 0, 0, 0, 0, -5,
        -5, 0, 0, 0, 0, 0, 0, -5,
        -5, 0, 0, 0, 0, 0, 0, -5,
        -5, 0, 0, 0, 0, 0, 0, -5,
        0, 0, 0, 5, 5, 0, 0, 0,
    ],
    q: [
        -20, -10, -10, -5, -5, -10, -10, -20,
        -10, 0, 0, 0, 0, 0, 0, -10,
        -10, 0, 5, 5, 5, 5, 0, -10,
        -5, 0, 5, 5, 5, 5, 0, -5,
        0, 0, 5, 5, 5, 5, 0, -5,
        -10, 5, 5, 5, 5, 5, 0, -10,
        -10, 0, 5, 0, 0, 0, 0, -10,
        -20, -10, -10, -5, -5, -10, -10, -20,
    ],
    k: [
        -30, -40, -40, -50, -50, -40, -40, -30,
        -30, -40, -40, -50, -50, -40, -40, -30,
        -30, -40, -40, -50, -50, -40, -40, -30,
        -30, -40, -40, -50, -50, -40, -40, -30,
        -20, -30, -30, -40, -40, -30, -30, -20,
        -10, -20, -20, -20, -20, -20, -20, -10,
        20, 20, 0, 0, 0, 0, 20, 20,
        20, 30, 10, 0, 0, 10, 30, 20,
    ],
    kEnd: [
        -50, -40, -30, -20, -20, -30, -40, -50,
        -30, -20, -10, 0, 0, -10, -20, -30,
        -30, -10, 20, 30, 30, 20, -10, -30,
        -30, -10, 30, 40, 40, 30, -10, -30,
        -30, -10, 30, 40, 40, 30, -10, -30,
        -30, -10, 20, 30, 30, 20, -10, -30,
        -30, -30, 0, 0, 0, 0, -30, -30,
        -50, -30, -30, -30, -30, -30, -30, -50,
    ],
};

/** Score in centipawns from the side to move's point of view. */
const evaluate = (pos) => {
    const { b } = pos;
    let heavy = 0;
    for (let s = 0; s < 64; s += 1) {
        const p = b[s];
        if (p && 'qrbnQRBN'.includes(p)) heavy += VALUE[typeOf(p)];
    }
    const endgame = heavy <= 2600;
    let score = 0;
    for (let s = 0; s < 64; s += 1) {
        const p = b[s];
        if (!p) continue;
        const t = typeOf(p);
        const white = p !== t;
        const idx = white ? s : (7 - (s >> 3)) * 8 + (s & 7);
        const table = t === 'k' && endgame ? PST.kEnd : PST[t];
        const v = VALUE[t] + table[idx];
        score += white ? v : -v;
    }
    return pos.turn === 'w' ? score : -score;
};

/* ------------------------------ search ------------------------------ */

const MATE = 100000;

const orderScore = (m) => {
    let s = 0;
    if (m.cap) s += 10 * VALUE[typeOf(m.cap)] - VALUE[typeOf(m.p)] + 1000;
    if (m.promo) s += VALUE[m.promo] + 900;
    return s;
};
const ordered = (moves) => moves.sort((a, b) => orderScore(b) - orderScore(a));

class Timeout extends Error {}

const makeSearcher = (deadline) => {
    let nodes = 0;
    const tick = () => {
        nodes += 1;
        if ((nodes & 1023) === 0 && Date.now() > deadline) throw new Timeout();
    };

    const quiesce = (pos, alpha, beta, depth) => {
        tick();
        const stand = evaluate(pos);
        if (stand >= beta) return beta;
        if (alpha < stand) alpha = stand;
        if (depth >= 6) return alpha;
        for (const m of ordered(genMoves(pos, true))) {
            const next = makeMove(pos, m);
            if (inCheck(next, pos.turn)) continue;
            const score = -quiesce(next, -beta, -alpha, depth + 1);
            if (score >= beta) return beta;
            if (score > alpha) alpha = score;
        }
        return alpha;
    };

    const search = (pos, depth, alpha, beta, ply) => {
        tick();
        const checked = inCheck(pos);
        // never stand pat while in check: keep searching so simple mates are seen
        if (depth <= 0 && !checked) return quiesce(pos, alpha, beta, 0);
        let legal = 0;
        for (const m of ordered(genMoves(pos))) {
            const next = makeMove(pos, m);
            if (inCheck(next, pos.turn)) continue;
            legal += 1;
            const score = -search(next, depth - 1, -beta, -alpha, ply + 1);
            if (score >= beta) return beta;
            if (score > alpha) alpha = score;
        }
        if (!legal) return checked ? -MATE + ply : 0;
        if (pos.half >= 100) return 0;
        return alpha;
    };

    return { search, quiesce };
};

// With noise we need true scores for every root move, not just "worse than the best".
const noiseFree = (cfg) => !cfg.noise;

const LEVELS = {
    easy: { maxDepth: 1, ms: 300, noise: 180, blunder: 0.18 },
    medium: { maxDepth: 2, ms: 700, noise: 35, blunder: 0 },
    hard: { maxDepth: 6, ms: 1400, noise: 0, blunder: 0 },
};

/**
 * Pick a move for the side to move. `seenKeys` are the position keys so far,
 * so the bot avoids drifting into a repetition draw when it's ahead.
 * Returns { from, to, promo } or null when there's nothing to play.
 */
export const pickBotMove = (fen, level = 'medium', seenKeys = []) => {
    const pos = parseFen(fen);
    const cfg = LEVELS[level] || LEVELS.medium;
    const moves = legalMoves(pos);
    if (!moves.length) return null;
    const pick = (m) => ({ from: m.from, to: m.to, promo: m.promo || null });
    if (moves.length === 1) return pick(moves[0]);
    if (cfg.blunder && Math.random() < cfg.blunder) return pick(moves[Math.floor(Math.random() * moves.length)]);

    const deadline = Date.now() + cfg.ms;
    const { search } = makeSearcher(deadline);
    const seen = new Map();
    seenKeys.forEach((k) => seen.set(k, (seen.get(k) || 0) + 1));

    // shuffle first so equal moves don't always resolve the same way, then order
    let rootMoves = moves.map((m) => ({ m, next: makeMove(pos, m), score: 0 }));
    for (let i = rootMoves.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [rootMoves[i], rootMoves[j]] = [rootMoves[j], rootMoves[i]];
    }
    rootMoves.sort((a, b) => orderScore(b.m) - orderScore(a.m));

    let best = rootMoves;
    for (let depth = 1; depth <= cfg.maxDepth; depth += 1) {
        try {
            let alpha = -Infinity;
            const scored = [];
            for (const rm of rootMoves) {
                const repeats = seen.get(positionKey(toFen(rm.next))) || 0;
                let score;
                if (repeats >= 2) score = 0;
                else {
                    // without noise only the best move matters, so worse moves may stop early at alpha
                    score = -search(rm.next, depth - 1, -MATE - 1, noiseFree(cfg) ? -alpha : MATE + 1, 1);
                }
                scored.push({ ...rm, score });
                if (score > alpha) alpha = score;
            }
            scored.sort((a, b) => b.score - a.score);
            best = scored;
            rootMoves = scored; // best-first ordering for the next iteration
            if (best[0].score >= MATE - 100) break; // found a forced mate
        } catch (e) {
            if (!(e instanceof Timeout)) throw e;
            break; // keep the last fully searched depth
        }
        if (Date.now() > deadline) break;
    }

    if (cfg.noise) {
        const noisy = best.map((rm) => ({ ...rm, score: rm.score + (Math.random() * 2 - 1) * cfg.noise }));
        noisy.sort((a, b) => b.score - a.score);
        return pick(noisy[0].m);
    }
    return pick(best[0].m);
};

/**
 * A quick look at who's better, for the evaluation bar. Returns
 * { cp } in centipawns from White's side, or { mate } in moves (negative = Black mates).
 */
export const analyse = (fen, ms = 250) => {
    const pos = parseFen(fen);
    if (!legalMoves(pos).length) {
        if (!inCheck(pos)) return { cp: 0 };
        return { mate: 0, winner: other(pos.turn) };
    }
    const { search } = makeSearcher(Date.now() + ms);
    let score = evaluate(pos);
    for (let depth = 1; depth <= 4; depth += 1) {
        try {
            score = search(pos, depth, -MATE - 1, MATE + 1, 0);
        } catch (e) {
            if (!(e instanceof Timeout)) throw e;
            break;
        }
    }
    const white = pos.turn === 'w' ? score : -score;
    if (Math.abs(score) > MATE - 200) {
        const moves = Math.ceil((MATE - Math.abs(score)) / 2);
        return { mate: white > 0 ? moves : -moves };
    }
    return { cp: white };
};
