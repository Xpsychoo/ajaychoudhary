import GameLayout from '@/Components/Games/GameLayout';
import StackTower from '@/Components/Games/StackTower';

export default function StackTowerPage() {
  return (
    <GameLayout
      title="Stack Overflow Tower"
      description="Drop each layer of the tech stack as precisely as you can and build the tallest tower."
      back={{ href: '/games', label: 'All games' }}
    >
      <section className="homeSecHead">
        <div className="main-head">
          <h1 className="head text-center">
            <span className="text-green">Stack</span> Tower
          </h1>
          <h5 className="sub_head text-center">
            Build it up, <span className="text-green text-cursive">don&apos;t overflow</span>
          </h5>
        </div>
        <StackTower />
      </section>
    </GameLayout>
  );
}
