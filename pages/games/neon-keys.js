import GameLayout from '@/Components/Games/GameLayout';
import NeonKeys from '@/Components/Games/NeonKeys';

export default function NeonKeysPage() {
  return (
    <GameLayout
      title="Neon Keys"
      description="A piano rhythm game: tap the falling tiles in order to play the melody. Works with touch, mouse or keyboard."
      back={{ href: '/games', label: 'All games' }}
    >
      <section className="homeSecHead">
        <div className="main-head">
          <h1 className="head text-center">
            <span className="text-green">Neon</span> Keys
          </h1>
          <h5 className="sub_head text-center">
            Every tap is a <span className="text-green text-cursive">note</span>
          </h5>
        </div>
        <NeonKeys />
      </section>
    </GameLayout>
  );
}
