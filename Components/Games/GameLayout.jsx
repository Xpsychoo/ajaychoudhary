import React, { useEffect, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { ArrowLeft, ArrowRight, Dices, Maximize2, Minimize2 } from 'lucide-react';
import Navbar from '@/Components/Homepages/NavbarScreen/Navbar';
import Footer from '@/Components/Homepages/Footer';
import { categories, games } from '@/data/games';

/** "tic-tac-toe" → "ticTacToe": the class each game's accent colours hang off. */
export const accentClass = (slug) => `arc-${slug.replace(/-([a-z])/g, (_, c) => c.toUpperCase())}`;

/** Full-screen neon backdrop shared by every games page: drifting glows, a moving grid floor, rising sparks. */
const ArcadeBackdrop = () => (
    <div className="arcBackdrop" aria-hidden="true">
        <span className="glow g1" />
        <span className="glow g2" />
        <span className="glow g3" />
        <span className="horizon" />
        <span className="floor" />
        <span className="sparks">
            {Array.from({ length: 14 }, (_, i) => (
                <i key={i} style={{ '--x': `${(i * 37) % 100}%`, '--d': `${-(i * 1.7) % 12}s`, '--t': `${9 + ((i * 5) % 7)}s` }} />
            ))}
        </span>
    </div>
);

const useFullscreen = () => {
    const [full, setFull] = useState(false);
    const [supported, setSupported] = useState(false);
    useEffect(() => {
        setSupported(Boolean(document.documentElement.requestFullscreen));
        const onChange = () => setFull(Boolean(document.fullscreenElement));
        document.addEventListener('fullscreenchange', onChange);
        return () => document.removeEventListener('fullscreenchange', onChange);
    }, []);
    const toggle = () => {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        else document.documentElement.requestFullscreen().catch(() => {});
    };
    return { full, supported, toggle };
};

/** The bar across the top of a game: back, the game's name, its category and a full-screen switch. */
const GameBar = ({ game, back }) => {
    const { full, supported, toggle } = useFullscreen();
    const cat = categories.find((c) => c.key === game.category);
    const { Icon } = game;
    return (
        <header className="arcBar">
            <Link href={back.href} className="arcBack">
                <ArrowLeft aria-hidden="true" />
                <span>{back.label}</span>
            </Link>
            <div className="arcTitle">
                <span className="arcIcon" aria-hidden="true">
                    <Icon />
                </span>
                <div>
                    <h1>{game.name}</h1>
                    <span className="tag">{game.tagline}</span>
                </div>
            </div>
            <div className="arcTools">
                {cat && <span className="arcCat">{cat.name}</span>}
                {supported && (
                    <button type="button" className="arcRound" onClick={toggle} aria-label={full ? 'Exit full screen' : 'Full screen'} title={full ? 'Exit full screen' : 'Full screen'}>
                        {full ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
                    </button>
                )}
            </div>
        </header>
    );
};

/** Navbar button on games pages: jumps to a random game (never the one you're on). */
const RandomGameButton = ({ current }) => {
    const router = useRouter();
    const go = () => {
        const pool = games.filter((g) => g.slug !== current);
        router.push(`/games/${pool[Math.floor(Math.random() * pool.length)].slug}`);
    };
    return (
        <button type="button" className="arcDice" onClick={go} aria-label="Play a random game" title="Random game">
            <Dices aria-hidden="true" />
        </button>
    );
};

/** Other games to jump to: same category first, then the rest. */
const UpNext = ({ game }) => {
    const same = games.filter((g) => g.slug !== game.slug && g.category === game.category);
    const rest = games.filter((g) => g.slug !== game.slug && g.category !== game.category);
    const picks = [...same, ...rest].slice(0, 6);
    return (
        <nav className="arcNext" aria-label="More games">
            <div className="head">
                <span>Up next</span>
                <Link href="/games">
                    All games <ArrowRight aria-hidden="true" />
                </Link>
            </div>
            <div className="rail">
                {picks.map((g) => (
                    <Link key={g.slug} href={`/games/${g.slug}`} className={`arcNextCard ${accentClass(g.slug)}`}>
                        <span className="ic" aria-hidden="true">
                            <g.Icon />
                        </span>
                        <span className="tx">
                            <b>{g.name}</b>
                            <small>{g.tagline}</small>
                        </span>
                    </Link>
                ))}
            </div>
        </nav>
    );
};

/** Shell for every /games page: the portfolio navbar on top of a full-screen arcade. */
const GameLayout = ({ title, description, back = { href: '/', label: 'Back to portfolio' }, children }) => {
    const { pathname } = useRouter();
    const slug = pathname.split('/')[2];
    const game = games.find((g) => g.slug === slug);

    // on the hub, calm the backdrop once the hero has scrolled away so the grid never runs through the list
    const [calm, setCalm] = useState(false);
    useEffect(() => {
        if (game) return undefined;
        const onScroll = () => setCalm(window.scrollY > window.innerHeight * 0.55);
        onScroll();
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, [game]);

    return (
        <>
            <Head>
                <title>{`${title} | Ajay Choudhary`}</title>
                <meta name="description" content={description} />
                <meta name="viewport" content="width=device-width, initial-scale=1" />
                <link rel="icon" href="/favicon.ico" />
            </Head>
            {/* always the dark site style here: the arcade looks the same whatever theme the visitor picked */}
            <div className={`dark main-wrapper arcadeShell ${game ? `isGame ${accentClass(game.slug)}` : 'isHub'}${calm ? ' calm' : ''}`}>
                <ArcadeBackdrop />
                <Navbar tools={<RandomGameButton current={slug} />} />
                <main className="arcMain">
                    {game && <GameBar game={game} back={back} />}
                    {children}
                    {game && <UpNext game={game} />}
                </main>
                <Footer />
            </div>
        </>
    );
};

export default GameLayout;
