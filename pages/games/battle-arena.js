import GameLayout from '@/Components/Games/GameLayout';
import BattleArena from '@/Components/Games/BattleArena';

export default function BattleArenaPage() {
  return (
    <GameLayout
      title="Battle Arena"
      description="A physics collision battle simulator: add fighters with flags, emoji or your own pictures and watch them fight it out."
      back={{ href: '/games', label: 'All games' }}
    >
      <section className="arcStage">
        <BattleArena />
      </section>
    </GameLayout>
  );
}
