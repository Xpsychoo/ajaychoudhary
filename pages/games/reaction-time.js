import GameLayout from '@/Components/Games/GameLayout';
import ReactionTime from '@/Components/Games/ReactionTime';

export default function ReactionTimePage() {
  return (
    <GameLayout
      title="Reaction Time"
      description="Wait for green, then tap as fast as you can. How fast are your reflexes?"
      back={{ href: '/games', label: 'All games' }}
    >
      <section className="arcStage">
        <ReactionTime />
      </section>
    </GameLayout>
  );
}
