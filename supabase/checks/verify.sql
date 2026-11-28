-- Run as the database owner after applying both migrations.
-- All test data, temporary grants, and updates are rolled back, even on error
-- when run with psql -X --set=ON_ERROR_STOP=1 --file=... . No tokens are printed.
begin;

do $$
begin
  if (select count(*) from public.teams) <> 2 then
    raise exception 'Expected exactly two teams';
  end if;
  if (select count(*) from public.tasks) <> 31
     or (select array_agg(sort_order order by sort_order) from public.tasks)
        <> array(select generate_series(1, 31))
     or not exists (select 1 from public.tasks
                    where sort_order = 31 and description = 'Bonus: Find a celebrity (minimum 100K followers)') then
    raise exception 'Expected 31 ordered tasks including the bonus';
  end if;
  if (select count(*) from public.progress) <> 62
     or exists (
       select 1 from public.teams cross join public.tasks
       left join public.progress on progress.team_id = teams.id and progress.task_id = tasks.id
       where progress.team_id is null
     ) then
    raise exception 'Expected one progress row per team/task pair';
  end if;
  raise notice 'PASS: 31 tasks, two teams, and all 62 progress rows';
end $$;

-- Explicit negative IDs avoid advancing the non-transactional identity sequence.
insert into public.tasks (id, description, sort_order) values
  (-1, 'Temporary verification task one', -1),
  (-2, 'Temporary verification task two', -2);
insert into public.progress (team_id, task_id)
select id, -1 from public.teams;
insert into public.progress (team_id, task_id)
select id, -2 from public.teams;

set local role service_role;
do $$
declare
  team_a uuid := (select id from public.teams order by id limit 1);
  team_b uuid := (select id from public.teams order by id limit 1 offset 1);
begin
  if exists (select 1 from public.progress where task_id < 0 and completed) then
    raise exception 'New progress must default to false';
  end if;
  if (select count(distinct access_token) from public.teams) <> 2 then
    raise exception 'Team tokens must be distinct';
  end if;

  update public.progress set completed = true where team_id = team_a and task_id = -1;
  -- Repeating the same intended value must remain safe.
  update public.progress set completed = true where team_id = team_a and task_id = -1;
  if not (select completed from public.progress where team_id = team_a and task_id = -1)
     or (select completed from public.progress where team_id = team_b and task_id = -1)
     or exists (select 1 from public.progress where task_id = -2 and completed) then
    raise exception 'A checkbox update affected another team or task';
  end if;
  update public.progress set completed = false where team_id = team_a and task_id = -1;
  if (select completed from public.progress where team_id = team_a and task_id = -1) then
    raise exception 'Unchecking did not persist';
  end if;
  raise notice 'PASS: server access, false defaults, check/uncheck, retries, and team/task isolation';
end $$;
reset role;

-- Constraint checks run as owner; gameplay cannot insert progress rows.
do $$
declare
  team_a uuid := (select id from public.teams order by id limit 1);
begin
  begin
    insert into public.progress (team_id, task_id) values (team_a, -1);
    raise exception 'Duplicate team/task pair was accepted';
  exception when unique_violation then null;
  end;
  begin
    insert into public.progress (team_id, task_id) values (team_a, -2147483648);
    raise exception 'Missing task was accepted';
  exception when foreign_key_violation then null;
  end;
  begin
    insert into public.progress (team_id, task_id) values ('00000000-0000-0000-0000-000000000000', -1);
    raise exception 'Missing team was accepted';
  exception when foreign_key_violation then null;
  end;
  begin
    update public.progress set completed = null where team_id = team_a and task_id = -1;
    raise exception 'Null completion was accepted';
  exception when not_null_violation then null;
  end;
  raise notice 'PASS: duplicate, foreign-key, and boolean constraints';
end $$;
reset role;

do $$
declare
  role_name text;
  table_name text;
  statement text;
begin
  foreach role_name in array array['anon', 'authenticated'] loop
    foreach table_name in array array['tasks', 'teams', 'progress'] loop
      if not (select relrowsecurity from pg_class
              where oid = format('public.%I', table_name)::regclass) then
        raise exception 'RLS is disabled on %', table_name;
      end if;
      foreach statement in array array[
        format('select * from public.%I', table_name),
        format('update public.%I set %I = %I', table_name,
          case table_name when 'progress' then 'completed' when 'teams' then 'name' else 'description' end,
          case table_name when 'progress' then 'completed' when 'teams' then 'name' else 'description' end),
        format('delete from public.%I where false', table_name)
      ] loop
        execute format('set local role %I', role_name);
        begin
          execute statement;
          raise exception 'Unexpected public access: % as %', statement, role_name;
        exception when insufficient_privilege then null;
        end;
        reset role;
      end loop;
      if has_table_privilege(role_name, format('public.%I', table_name), 'INSERT') then
        raise exception 'Unexpected public insert privilege: % as %', table_name, role_name;
      end if;
    end loop;
  end loop;
  raise notice 'PASS: public roles cannot read team tokens or read/write game data';
end $$;

-- Check RLS independently of table grants. These temporary grants are never
-- committed and cannot expose data to other sessions.
grant select, insert, update, delete on public.tasks, public.teams, public.progress
  to anon, authenticated;
do $$
declare
  role_name text;
  table_name text;
  row_count bigint;
begin
  foreach role_name in array array['anon', 'authenticated'] loop
    execute format('set local role %I', role_name);
    foreach table_name in array array['tasks', 'teams', 'progress'] loop
      execute format('select count(*) from public.%I', table_name) into row_count;
      if row_count <> 0 then raise exception 'RLS leaked rows from % to %', table_name, role_name; end if;
    end loop;
    update public.progress set completed = true;
    get diagnostics row_count = row_count;
    if row_count <> 0 then raise exception 'RLS allowed progress updates for %', role_name; end if;
    delete from public.progress;
    get diagnostics row_count = row_count;
    if row_count <> 0 then raise exception 'RLS allowed progress deletion for %', role_name; end if;
    begin
      insert into public.progress (team_id, task_id)
        values ('00000000-0000-0000-0000-000000000000', -1);
      raise exception 'RLS allowed progress insertion for %', role_name;
    exception when insufficient_privilege then null;
    end;
    reset role;
  end loop;
  raise notice 'PASS: RLS independently denies public reads and progress writes';
end $$;

delete from public.tasks where id = -1;
do $$
begin
  if exists (select 1 from public.progress where task_id = -1) then
    raise exception 'Deleting a task left orphan progress';
  end if;
  raise notice 'PASS: deleting a task cascades to its progress';
end $$;

rollback;
select 'PASS: verification rolled back; game data unchanged' as result;
