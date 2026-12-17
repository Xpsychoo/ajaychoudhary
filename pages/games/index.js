import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { ArrowDown, ArrowLeft, ArrowRight, Brain, Dices, Search, Smartphone, Sparkles, Type, Users, Wifi, X, Zap } from 'lucide-react';
import GameLayout, { accentClass } from '@/Components/Games/GameLayout';
import { categories, games } from '@/data/games';

const CATEGORY_ICONS = { friends: Users, arcade: Zap, brain: Brain, words: Type };

const GameCard = ({ game, index }) => {
  const { slug, name, Icon, tagline, description, tags = [], isNew } = game;
  return (
    <Link href={`/games/${slug}`} className={`ghCard ${accentClass(slug)}`} style={{ '--i': index }}>
      <span className="icon" aria-hidden="true">
        <Icon />
      </span>
      <span className="body">
        <span className="top">
          <span className="name">{name}</span>
          {isNew && <span className="new">New</span>}
        </span>
        <span className="tagline">{tagline}</span>
        <span className="desc">{description}</span>
        {tags.length > 0 && (
          <span className="tags">
            {tags.map((t) => (
              <span key={t}>{t}</span>
            ))}
          </span>
        )}
      </span>
      <span className="go" aria-hidden="true">
        <ArrowRight />
      </span>
    </Link>
  );
};

const Spotlight = ({ game, label }) => {
  const { slug, name, Icon, description, tags = [] } = game;
  return (
    <Link href={`/games/${slug}`} className={`ghSpot ${accentClass(slug)}`}>
      <span className="glow" aria-hidden="true" />
      <span className="bigIcon" aria-hidden="true">
        <Icon />
      </span>
      <span className="label">
        <Sparkles aria-hidden="true" /> {label}
      </span>
      <span className="name">{name}</span>
      <span className="desc">{description}</span>
      <span className="foot">
        <span className="tags">
          {tags.map((t) => (
            <span key={t}>{t}</span>
          ))}
        </span>
        <span className="cta">
          Play <ArrowRight aria-hidden="true" />
        </span>
      </span>
    </Link>
  );
};

/** Two rows of game chips sliding past in opposite directions. */
const Marquee = () => {
  const half = Math.ceil(games.length / 2);
  const rows = [games.slice(0, half), games.slice(half)];
  return (
    <div className="ghMarquee" aria-hidden="true">
      {rows.map((row, r) => (
        <div key={r} className={`track ${r ? 'rev' : ''}`}>
          {[...row, ...row].map((g, i) => (
            <span key={`${g.slug}-${i}`} className={`chip ${accentClass(g.slug)}`}>
              <g.Icon /> {g.name}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
};

export default function Games() {
  const router = useRouter();
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const browseRef = useRef(null);

  const featured = useMemo(() => games.filter((g) => g.isNew).slice(0, 2), []);
  const multiplayer = games.filter((g) => g.category === 'friends').length;
  const online = games.filter((g) => (g.tags || []).includes('Online')).length;

  const q = query.trim().toLowerCase();
  const matches = (g) => !q || [g.name, g.tagline, g.description, ...(g.tags || [])].join(' ').toLowerCase().includes(q);
  const sections = categories
    .filter((c) => filter === 'all' || c.key === filter)
    .map((c) => ({ ...c, items: games.filter((g) => g.category === c.key && matches(g)) }))
    .filter((c) => c.items.length);
  const total = sections.reduce((n, s) => n + s.items.length, 0);

  const surprise = () => {
    const g = games[Math.floor(Math.random() * games.length)];
    router.push(`/games/${g.slug}`);
  };
  const browse = () => browseRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <GameLayout title="Games" description="Take a quick break and play a game on Ajay Choudhary's portfolio.">
      <section className="ghHero">
        <div className="ghHeroTop">
          <Link href="/" className="arcBack">
            <ArrowLeft aria-hidden="true" />
            <span>Portfolio</span>
          </Link>
          <span className="ghLive">
            <i aria-hidden="true" /> {games.length} games ready
          </span>
        </div>

        <div className="ghHeroBody">
          <span className="ghKicker">Ajay&apos;s arcade</span>
          <h1 className="ghTitle">
            <span className="w1">Game</span>
            <span className="w2">Zone</span>
          </h1>
          <p className="ghSub">
            Got some time? <em>Let&apos;s play.</em> Quick games built right into the portfolio: free, no sign-up, and every one works on your phone.
          </p>
          <div className="ghActions">
            <button type="button" className="ghBtn primary" onClick={surprise}>
              <Dices aria-hidden="true" /> Surprise me
            </button>
            <button type="button" className="ghBtn" onClick={browse}>
              Browse games <ArrowDown aria-hidden="true" />
            </button>
          </div>
          <ul className="ghStats">
            <li>
              <b>{games.length}</b> games
            </li>
            <li>
              <Users aria-hidden="true" /> <b>{multiplayer}</b> multiplayer
            </li>
            <li>
              <Wifi aria-hidden="true" /> <b>{online}</b> online
            </li>
            <li>
              <Smartphone aria-hidden="true" /> phone friendly
            </li>
          </ul>
        </div>

        <Marquee />
      </section>

      <div className="gamesHub" ref={browseRef}>
        {featured.length > 0 && (
          <div className="ghSpots">
            {featured.map((g, i) => (
              <Spotlight key={g.slug} game={g} label={i === 0 ? 'Just dropped' : 'Fresh pick'} />
            ))}
          </div>
        )}

        <div className="ghBar">
          <div className="ghChips" role="tablist" aria-label="Game categories">
            <button type="button" role="tab" aria-selected={filter === 'all'} className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>
              All <em>{games.length}</em>
            </button>
            {categories.map((c) => {
              const CatIcon = CATEGORY_ICONS[c.key];
              return (
                <button
                  key={c.key}
                  type="button"
                  role="tab"
                  aria-selected={filter === c.key}
                  className={filter === c.key ? 'on' : ''}
                  style={{ '--h': c.hue }}
                  onClick={() => setFilter(c.key)}
                >
                  <CatIcon aria-hidden="true" /> {c.name} <em>{games.filter((g) => g.category === c.key).length}</em>
                </button>
              );
            })}
          </div>
          <label className="ghSearch">
            <Search aria-hidden="true" />
            <input type="search" placeholder="Find a game" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search games" />
            {query && (
              <button type="button" onClick={() => setQuery('')} aria-label="Clear search">
                <X aria-hidden="true" />
              </button>
            )}
          </label>
        </div>

        {sections.map((s) => {
          const CatIcon = CATEGORY_ICONS[s.key];
          return (
            <section key={s.key} className="ghSection" style={{ '--h': s.hue }} aria-labelledby={`gh-${s.key}`}>
              <header>
                <span className="catIcon" aria-hidden="true">
                  <CatIcon />
                </span>
                <div>
                  <h2 id={`gh-${s.key}`}>{s.name}</h2>
                  <p>{s.blurb}</p>
                </div>
                <span className="count">
                  {s.items.length} {s.items.length === 1 ? 'game' : 'games'}
                </span>
              </header>
              <div className="ghGrid">
                {s.items.map((g, i) => (
                  <GameCard key={g.slug} game={g} index={i} />
                ))}
              </div>
            </section>
          );
        })}

        {total === 0 && (
          <div className="ghEmpty">
            No games match “{query}”.{' '}
            <button type="button" onClick={() => { setQuery(''); setFilter('all'); }}>
              Show all
            </button>
          </div>
        )}

        <p className="ghSoon">More games are on the way. Check back soon.</p>
      </div>
    </GameLayout>
  );
}
