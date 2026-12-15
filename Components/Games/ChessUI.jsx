import React, { useMemo } from 'react';
import {
    Bot, Flame, Globe, Infinity as InfinityIcon, Shuffle, Star, Timer, Wifi, Zap,
} from 'lucide-react';
import ChessPiece from '@/Components/Games/ChessPieces';
import { colorOf, parseFen, sqName } from '@/utils/chess';

/* Presentational pieces of the chess game: no game logic lives here. */

export const BOTS = {
    easy: { name: 'Pawnstar', rating: 600, piece: 'p', tag: 'Rookie', stars: 1, blurb: 'Plays fast and loose. Perfect for warming up.' },
    medium: { name: 'Knightshade', rating: 1200, piece: 'n', tag: 'Tactician', stars: 2, blurb: 'Pounces on loose pieces. Think before you move.' },
    hard: { name: 'Deep Queen', rating: 1800, piece: 'q', tag: 'Grandmaster', stars: 3, blurb: 'Calculates deep and punishes every slip.' },
};

export const TIME_OPTIONS = [
    { key: 'none', main: '∞', cat: 'Casual', Icon: InfinityIcon },
    { key: '1+0', main: '1 min', cat: 'Bullet', Icon: Zap },
    { key: '3+2', main: '3 | 2', cat: 'Blitz', Icon: Flame },
    { key: '5+0', main: '5 min', cat: 'Blitz', Icon: Flame },
    { key: '10+0', main: '10 min', cat: 'Rapid', Icon: Timer },
    { key: '15+10', main: '15 | 10', cat: 'Rapid', Icon: Timer },
];
export const timeLabel = (key) => {
    const t = TIME_OPTIONS.find((o) => o.key === key);
    return t ? (t.key === 'none' ? 'No clock' : `${t.cat} ${t.main}`) : 'No clock';
};

export const THEMES = [
    { key: 'emerald', name: 'Emerald' },
    { key: 'midnight', name: 'Midnight' },
    { key: 'walnut', name: 'Walnut' },
    { key: 'neon', name: 'Neon' },
];

const PIECE_NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const hueOf = (name) => [...String(name || '?')].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7);

/* ------------------------------ small bits ------------------------------ */

export const Avatar = ({ name, side, kind, piece, size = '' }) => (
    <span className={`chAvatar ${size} ${side ? `side-${side}` : ''}`} style={{ '--hue': hueOf(name) }}>
        {piece ? <ChessPiece piece={side === 'b' ? piece : piece.toUpperCase()} /> : <b>{(String(name || '?').trim()[0] || '?').toUpperCase()}</b>}
        {kind === 'cpu' && <i className="badge" title="Bot"><Bot aria-hidden="true" /></i>}
        {kind === 'remote' && <i className="badge" title="Online"><Globe aria-hidden="true" /></i>}
    </span>
);

export const ModeCard = ({ active, onClick, title, sub, art }) => (
    <button type="button" className={`chMode ${active ? 'active' : ''}`} onClick={onClick} aria-pressed={active}>
        <span className="art" aria-hidden="true">{art}</span>
        <span className="title">{title}</span>
        <span className="sub">{sub}</span>
    </button>
);

export const MODE_ART = {
    bot: (
        <>
            <ChessPiece piece="n" className="a1" />
            <span className="eye" />
            <i className="chip"><Bot /></i>
        </>
    ),
    local: (
        <>
            <ChessPiece piece="K" className="a1" />
            <ChessPiece piece="k" className="a2" />
        </>
    ),
    online: (
        <>
            <ChessPiece piece="Q" className="a1" />
            <span className="waves"><i /><i /><i /></span>
            <i className="chip"><Wifi /></i>
        </>
    ),
};

export const OpponentCard = ({ level, active, onClick }) => {
    const b = BOTS[level];
    return (
        <button type="button" className={`chOpp lvl-${level} ${active ? 'active' : ''}`} onClick={onClick} aria-pressed={active}>
            <span className="portrait"><ChessPiece piece={b.piece} /></span>
            <span className="info">
                <span className="tag">{b.tag}</span>
                <span className="nm">{b.name}</span>
                <span className="stars" aria-label={`${b.stars} of 3 stars`}>
                    {[1, 2, 3].map((n) => <Star key={n} className={n <= b.stars ? 'on' : ''} aria-hidden="true" />)}
                    <em>~{b.rating}</em>
                </span>
                <span className="blurb">{b.blurb}</span>
            </span>
        </button>
    );
};

