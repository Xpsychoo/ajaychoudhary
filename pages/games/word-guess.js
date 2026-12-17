import GameLayout from '@/Components/Games/GameLayout';
import WordGuess from '@/Components/Games/WordGuess';

export default function WordGuessPage() {
  return (
    <GameLayout
      title="Word Guess"
      description="Guess the hidden 5-letter coding word in 6 tries. No time limit, but your solve time is tracked."
      back={{ href: '/games', label: 'All games' }}
    >
      <section className="arcStage">
        <WordGuess />
      </section>
    </GameLayout>
  );
}
