-- Exercises reset inside a transaction that is always rolled back. No actual
-- game progress, names, tasks, or invite tokens are changed by this check.
begin;
create temporary table reset_teams_before as select id, access_token from public.teams;
create temporary table reset_tasks_before as select * from public.tasks;
create temporary table reset_progress_keys as select team_id, task_id from public.progress;

set local role service_role;
do $$
begin
  perform public.set_team_names('Custom Reset Crew One', 'Custom Reset Crew Two');
  -- Make sure both teams, including the bonus, have progress to clear.
  update public.progress set completed = true;
  perform public.reset_game();
  if exists (select 1 from public.progress where completed) then
    raise exception 'Reset left completed challenges';
  end if;
  if (select array_agg(name order by id) from public.teams)
      <> array['The Raccoon Cartel', 'Unsupervised Behaviour'] then
    raise exception 'Reset did not restore both default names';
  end if;
  -- Retrying an acknowledged reset leaves a clean game clean.
  perform public.reset_game();
  if exists (select 1 from public.progress where completed) then
    raise exception 'Repeated reset changed completion state';
  end if;
  raise notice 'PASS: full-game reset clears both teams and restores default names';
end $$;
reset role;

do $$
declare
  role_name text;
begin
  if exists (
    (select id, access_token from public.teams except select * from reset_teams_before)
    union all
    (select * from reset_teams_before except select id, access_token from public.teams)
  ) or exists (
    (select * from public.tasks except select * from reset_tasks_before)
    union all
    (select * from reset_tasks_before except select * from public.tasks)
  ) or exists (
    (select team_id, task_id from public.progress except select * from reset_progress_keys)
    union all
    (select * from reset_progress_keys except select team_id, task_id from public.progress)
  ) then
    raise exception 'Reset changed identities, invite tokens, task content, or progress rows';
  end if;
  foreach role_name in array array['anon', 'authenticated'] loop
    execute format('set local role %I', role_name);
    begin
      perform public.reset_game();
      raise exception 'Public role could directly execute game reset';
    exception when insufficient_privilege then null;
    end;
    reset role;
  end loop;
  raise notice 'PASS: reset preserves invites/tasks and denies direct public execution';
end $$;
rollback;
select 'PASS: reset verification rolled back; game data unchanged' as result;
