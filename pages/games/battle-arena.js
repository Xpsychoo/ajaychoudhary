import GameLayout from '@/Components/Games/GameLayout';
import BattleArena from '@/Components/Games/BattleArena';

export default function BattleArenaPage() {
  return (
    <GameLayout
      title="Battle Arena"
      description="A physics collision battle simulator: add fighters with flags, emoji or your own pictures and watch them fight it out."
      back={{ href: '/games', label: 'All games' }}
    >
      <section className="homeSecHead">
        <div className="main-head">
          <h1 className="head text-center">
            <span className="text-green">Battle</span> Arena
          </h1>
          <h5 className="sub_head text-center">
            Pick your fighters, <span className="text-green text-cursive">let physics decide</span>
          </h5>
        </div>
        <BattleArena />
      </section>
    </GameLayout>
  );
}
