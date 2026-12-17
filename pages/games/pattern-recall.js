import GameLayout from '@/Components/Games/GameLayout';
import PatternRecall from '@/Components/Games/PatternRecall';

export default function PatternRecallPage() {
  return (
    <GameLayout
      title="Pattern Recall"
      description="Watch the pattern of lights and sounds, then repeat it back."
      back={{ href: '/games', label: 'All games' }}
    >
      <section className="arcStage">
        <PatternRecall />
      </section>
    </GameLayout>
  );
}