export const SidePicker = ({ value, onChange, disabled }) => (
    <div className="chSides" role="radiogroup" aria-label="Side">
        {[['w', 'White', <ChessPiece key="w" piece="K" />], ['random', 'Random', (
            <span key="r" className="duo"><ChessPiece piece="K" /><ChessPiece piece="k" /><Shuffle className="shuffle" aria-hidden="true" /></span>
        )], ['b', 'Black', <ChessPiece key="b" piece="k" />]].map(([k, label, art]) => (
            <button
                key={k}
                type="button"
                role="radio"
                aria-checked={value === k}
                disabled={disabled}
                className={`chSide side-${k} ${value === k ? 'active' : ''}`}
                onClick={() => onChange(k)}
            >
                <span className="token">{art}</span>
                <span className="lbl">{label}</span>
            </button>
        ))}
    </div>
);

export const TimePicker = ({ value, onChange, disabled }) => (
    <div className="chTimes" role="radiogroup" aria-label="Time control">
        {TIME_OPTIONS.map(({ key, main, cat, Icon }) => (
            <button
                key={key}
                type="button"
                role="radio"
                aria-checked={value === key}
                disabled={disabled}
                className={`chTime cat-${cat.toLowerCase()} ${value === key ? 'active' : ''}`}
                onClick={() => onChange(key)}
            >
                <span className="cat"><Icon aria-hidden="true" /> {cat}</span>
                <span className="main">{main}</span>
            </button>
        ))}
    </div>
);

export const ThemePicker = ({ value, onChange }) => (
    <div className="chThemes" role="radiogroup" aria-label="Board style">
        {THEMES.map(({ key, name }) => (
            <button key={key} type="button" role="radio" aria-checked={value === key} className={`chThemeOpt chTheme-${key} ${value === key ? 'active' : ''}`} onClick={() => onChange(key)}>
                <span className="mini" aria-hidden="true"><i /><i /><i /><i /></span>
                <span className="lbl">{name}</span>
            </button>
        ))}
    </div>
);

export const Toggle = ({ checked, onChange, label, Icon }) => (
    <button type="button" role="switch" aria-checked={checked} className={`chToggle ${checked ? 'on' : ''}`} onClick={() => onChange(!checked)}>
        {Icon && <Icon aria-hidden="true" />}
        <span>{label}</span>
        <i className="track"><i className="knob" /></i>
    </button>
);

export const CodeTiles = ({ code }) => (
    <div className="chCodeTiles" aria-label={`Room code ${code}`}>
        {[...code].map((ch, i) => (
            // eslint-disable-next-line react/no-array-index-key
            <span key={`${ch}${i}`} style={{ '--i': i }}>{ch}</span>
        ))}
    </div>
);

export const CodeInput = ({ value, onChange, onEnter }) => (
    <label className="chCodeInput">
        <input
            value={value}
            maxLength={5}
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => onChange(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5))}
            onKeyDown={(e) => { if (e.key === 'Enter') onEnter(); }}
            aria-label="Room code"
        />
        {Array.from({ length: 5 }, (_, i) => (
            // eslint-disable-next-line react/no-array-index-key
            <span key={i} className={`cell ${value[i] ? 'filled' : ''} ${i === Math.min(value.length, 4) ? 'cur' : ''}`}>{value[i] || ''}</span>
        ))}
    </label>
);

/** SAN with piece letters swapped for little piece drawings. */
export const Figurine = ({ san, side }) => {
    const pc = (l) => (side === 'w' ? l : l.toLowerCase());
    const m = /^([KQRBN])(.*)$/.exec(san);
    const head = m ? <ChessPiece piece={pc(m[1])} className="fig" /> : null;
    const body = m ? m[2] : san;
    const promo = /=([QRBN])/.exec(body);
    if (promo) {
        const [before, after] = body.split(promo[0]);
        return <>{head}{before}<ChessPiece piece={pc(promo[1])} className="fig" />{after}</>;
    }
    return <>{head}{body}</>;
};

