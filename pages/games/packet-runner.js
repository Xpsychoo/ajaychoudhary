import GameLayout from '@/Components/Games/GameLayout';
import PacketRunner from '@/Components/Games/PacketRunner';

export default function PacketRunnerPage() {
  return (
    <GameLayout
      title="Packet Runner"
      description="Guide a data packet across the network: jump the firewalls, dodge the lag and collect bits."
      back={{ href: '/games', label: 'All games' }}
    >
      <section className="homeSecHead">
        <div className="main-head">
          <h1 className="head text-center">
            <span className="text-green">Packet</span> Runner
          </h1>
          <h5 className="sub_head text-center">
            Deliver the <span className="text-green text-cursive">data</span>
          </h5>
        </div>
        <PacketRunner />
      </section>
    </GameLayout>
  );
}
