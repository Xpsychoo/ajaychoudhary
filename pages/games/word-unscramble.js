import GameLayout from '@/Components/Games/GameLayout';
import WordUnscramble from '@/Components/Games/WordUnscramble';

export default function WordUnscramblePage() {
  return (
    <GameLayout
      title="Word Unscramble"
      description="Unscramble as many coding words as you can in 60 seconds."
      back={{ href: '/games', label: 'All games' }}
    >
      <section className="arcStage">
        <WordUnscramble />
      </section>
    </GameLayout>
  );
}
