import { createBingoHandlers } from '@/lib/bingo-http';
import { getBingoGame, setBingoProgress } from '@/lib/teams';

export const dynamic = 'force-dynamic';
const handlers = createBingoHandlers({ getGame: getBingoGame, setProgress: setBingoProgress });

export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  return handlers.read((await context.params).token);
}
