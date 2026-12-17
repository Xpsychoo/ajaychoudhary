import GameLayout from '@/Components/Games/GameLayout';
import BugSmash from '@/Components/Games/BugSmash';

export default function BugSmashPage() {
  return (
    <GameLayout
      title="Bug Smash"
      description="Squash the bugs before they escape, but leave the features alone."
      back={{ href: '/games', label: 'All games' }}
    >
      <section className="arcStage">
        <BugSmash />
      </section>
    </GameLayout>
  );
}
