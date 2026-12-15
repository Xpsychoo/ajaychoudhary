import GameLayout from '@/Components/Games/GameLayout';
import Chess from '@/Components/Games/Chess';

export default function ChessPage() {
  return (
    <GameLayout
      title="Chess"
      description="Play chess against a bot, with a friend on the same device, or online on two phones or computers."
      back={{ href: '/games', label: 'All games' }}
    >
      <section className="homeSecHead">
        <div className="main-head">
          <h1 className="head text-center">
            <span className="text-green">Chess</span>
          </h1>
          <h5 className="sub_head text-center">
            Your move, <span className="text-green text-cursive">grandmaster</span>
          </h5>
        </div>
        <Chess />
      </section>
    </GameLayout>
  );
}
