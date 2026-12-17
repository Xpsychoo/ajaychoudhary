import GameLayout from '@/Components/Games/GameLayout';
import StackTower from '@/Components/Games/StackTower';

export default function StackTowerPage() {
  return (
    <GameLayout
      title="Stack Overflow Tower"
      description="Drop each layer of the tech stack as precisely as you can and build the tallest tower."
      back={{ href: '/games', label: 'All games' }}
    >
      <section className="arcStage">
        <StackTower />
      </section>
    </GameLayout>
  );
}
