import GameLayout from '@/Components/Games/GameLayout';
import DeployRush from '@/Components/Games/DeployRush';

export default function DeployRushPage() {
  return (
    <GameLayout
      title="Deploy Rush"
      description="A dice race with movable firewalls for 2–4 players: play on one device or online with friends on their own phones."
      back={{ href: '/games', label: 'All games' }}
    >
      <section className="homeSecHead">
        <div className="main-head">
          <h1 className="head text-center">
            <span className="text-green">Deploy</span> Rush
          </h1>
          <h5 className="sub_head text-center">
            First to <span className="text-green text-cursive">ship to prod</span> wins
          </h5>
        </div>
        <DeployRush />
      </section>
    </GameLayout>
  );
}
