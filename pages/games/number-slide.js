import GameLayout from '@/Components/Games/GameLayout';
import NumberSlide from '@/Components/Games/NumberSlide';

export default function NumberSlidePage() {
  return (
    <GameLayout
      title="Number Slide"
      description="Slide the numbered tiles back into order in as few moves as you can."
      back={{ href: '/games', label: 'All games' }}
    >
      <section className="arcStage">
        <NumberSlide />
      </section>
    </GameLayout>
  );
}
