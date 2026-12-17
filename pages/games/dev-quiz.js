import GameLayout from '@/Components/Games/GameLayout';
import DevQuiz from '@/Components/Games/DevQuiz';

export default function DevQuizPage() {
  return (
    <GameLayout
      title="Dev Quiz"
      description="Ten quick questions on JavaScript, React, CSS and the web."
      back={{ href: '/games', label: 'All games' }}
    >
      <section className="arcStage">
        <DevQuiz />
      </section>
    </GameLayout>
  );
}
