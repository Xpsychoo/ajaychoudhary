import GameLayout from '@/Components/Games/GameLayout';
import SpeedTyper from '@/Components/Games/SpeedTyper';

export default function SpeedTyperPage() {
  return (
    <GameLayout
      title="Speed Typer"
      description="Type as many coding keywords as you can in 30 seconds."
      back={{ href: '/games', label: 'All games' }}
    >
      <section className="arcStage">
        <SpeedTyper />
      </section>
    </GameLayout>
  );
}
