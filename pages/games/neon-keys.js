import GameLayout from '@/Components/Games/GameLayout';
import NeonKeys from '@/Components/Games/NeonKeys';

export default function NeonKeysPage() {
  return (
    <GameLayout
      title="Neon Keys"
      description="A piano rhythm game: tap the falling tiles in order to play the melody. Works with touch, mouse or keyboard."
      back={{ href: '/games', label: 'All games' }}
    >
      <section className="arcStage">
        <NeonKeys />
      </section>
    </GameLayout>
  );
}
