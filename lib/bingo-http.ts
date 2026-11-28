import { ConfigurationError } from './teams.ts';
import { isTeamToken } from './team-input.ts';
import type { BingoGame } from './bingo-types.ts';

type Services = {
  getGame: (token: string) => Promise<BingoGame | null>;
  setProgress: (token: string, taskId: number, completed: boolean) => Promise<{
    taskId: number; completed: boolean;
  } | null>;
};

function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
}

function missing() {
  return json({ error: 'This invite or task could not be found.' }, 404);
}

function failure(error: unknown) {
  if (error instanceof ConfigurationError) {
    return json({ error: 'The game is not connected yet. Please try again shortly.' }, 503);
  }
  return json({ error: 'Could not reach the game. Please try again.' }, 502);
}

export function createBingoHandlers(services: Services) {
  return {
    async read(token: string) {
      if (!isTeamToken(token)) return missing();
      try {
        const game = await services.getGame(token);
        return game ? json(game) : missing();
      } catch (error) { return failure(error); }
    },

    async write(request: Request, token: string) {
      if (!isTeamToken(token)) return missing();
      const origin = request.headers.get('origin');
      if (origin && origin !== new URL(request.url).origin) {
        return json({ error: 'Open your team page to update a task.' }, 403);
      }
      let value: unknown;
      try { value = await request.json(); } catch {
        return json({ error: 'Choose a task and whether it is complete.' }, 400);
      }
      if (!value || typeof value !== 'object' || !('taskId' in value)
          || !('completed' in value) || typeof value.taskId !== 'number'
          || !Number.isInteger(value.taskId) || value.taskId < 1 || value.taskId > 2147483647
          || typeof value.completed !== 'boolean') {
        return json({ error: 'Choose a valid task and a true or false completion value.' }, 400);
      }
      try {
        const saved = await services.setProgress(token, value.taskId, value.completed);
        return saved ? json(saved) : missing();
      } catch (error) { return failure(error); }
    },
  };
}
