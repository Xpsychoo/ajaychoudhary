import React, { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { CornerDownLeft, Hash, Keyboard, Play, RotateCcw, Timer, Trophy } from 'lucide-react';

const WORD_LENGTH = 5;
const MAX_TRIES = 6;
const BEST_KEY = 'word-guess-best-ms';
const WORDS = [
    'react', 'array', 'class', 'fetch', 'async', 'await', 'query', 'stack', 'queue', 'debug',
    'build', 'merge', 'patch', 'cache', 'proxy', 'token', 'regex', 'shell', 'linux', 'route',
    'state', 'props', 'hooks', 'index', 'value', 'float', 'yield', 'catch', 'throw', 'while',
    'const', 'event', 'input', 'media', 'pixel', 'store', 'model', 'frame', 'table', 'cloud',
    'admin', 'alert', 'bytes', 'parse', 'print', 'scope', 'slice', 'split', 'style', 'super',
    'swift', 'tuple', 'union', 'width', 'mouse', 'logic', 'loops', 'nodes', 'graph', 'fiber',
    'agent', 'micro', 'macro', 'flags', 'stash', 'clone', 'serve', 'agile', 'scrum',
];
const KEY_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const RANK = { absent: 1, present: 2, correct: 3 };

/** Colours each letter of a guess, counting repeated letters only as often as they appear in the answer. */
const scoreGuess = (guess, answer) => {
    const result = Array(WORD_LENGTH).fill('absent');
    const left = {};
    for (let i = 0; i < WORD_LENGTH; i += 1) {
        if (guess[i] === answer[i]) result[i] = 'correct';
        else left[answer[i]] = (left[answer[i]] || 0) + 1;
    }
    for (let i = 0; i < WORD_LENGTH; i += 1) {
        if (result[i] !== 'correct' && left[guess[i]] > 0) {
            result[i] = 'present';
            left[guess[i]] -= 1;
        }
    }
    return result;
};

/** m:ss.t, e.g. 1:07.3 */
const formatTime = (ms) => {
    const tenths = Math.floor(ms / 100);
    const minutes = Math.floor(tenths / 600);
    const seconds = Math.floor((tenths % 600) / 10);
    return `${minutes}:${String(seconds).padStart(2, '0')}.${tenths % 10}`;
};

const pickWord = (prev) => {
    let word;
    do word = WORDS[Math.floor(Math.random() * WORDS.length)]; while (word === prev);
    return word;
};

const readBest = () => {
    try {
        const value = Number(window.localStorage.getItem(BEST_KEY));
        return value > 0 ? value : 0;
    } catch {
        return 0;
    }
};

const WordGuess = () => {
    const [status, setStatus] = useState('idle'); // idle | playing | won | lost
    const [answer, setAnswer] = useState('');
    const [guesses, setGuesses] = useState([]); // [{ word, result }]
    const [input, setInput] = useState('');
    const [startedAt, setStartedAt] = useState(0);
    const [elapsed, setElapsed] = useState(0);
    const [best, setBest] = useState(0);
    const [shake, setShake] = useState(false);
    const [notice, setNotice] = useState('');
    const [typing, setTyping] = useState(false); // the hidden input has focus, so keystrokes land in the grid
    const inputRef = useRef(null);

    useEffect(() => {
        setBest(readBest());
    }, []);

    // No time limit: the clock only counts up, measured from the start so a background tab can't slow it down.
    useEffect(() => {
        if (status !== 'playing') return undefined;
        const timer = setInterval(() => setElapsed(Date.now() - startedAt), 100);
        return () => clearInterval(timer);
    }, [status, startedAt]);

    useEffect(() => {
        if (!shake) return undefined;
        const t = setTimeout(() => setShake(false), 350);
        return () => clearTimeout(t);
    }, [shake]);

    const focusInput = () => inputRef.current?.focus({ preventScroll: true });

    const start = () => {
        setAnswer(pickWord(answer));
        setGuesses([]);
        setInput('');
        setNotice('');
        setElapsed(0);
        setStartedAt(Date.now());
        // Render the input now and focus it inside the tap itself: phones only open their keyboard for a focus made during a tap.
        flushSync(() => setStatus('playing'));
        focusInput();
    };

    const submit = useCallback(() => {
        if (input.length < WORD_LENGTH) {
            setNotice(`Your guess needs ${WORD_LENGTH} letters.`);
            setShake(true);
            return;
        }
        const next = [...guesses, { word: input, result: scoreGuess(input, answer) }];
        setGuesses(next);
        setInput('');
        setNotice('');

        if (input === answer) {
            const time = Date.now() - startedAt;
            setElapsed(time);
            setStatus('won');
            if (!best || time < best) {
                setBest(time);
                try {
                    window.localStorage.setItem(BEST_KEY, String(time));
                } catch {
                    // storage unavailable (private mode etc.): keep the best for this visit only
                }
            }
        } else if (next.length >= MAX_TRIES) {
            setElapsed(Date.now() - startedAt);
            setStatus('lost');
        }
    }, [input, guesses, answer, startedAt, best]);

    // Typing goes through a real <input>, so phone keyboards (which often don't send usable key codes) work too.
    const onChange = (e) => {
        if (status !== 'playing') return;
        setInput(e.target.value.toLowerCase().replace(/[^a-z]/g, '').slice(0, WORD_LENGTH));
        setNotice('');
    };

    const onSubmit = (e) => {
        e.preventDefault();
        if (status === 'playing') submit();
    };

    // If focus has wandered off the grid on a desktop, the first keystroke still counts and pulls focus back.
    useEffect(() => {
        if (status !== 'playing') return undefined;
        const onKey = (e) => {
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            const t = e.target;
            if (t === inputRef.current || t?.tagName === 'INPUT' || t?.tagName === 'TEXTAREA' || t?.isContentEditable) return;
            const key = e.key.toLowerCase();
            if (key !== 'enter' && key !== 'backspace' && !/^[a-z]$/.test(key)) return;
            e.preventDefault();
            focusInput();
            if (key === 'enter') submit();
            else if (key === 'backspace') setInput((v) => v.slice(0, -1));
            else setInput((v) => (v.length < WORD_LENGTH ? v + key : v));
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [status, submit]);

    // best colour seen so far for each letter, shown in the letter tracker
    const keyStates = {};
    guesses.forEach(({ word, result }) => {
        word.split('').forEach((ch, i) => {
            if (!keyStates[ch] || RANK[result[i]] > RANK[keyStates[ch]]) keyStates[ch] = result[i];
        });
    });

    const tries = guesses.length;
    let message = `Guess the hidden ${WORD_LENGTH}-letter coding word in ${MAX_TRIES} tries. No time limit, but the clock is running.`;
    if (status === 'playing') {
        const left = `${MAX_TRIES - tries} ${MAX_TRIES - tries === 1 ? 'try' : 'tries'} left`;
        message = notice || (typing ? `${left}. Type a word and press Enter.` : `${left}. Tap the grid to type.`);
    }
    if (status === 'won') {
        message = `Solved in ${tries} ${tries === 1 ? 'try' : 'tries'} and ${formatTime(elapsed)}!${elapsed === best ? ' New best time.' : ''}`;
    }
    if (status === 'lost') message = `Out of tries. The word was “${answer}”.`;

    const rows = Array.from({ length: MAX_TRIES }, (_, r) => {
        if (r < tries) return { ...guesses[r], done: true };
        if (r === tries && status === 'playing') return { word: input, result: [], current: true };
        return { word: '', result: [] };
    });

    return (
        <div className="gameCard wordGuess">
            <div className="scoreBoard">
                <div className="score x"><span><Hash aria-hidden="true" /> Tries</span><strong>{tries}/{MAX_TRIES}</strong></div>
                <div className="score"><span><Timer aria-hidden="true" /> Time</span><strong>{formatTime(elapsed)}</strong></div>
                <div className="score"><span><Trophy aria-hidden="true" /> Best</span><strong>{best ? formatTime(best) : '--'}</strong></div>
            </div>

            <div className={`status ${status === 'won' ? 'done' : ''}`} aria-live="polite">{message}</div>

            {status !== 'idle' && (
                <form className={`guessForm ${typing ? 'typing' : ''}`} onSubmit={onSubmit}>
                    <div className="guessArea">
                        <div className="guessGrid" aria-hidden="true">
                            {rows.map((row, r) => (
                                // eslint-disable-next-line react/no-array-index-key
                                <div key={r} className={`guessRow ${row.current && shake ? 'shake' : ''}`}>
                                    {Array.from({ length: WORD_LENGTH }, (_, i) => {
                                        const ch = row.word[i] || '';
                                        const state = row.result[i] || (ch ? 'filled' : 'empty');
                                        const caret = row.current && typing && i === Math.min(input.length, WORD_LENGTH - 1);
                                        return (
                                            <span
                                                // eslint-disable-next-line react/no-array-index-key
                                                key={i}
                                                className={`guessTile ${state} ${caret ? 'caret' : ''}`}
                                                style={row.done ? { animationDelay: `${i * 90}ms` } : undefined}
                                            >
                                                {ch}
                                            </span>
                                        );
                                    })}
                                </div>
                            ))}
                        </div>

                        {/* Invisible input laid over the grid: tapping the grid focuses it and opens the device keyboard. */}
                        <input
                            ref={inputRef}
                            className="guessInput"
                            value={input}
                            onChange={onChange}
                            onFocus={() => setTyping(true)}
                            onBlur={() => setTyping(false)}
                            disabled={status !== 'playing'}
                            maxLength={WORD_LENGTH}
                            aria-label={`Your guess, ${WORD_LENGTH} letters`}
                            autoComplete="off"
                            autoCapitalize="off"
                            autoCorrect="off"
                            spellCheck={false}
                            enterKeyHint="enter"
                        />
                    </div>

                    {status === 'playing' && (
                        <div className="btnRow">
                            {!typing && (
                                <button type="button" className="gameBtn ghost" onClick={focusInput}>
                                    <Keyboard aria-hidden="true" /> Type
                                </button>
                            )}
                            {/* preventDefault on mousedown keeps focus in the input, so the phone keyboard stays up */}
                            <button type="submit" className="gameBtn" onMouseDown={(e) => e.preventDefault()}>
                                <CornerDownLeft aria-hidden="true" /> Guess
                            </button>
                        </div>
                    )}

                    <div className="letterTracker" aria-hidden="true">
                        {KEY_ROWS.map((row) => (
                            <div key={row} className="keyRow">
                                {row.split('').map((ch) => (
                                    <span key={ch} className={`key ${keyStates[ch] || ''}`}>{ch}</span>
                                ))}
                            </div>
                        ))}
                    </div>
                </form>
            )}

            {status !== 'playing' && (
                <button type="button" className="gameBtn" onClick={start}>
                    {status === 'idle' ? <Play aria-hidden="true" /> : <RotateCcw aria-hidden="true" />}
                    {status === 'idle' ? 'Start game' : 'Play again'}
                </button>
            )}
        </div>
    );
};

export default WordGuess;
