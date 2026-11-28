import { ConfigurationError, ResetDatabaseError } from './teams.ts';

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export function createResetHandler(reset: () => Promise<unknown>) {
  return async (request: Request) => {
    const origin = request.headers.get('origin');
    if (origin && origin !== new URL(request.url).origin) {
      return json({ error: 'Open the setup page to reset the game.' }, 403);
    }
    let value: unknown;
    try { value = await request.json(); } catch {
      return json({ error: 'Confirm that you want to reset the whole game.' }, 400);
    }
    if (!value || typeof value !== 'object' || !('confirm' in value) || value.confirm !== true) {
      return json({ error: 'Confirm that you want to reset the whole game.' }, 400);
    }
    try { return json(await reset()); } catch (error) {
      if (error instanceof ConfigurationError) {
        return json({ error: 'The game is not connected yet. Please try again shortly.' }, 503);
      }
      if (error instanceof ResetDatabaseError) {
        // Keep database messages/queries/credentials out of the response and
        // logs. The code alone identifies missing functions or grant failures.
        console.error('Game reset database error:', /^[A-Z0-9_]{1,32}$/.test(error.code) ? error.code : 'UNKNOWN', error.reason ?? '');
        if (error.reason === 'FILTER_REQUIRED') {
          return json({
            code: 'RESET_UPDATE_REQUIRED',
            error: 'Reset needs the latest database update. Apply the pending migrations, then try again.',
          }, 503);
        }
        if (error.code === 'PGRST202' || error.code === '42883') {
          return json({
            code: 'RESET_UNAVAILABLE',
            error: 'Reset is unavailable through the database API. Check pending database updates or refresh its schema, then retry.',
          }, 503);
        }
      }
      return json({ error: 'Could not confirm the reset. Refresh the game before trying again.' }, 502);
    }
  };
}
