import { createResetHandler } from '@/lib/reset-http';
import { resetGame } from '@/lib/teams';

export const dynamic = 'force-dynamic';

// The existing shared organizer page intentionally has no login. Reset is an
// explicit POST from its confirmation dialog, never a page-load/GET side effect.
export const POST = createResetHandler(resetGame);
