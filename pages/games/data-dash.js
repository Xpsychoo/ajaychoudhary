import GameLayout from '@/Components/Games/GameLayout';
import DataDash from '@/Components/Games/DataDash';

export default function DataDashPage() {
  return (
    <GameLayout
      title="Data Dash"
      description="An endless three-lane runner on a neon data highway: switch lanes, jump firewalls, slide under gates and grab bits."
      back={{ href: '/games', label: 'All games' }}
    >
      <section className="arcStage">
        <DataDash />
      </section>
    </GameLayout>
  );
}