/* ------------------------------ player card ------------------------------ */

export const PlayerCard = ({
    player, side, you, taken, balance, clockText, clockPct, active, low, thinking,
}) => (
    <div className={`chPlayer ${active ? 'active' : ''} ${low ? 'low' : ''}`}>
        <Avatar name={player.name} side={side} kind={player.kind} piece={player.avatar} />
        <div className="chWho">
            <span className="nm">
                <span className="txt">{player.name}</span>
                {player.rating && <span className="chChip">{player.rating}</span>}
                {you && <span className="chChip you">YOU</span>}
                {thinking && <span className="chThinking" aria-label="Thinking"><i /><i /><i /></span>}
            </span>
            <span className="chTaken">
                {taken.map((p, i) => (
                    // eslint-disable-next-line react/no-array-index-key
                    <ChessPiece key={i} piece={p} />
                ))}
                {balance > 0 && <b>+{balance}</b>}
            </span>
        </div>
        {clockText !== '' && (
            <div className={`chClock ${active ? 'running' : ''} ${low ? 'low' : ''}`}>
                <span>{clockText}</span>
                <i style={{ transform: `scaleX(${Math.max(0, Math.min(1, clockPct))})` }} />
            </div>
        )}
        {active && <span className="chTurnGlow" aria-hidden="true" />}
    </div>
);

/* ------------------------------ evaluation bar ------------------------------ */

export const EvalBar = ({ evaluation, bottom }) => {
    let pct = 50;
    let label = '0.0';
    if (evaluation) {
        if (evaluation.mate !== undefined) {
            const whiteWins = evaluation.mate > 0 || evaluation.winner === 'w';
            pct = whiteWins ? 100 : 0;
            label = evaluation.mate === 0 ? (whiteWins ? '1-0' : '0-1') : `M${Math.abs(evaluation.mate)}`;
        } else {
            const { cp } = evaluation;
            pct = Math.max(4, Math.min(96, 50 + 50 * (2 / (1 + Math.exp(-cp / 350)) - 1)));
            label = `${cp > 0 ? '+' : ''}${(cp / 100).toFixed(1)}`;
        }
    }
    const whiteAhead = pct >= 50;
    return (
        <div className={`chEval ${bottom === 'b' ? 'flip' : ''}`} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label={`Evaluation ${label}`}>
            <div className="fill" style={{ height: `${pct}%` }} />
            <span className={`lbl ${whiteAhead ? 'w' : 'b'}`}>{label}</span>
        </div>
    );
};

/* ------------------------------ confetti ------------------------------ */

const CONFETTI_COLORS = ['#3ef0b9', '#29a587', '#38bdf8', '#f5c451', '#ff6b8b', '#ffffff', '#a78bfa'];

export const Confetti = () => {
    const bits = useMemo(() => Array.from({ length: 80 }, (_, i) => ({
        left: Math.random() * 100,
        delay: Math.random() * 0.9,
        dur: 2.4 + Math.random() * 2,
        rot: Math.random() * 720 - 360,
        drift: (Math.random() - 0.5) * 160,
        w: 6 + Math.random() * 7,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        round: Math.random() < 0.3,
    })), []);
    return (
        <div className="chConfetti" aria-hidden="true">
            {bits.map((b, i) => (
                <i
                    // eslint-disable-next-line react/no-array-index-key
                    key={i}
                    style={{
                        left: `${b.left}%`,
                        width: b.w,
                        height: b.round ? b.w : b.w * 0.45,
                        borderRadius: b.round ? '50%' : 2,
                        background: b.color,
                        '--d': `${b.delay}s`,
                        '--t': `${b.dur}s`,
                        '--r': `${b.rot}deg`,
                        '--x': `${b.drift}px`,
                    }}
                />
            ))}
        </div>
    );
};

/* ------------------------------ board ------------------------------ */

