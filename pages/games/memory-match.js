import GameLayout from '@/Components/Games/GameLayout';
import MemoryMatch from '@/Components/Games/MemoryMatch';

export default function MemoryMatchPage() {
  return (
    <GameLayout
      title="Memory Match"
      description="Flip the cards and find all the matching pairs."
      back={{ href: '/games', label: 'All games' }}
    >
      <section className="arcStage">
        <MemoryMatch />
      </section>
    </GameLayout>
  );
}
