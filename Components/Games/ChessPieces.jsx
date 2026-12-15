import React from 'react';

/* Simple, original piece drawings on a 45×45 grid. White pieces are light with a dark
   outline; black pieces are dark with light detail lines so they read on either square. */

const BASE = <path d="M11 36.5h23v3H11z" />;

const SHAPES = {
    p: (
        <>
            <path d="M22.5 9.5a4.5 4.5 0 0 0-3 7.85A6 6 0 0 0 16.5 22.5c0 2 1 3.7 2.5 4.8-3 1.2-6.5 4.7-6.5 9.2h20c0-4.5-3.5-8-6.5-9.2a6 6 0 0 0 2.5-4.8 6 6 0 0 0-2.5-5.15 4.5 4.5 0 0 0-3.5-7.85z" />
            {BASE}
        </>
    ),
    r: (
        <>
            <path d="M12 9h4.5v3.5h3.5V9h5v3.5h3.5V9H33v6l-3 2.5H15L12 15z" />
            <path d="M15 17.5h15l-1 15H16z" />
            <path d="M13.5 32.5h18v4h-18z" />
            {BASE}
            <path className="detail" d="M15 17.5h15M16 32.5h13" fill="none" />
        </>
    ),
    n: (
        <>
            <path d="M14 36.5c0-5 3-8.5 6-11l-6.5 3c-2 1-4.2-1-3.7-3l2.7-5.5c2-5 5.5-9 9-10.5l2-4 2 3.5c4.5 2 7 9 7 17v10.5z" />
            {BASE}
            <circle className="eye" cx="20" cy="15.5" r="1.3" />
            <path className="detail" d="M13.2 25.2l1.6-.8M25 10.5c3 2.5 4.5 7 4.5 13" fill="none" />
        </>
    ),
    b: (
        <>
            <circle cx="22.5" cy="8.5" r="2.6" />
            <path d="M22.5 11c-5 4-7.5 8.5-7.5 12.5 0 3.6 2.6 6 7.5 6s7.5-2.4 7.5-6c0-4-2.5-8.5-7.5-12.5z" />
            <path d="M15 33.5h15l-1.5-4h-12z" />
            {BASE}
            <path className="detail" d="M25.5 16.5l-5 5M17 29.5h11" fill="none" />
        </>
    ),
    q: (
        <>
            <path d="M14 33l-4-19 4.5 11L16 11l3.5 12L22.5 10l3 13L29 11l1.5 14L35 14l-4 19z" />
            <circle cx="10" cy="13.5" r="2.3" />
            <circle cx="16" cy="10.5" r="2.3" />
            <circle cx="22.5" cy="9.5" r="2.3" />
            <circle cx="29" cy="10.5" r="2.3" />
            <circle cx="35" cy="13.5" r="2.3" />
            <path d="M13.5 33h18v3.5h-18z" />
            {BASE}
            <path className="detail" d="M14.5 29.5h16" fill="none" />
        </>
    ),
    k: (
        <>
            <path className="cross" d="M22.5 5.5v9M18.5 9h8" fill="none" />
            <path d="M14 33c-2.5-5.5-3.5-11 0-14 3.5-3 7.5 0 8.5 3 1-3 5-6 8.5-3 3.5 3 2.5 8.5 0 14z" />
            <path d="M22.5 14.5c-1.5 1.5-2 4-2 6h4c0-2-.5-4.5-2-6z" />
            <path d="M13.5 33h18v3.5h-18z" />
            {BASE}
            <path className="detail" d="M14.5 29.5h16" fill="none" />
        </>
    ),
};

const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

/** Shared gradients for every piece on the page. Render once, anywhere. */
export const ChessDefs = () => (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
        <defs>
            <linearGradient id="chGradW" x1="0.2" y1="0" x2="0.8" y2="1">
                <stop offset="0" stopColor="#ffffff" />
                <stop offset="0.55" stopColor="#f1f3f5" />
                <stop offset="1" stopColor="#c5ccd6" />
            </linearGradient>
            <linearGradient id="chGradB" x1="0.2" y1="0" x2="0.8" y2="1">
                <stop offset="0" stopColor="#5d6878" />
                <stop offset="0.45" stopColor="#2a313c" />
                <stop offset="1" stopColor="#0d1015" />
            </linearGradient>
        </defs>
    </svg>
);

/** `piece` is a FEN letter: uppercase white, lowercase black. */
const ChessPiece = ({ piece, className = '', style }) => {
    if (!piece) return null;
    const white = piece === piece.toUpperCase();
    const t = piece.toLowerCase();
    return (
        <svg
            viewBox="0 0 45 45"
            className={`chPiece ${white ? 'white' : 'black'} ${className}`}
            style={style}
            role="img"
            aria-label={`${white ? 'White' : 'Black'} ${NAMES[t]}`}
        >
            {SHAPES[t]}
        </svg>
    );
};

export default ChessPiece;
