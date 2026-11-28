import 'server-only';
import { createClient } from '@supabase/supabase-js';

export type Team = { id: string; name: string; accessToken: string };
export class ConfigurationError extends Error {}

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

export async function getTeam(token: string) {
  const db = database();
  const { data, error } = await db.from('teams').select('id,name')
    .eq('access_token', token).maybeSingle();
  if (error) throw new Error('Could not load team');
  if (!data) return null;
  const { count, error: taskError } = await db.from('tasks')
    .select('id', { count: 'exact', head: true });
  if (taskError || count === null) throw new Error('Could not load task count');
  return { name: data.name as string, taskCount: count };
}
