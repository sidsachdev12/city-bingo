import { NextResponse } from 'next/server';
import { ConfigurationError, getSetup, renameTeams } from '@/lib/teams';
import { parseTeamNames, TeamInputError } from '@/lib/team-input';

export const dynamic = 'force-dynamic';

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function failure(error: unknown) {
  if (error instanceof TeamInputError) return json({ error: error.message }, 400);
  if (error instanceof ConfigurationError) {
    return json({ error: 'Game setup is not connected yet. Try again shortly.' }, 503);
  }
  return json({ error: 'Could not reach the game. Please try again.' }, 502);
}

// The organizer screen intentionally shares both invites. There is no account
// or organizer login for this small game. The service credential stays here.
export async function GET() {
  try { return json(await getSetup()); } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) {
    return json({ error: 'Open the game page to update team names.' }, 403);
  }
  let body: unknown;
  try { body = await request.json(); } catch { return json({ error: 'Enter both team names.' }, 400); }
  try { return json(await renameTeams(parseTeamNames(body))); } catch (error) { return failure(error); }
}
