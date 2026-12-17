import GameLayout from '@/Components/Games/GameLayout';
import PacketRunner from '@/Components/Games/PacketRunner';

export default function PacketRunnerPage() {
  return (
    <GameLayout
      title="Packet Runner"
      description="Guide a data packet across the network: jump the firewalls, dodge the lag and collect bits."
      back={{ href: '/games', label: 'All games' }}
    >
      <section className="arcStage">
        <PacketRunner />
      </section>
    </GameLayout>
  );
}
