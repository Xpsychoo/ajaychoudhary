import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Brain, Gamepad2, Search, Sparkles, Type, Users, X, Zap } from 'lucide-react';
import GameLayout from '@/Components/Games/GameLayout';
import { categories, games } from '@/data/games';

const CATEGORY_ICONS = { friends: Users, arcade: Zap, brain: Brain, words: Type };

const GameCard = ({ game, hue, index }) => {
  const { slug, name, Icon, tagline, description, tags = [], isNew } = game;
  return (
    <Link href={`/games/${slug}`} className="ghCard" style={{ '--h': hue, '--i': index }}>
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

const Spotlight = ({ game, hue, label }) => {
  const { slug, name, Icon, description, tags = [] } = game;
  return (
    <Link href={`/games/${slug}`} className="ghSpot" style={{ '--h': hue }}>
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

export default function Games() {
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');

  const hueOf = useMemo(() => Object.fromEntries(categories.map((c) => [c.key, c.hue])), []);
  const featured = useMemo(() => games.filter((g) => g.isNew).slice(0, 2), []);

  const q = query.trim().toLowerCase();
  const matches = (g) => !q || [g.name, g.tagline, g.description, ...(g.tags || [])].join(' ').toLowerCase().includes(q);
  const sections = categories
    .filter((c) => filter === 'all' || c.key === filter)
    .map((c) => ({ ...c, items: games.filter((g) => g.category === c.key && matches(g)) }))
    .filter((c) => c.items.length);
  const total = sections.reduce((n, s) => n + s.items.length, 0);

  return (
    <GameLayout title="Games" description="Take a quick break and play a game on Ajay Choudhary's portfolio.">
      <section className="homeSecHead">
        <div className="main-head">
          <h1 className="head text-center">
            <span className="text-green">Game</span> Zone
          </h1>
          <h5 className="sub_head text-center">
            Got some time? <span className="text-green text-cursive">Let&apos;s play</span>
          </h5>
        </div>

        <div className="gamesHub">
          <div className="ghIntro">
            <span className="pill">
              <Gamepad2 aria-hidden="true" /> {games.length} games
            </span>
            <span className="muted">Free, no sign-up, and they all work on phones too.</span>
          </div>

          {featured.length > 0 && (
            <div className="ghSpots">
              {featured.map((g, i) => (
                <Spotlight key={g.slug} game={g} hue={i === 0 ? 300 : 160} label={i === 0 ? 'Just dropped' : 'Fresh pick'} />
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
                  <span className="count">{s.items.length} {s.items.length === 1 ? 'game' : 'games'}</span>
                </header>
                <div className="ghGrid">
                  {s.items.map((g, i) => (
                    <GameCard key={g.slug} game={g} hue={hueOf[g.category]} index={i} />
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
      </section>
    </GameLayout>
  );
}
