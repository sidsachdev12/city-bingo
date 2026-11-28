import { notFound } from 'next/navigation';
import { isTeamToken } from '@/lib/team-input';
import { getBingoGame } from '@/lib/teams';
import BingoCard from '@/app/components/bingo-card';
import '@/app/bingo.css';

export const dynamic = 'force-dynamic';

export default async function TeamPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isTeamToken(token)) notFound();
  const game = await getBingoGame(token);
  if (!game) notFound();
  return <BingoCard key={token} initialGame={game} token={token} />;
}
