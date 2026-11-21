import React from 'react';

const ROWS = [
    ['React.js', 'Next.js', 'JavaScript', 'TypeScript', 'Redux Toolkit', 'SCSS', 'Tailwind CSS', 'Material UI', 'REST APIs'],
    ['Clean code', 'Pixel-perfect UI', 'Performance first', 'Accessible by default', "Let's build something great"],
];

/**
 * Two endless tickers moving in opposite directions. Each track holds its items twice and
 * slides by exactly half its width, so the loop has no visible seam. Purely decorative.
 */
const Marquee = () => (
    <div className="marqueeBand" aria-hidden="true">
        {ROWS.map((items, row) => (
            <div key={row} className={`marqueeRow ${row % 2 ? 'outline reverse' : 'solid'}`}>
                <div className="marqueeTrack">
                    {[...items, ...items].map((item, i) => (
                        // eslint-disable-next-line react/no-array-index-key
                        <span key={i} className="marqueeItem">
                            {item}
                            <span className="star">✦</span>
                        </span>
                    ))}
                </div>
            </div>
        ))}
    </div>
);

export default Marquee;
