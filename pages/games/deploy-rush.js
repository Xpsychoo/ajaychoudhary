import GameLayout from '@/Components/Games/GameLayout';
import DeployRush from '@/Components/Games/DeployRush';

export default function DeployRushPage() {
  return (
    <GameLayout
      title="Deploy Rush"
      description="A dice race with movable firewalls for 2–4 players: play on one device or online with friends on their own phones."
      back={{ href: '/games', label: 'All games' }}
    >
      <section className="arcStage">
        <DeployRush />
      </section>
    </GameLayout>
  );
}
