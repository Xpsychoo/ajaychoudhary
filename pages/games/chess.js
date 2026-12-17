import GameLayout from '@/Components/Games/GameLayout';
import Chess from '@/Components/Games/Chess';

export default function ChessPage() {
  return (
    <GameLayout
      title="Chess"
      description="Play chess against a bot, with a friend on the same device, or online on two phones or computers."
      back={{ href: '/games', label: 'All games' }}
    >
      <section className="arcStage">
        <Chess />
      </section>
    </GameLayout>
  );
}