export const Board = ({
    fen, bottom, lastMove, animate, interactive, selected, targets, checkSq, onPointerDown, onPointerMove,
    onPointerUp, onKeyTap, drag, boardRef, promo, onPromo, onCancelPromo, overlay, theme, gameKey, mated,
}) => {
    const pos = useMemo(() => parseFen(fen), [fen]);
    const order = useMemo(() => Array.from({ length: 64 }, (_, i) => (bottom === 'w' ? i : 63 - i)), [bottom]);
    const display = (sq) => (bottom === 'w' ? sq : 63 - sq);

    let arrive = null;
    if (lastMove && animate) {
        const from = display(lastMove.from);
        const to = display(lastMove.to);
        arrive = { sq: lastMove.to, dx: (from & 7) - (to & 7), dy: (from >> 3) - (to >> 3) };
    }
    const burst = lastMove && animate && lastMove.san.includes('x') ? lastMove.to : -1;

    return (
        <div className={`chBoardWrap chTheme-${theme} ${mated ? 'mated' : ''}`}>
            <div className="chFrame">
                <div
                    key={gameKey}
                    ref={boardRef}
                    className={`chBoard ${interactive ? 'live' : ''} ${drag?.moved ? 'dragging' : ''}`}
                    onPointerDown={onPointerDown}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerUp}
                    onPointerCancel={onPointerUp}
                    role="group"
                    aria-label="Chess board"
                >
                    {order.map((sq, i) => {
                        const r = i >> 3;
                        const c = i & 7;
                        const piece = pos.b[sq];
                        const light = ((sq >> 3) + (sq & 7)) % 2 === 0;
                        const target = targets.get(sq);
                        const classes = [
                            'chSq',
                            light ? 'light' : 'dark',
                            lastMove && (lastMove.from === sq || lastMove.to === sq) ? 'last' : '',
                            selected === sq ? 'selected' : '',
                            checkSq === sq ? 'check' : '',
                            target ? (piece || target.flag === 'ep' ? 'capture' : 'move') : '',
                        ].join(' ');
                        const dragged = drag?.moved && drag.from === sq;
                        const arriving = arrive && arrive.sq === sq;
                        return (
                            <button
                                key={sq}
                                type="button"
                                className={classes}
                                data-sq={sq}
                                style={{ '--i': r + c }}
                                tabIndex={interactive ? 0 : -1}
                                // pointer input is handled on the board; this only catches keyboard "clicks"
                                onClick={(e) => { if (e.detail === 0) onKeyTap(sq); }}
                                aria-label={`${sqName(sq)}${piece ? `, ${colorOf(piece) === 'w' ? 'White' : 'Black'} ${PIECE_NAME[piece.toLowerCase()]}` : ''}`}
                            >
                                {c === 0 && <span className="coord rank">{8 - (sq >> 3)}</span>}
                                {r === 7 && <span className="coord file">{'abcdefgh'[sq & 7]}</span>}
                                {checkSq === sq && <span className="chCheckGlow" aria-hidden="true" />}
                                {piece && (
                                    <ChessPiece
                                        key={arriving ? `a${fen}` : 'p'}
                                        piece={piece}
                                        className={`${arriving ? 'arrive' : ''} ${dragged ? 'ghosted' : ''}`}
                                        style={arriving ? { '--dx': arrive.dx, '--dy': arrive.dy } : undefined}
                                    />
                                )}
                                {burst === sq && (
                                    <span key={`b${fen}`} className="chBurst" aria-hidden="true">
                                        {Array.from({ length: 10 }, (_, k) => <i key={k} style={{ '--a': `${k * 36}deg` }} />)}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                    {drag?.moved && (
                        <div className="chDragPiece" style={{ transform: `translate(${drag.x}px, ${drag.y}px)` }}>
                            <ChessPiece piece={pos.b[drag.from]} />
                        </div>
                    )}
                </div>
            </div>

            {promo && (
                <div className="chPromo" role="dialog" aria-label="Choose a piece to promote to">
                    <div className="chPromoBox">
                        <span>Promote to</span>
                        <div className="chPromoRow">
                            {['q', 'r', 'b', 'n'].map((t) => (
                                <button key={t} type="button" onClick={() => onPromo(t)} aria-label={PIECE_NAME[t]}>
                                    <ChessPiece piece={promo.color === 'w' ? t.toUpperCase() : t} />
                                </button>
                            ))}
                        </div>
                        <button type="button" className="chLinkBtn" onClick={onCancelPromo}>Cancel</button>
                    </div>
                </div>
            )}
            {overlay}
        </div>
    );
};
