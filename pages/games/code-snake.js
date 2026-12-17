import GameLayout from '@/Components/Games/GameLayout';
import CodeSnake from '@/Components/Games/CodeSnake';

export default function CodeSnakePage() {
  return (
    <GameLayout
      title="Code Snake"
      description="Eat the braces and grow your snake without crashing into the walls."
      back={{ href: '/games', label: 'All games' }}
    >
      <section className="arcStage">
        <CodeSnake />
      </section>
    </GameLayout>
  );
}
