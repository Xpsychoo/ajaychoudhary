import GameLayout from '@/Components/Games/GameLayout';
import TechMerge from '@/Components/Games/TechMerge';

export default function TechMergePage() {
  return (
    <GameLayout
      title="Tech Merge"
      description="Merge ideas into code, code into apps, and grow all the way to Big Tech."
      back={{ href: '/games', label: 'All games' }}
    >
      <section className="arcStage">
        <TechMerge />
      </section>
    </GameLayout>
  );
}
