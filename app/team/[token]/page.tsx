import { notFound } from 'next/navigation';
import { isTeamToken } from '@/lib/team-input';
import { getTeam } from '@/lib/teams';

export const dynamic = 'force-dynamic';

export default async function TeamPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isTeamToken(token)) notFound();
  const team = await getTeam(token);
  if (!team) notFound();

  return (
    <main className="welcome-shell">
      <section className="welcome-card">
      <p className="eyebrow">City Bingo · Toronto</p>
      <h1 style={{ fontSize: 'clamp(2.5rem, 10vw, 5rem)', lineHeight: 1.05, overflowWrap: 'anywhere' }}>{team.name}</h1>
      <p>You’re on the team.</p>
      <p>{team.taskCount} challenges. Three teammates. One city to explore.</p>
      <p>Keep this link handy—everyone on your team shares it.</p>
      </section>
    </main>
  );
}
