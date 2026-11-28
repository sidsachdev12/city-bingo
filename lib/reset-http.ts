import { ConfigurationError } from './teams.ts';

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
      return json({ error: 'Could not confirm the reset. Refresh the game before trying again.' }, 502);
    }
  };
}
