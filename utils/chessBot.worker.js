/* eslint-disable no-restricted-globals */
// Runs the chess bot and the evaluation bar off the main thread so the board and clocks stay smooth.
import { analyse, pickBotMove } from './chess';

self.onmessage = (e) => {
    const { id, type, fen, level, seen } = e.data || {};
    try {
        if (type === 'eval') self.postMessage({ id, type, evaluation: analyse(fen) });
        else self.postMessage({ id, type: 'move', move: pickBotMove(fen, level, seen) });
    } catch {
        self.postMessage({ id, type, move: null, evaluation: null });
    }
};
