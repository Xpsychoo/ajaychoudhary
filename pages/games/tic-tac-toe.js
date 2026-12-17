import GameLayout from '@/Components/Games/GameLayout';
import TicTacToe from '@/Components/Games/TicTacToe';

export default function TicTacToePage() {
  return (
    <GameLayout
      title="Tic Tac Toe"
      description="Play Tic Tac Toe against the computer or a friend."
      back={{ href: '/games', label: 'All games' }}
    >
      <section className="arcStage">
        <TicTacToe />
      </section>
    </GameLayout>
  );
}
