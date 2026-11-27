import GameLayout from '@/Components/Games/GameLayout';
import WordGuess from '@/Components/Games/WordGuess';

export default function WordGuessPage() {
  return (
    <GameLayout
      title="Word Guess"
      description="Guess the hidden 5-letter coding word in 6 tries. No time limit, but your solve time is tracked."
      back={{ href: '/games', label: 'All games' }}
    >
      <section className="homeSecHead">
        <div className="main-head">
          <h1 className="head text-center">
            <span className="text-green">Word</span> Guess
          </h1>
          <h5 className="sub_head text-center">
            Five letters, <span className="text-green text-cursive">six tries</span>
          </h5>
        </div>
        <WordGuess />
      </section>
    </GameLayout>
  );
}
