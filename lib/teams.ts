import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { isTeamToken } from './team-input.ts';
import type { BingoGame } from './bingo-types.ts';

export type Team = { id: string; name: string; accessToken: string };
export class ConfigurationError extends Error {}
export class ResetDatabaseError extends Error {
  code: string;
  reason: 'FILTER_REQUIRED' | undefined;
  constructor(code: string, message = '') {
    super('Could not reset game');
    this.code = code;
    this.reason = /UPDATE requires a WHERE clause/i.test(message) ? 'FILTER_REQUIRED' : undefined;
  }
}

function database() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new ConfigurationError('Missing server database configuration');
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) },
  });
}

function formatTeams(rows: { id: string; name: string; access_token: string }[]): Team[] {
  if (rows.length !== 2) throw new Error('Expected two teams');
  return rows.map(({ id, name, access_token }) => ({ id, name, accessToken: access_token }));
}

export async function getSetup() {
  const db = database();
  const [teamResult, taskResult] = await Promise.all([
    db.from('teams').select('id,name,access_token').order('id'),
    db.from('tasks').select('id', { count: 'exact', head: true }),
  ]);
  if (teamResult.error || taskResult.error || taskResult.count === null) {
    throw new Error('Could not load game setup');
  }
  return { teams: formatTeams(teamResult.data), taskCount: taskResult.count };
}

export async function renameTeams(names: [string, string]) {
  const { error } = await database().rpc('set_team_names', {
    first_name: names[0], second_name: names[1],
  });
  if (error) throw new Error('Could not save team names');
  return getSetup();
}

export async function resetGame() {
  const { error } = await database().rpc('reset_game');
  if (error) throw new ResetDatabaseError(error.code || 'UNKNOWN', error.message);
  return getSetup();
}

export async function getBingoGame(token: string): Promise<BingoGame | null> {
  if (!isTeamToken(token)) return null;
  const db = database();
  const { data: team, error: teamError } = await db.from('teams')
    .select('id,name').eq('access_token', token).maybeSingle();
  if (teamError) throw new Error('Could not load team');
  if (!team) return null;

  const [tasks, progress] = await Promise.all([
    db.from('tasks').select('id,description,sort_order').order('sort_order'),
    db.from('progress').select('task_id,completed').eq('team_id', team.id),
  ]);
  if (tasks.error || progress.error) throw new Error('Could not load bingo card');
  const completed = new Map<number, boolean>(progress.data.map((row) => [row.task_id, row.completed]));
  return {
    teamName: team.name,
    tasks: tasks.data.map((task) => {
      if (!completed.has(task.id)) throw new Error('Missing saved progress');
      return {
        id: task.id, description: task.description, sortOrder: task.sort_order,
        completed: completed.get(task.id)!,
      };
    }),
  };
}

export async function setBingoProgress(token: string, taskId: number, completed: boolean) {
  if (!isTeamToken(token)) return null;
  const db = database();
  const { data: team, error: teamError } = await db.from('teams')
    .select('id').eq('access_token', token).maybeSingle();
  if (teamError) throw new Error('Could not load team');
  if (!team) return null;

  // Derive the team ID from the invite, never from the request body. Updating
  // just this pair prevents independent teammates' task saves overwriting.
  const { data, error } = await db.from('progress').update({ completed })
    .eq('team_id', team.id).eq('task_id', taskId)
    .select('task_id,completed').maybeSingle();
  if (error) throw new Error('Could not save task');
  return data ? { taskId: data.task_id as number, completed: data.completed as boolean } : null;
}
