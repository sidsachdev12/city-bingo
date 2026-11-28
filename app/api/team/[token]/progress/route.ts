import { createBingoHandlers } from '@/lib/bingo-http';
import { getBingoGame, setBingoProgress } from '@/lib/teams';

export const dynamic = 'force-dynamic';
const handlers = createBingoHandlers({ getGame: getBingoGame, setProgress: setBingoProgress });

export async function PATCH(request: Request, context: { params: Promise<{ token: string }> }) {
  return handlers.write(request, (await context.params).token);
}
