import React, { useCallback, useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '@/utils/scrollEffects';

const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ#$%&*?';
const LOWER = 'abcdefghijklmnopqrstuvwxyz<>/{}';
const GLYPH_INTERVAL = 55; // ms between random glyph swaps, so it flickers instead of strobing

const randomGlyph = (ch) => {
    const set = ch === ch.toUpperCase() ? UPPER : LOWER; // same case keeps the width roughly stable
    return set[Math.floor(Math.random() * set.length)];
};

const settled = (text) => [...text].map((ch) => ({ ch, done: true }));

/**
 * Text that decodes itself from random characters, left to right, on mount and again on hover.
 * The real text is server-rendered and exposed via aria-label, so search engines and
 * screen readers never see the scrambled frames.
 */
const ScrambleText = ({ text, as: Tag = 'span', className = '', duration = 1100, delay = 250, ...rest }) => {
    const [chars, setChars] = useState(() => settled(text));
    const frame = useRef(0);
    const running = useRef(false);

    const run = useCallback((startDelay = 0) => {
        if (running.current || prefersReducedMotion()) return;
        running.current = true;

        const letters = [...text];
        // each letter settles at its own time: mostly left to right, with a little randomness
        const settleAt = letters.map((_, i) => startDelay + (i / letters.length) * duration * 0.75 + Math.random() * duration * 0.25);
        const end = Math.max(...settleAt);
        let start = 0;
        let lastSwap = -Infinity;

        const tick = (now) => {
            if (!start) start = now;
            const t = now - start;
            if (t - lastSwap >= GLYPH_INTERVAL || t >= end) {
                lastSwap = t;
                setChars(letters.map((ch, i) => (ch === ' ' || t >= settleAt[i] ? { ch, done: true } : { ch: randomGlyph(ch), done: false })));
            }
            if (t < end) frame.current = requestAnimationFrame(tick);
            else running.current = false;
        };
        frame.current = requestAnimationFrame(tick);
    }, [text, duration]);

    useEffect(() => {
        run(delay);
        return () => {
            cancelAnimationFrame(frame.current);
            running.current = false;
            setChars(settled(text));
        };
    }, [run, delay, text]);

    return (
        <Tag className={`scrambleText ${className}`} aria-label={text} onMouseEnter={() => run()} {...rest}>
            {chars.map(({ ch, done }, i) => (
                // eslint-disable-next-line react/no-array-index-key
                <span key={i} aria-hidden="true" className={done ? undefined : 'scrambling'}>{ch}</span>
            ))}
        </Tag>
    );
};

export default ScrambleText;
