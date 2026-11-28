-- Run as owner. Renames and test grants never persist.
begin;
create temporary table team_setup_before as select * from public.teams;
create temporary table team_progress_before as select * from public.progress;

set local role service_role;
do $$
declare
  invalid_names text[];
begin
  perform public.set_team_names('Raccoon Patrol', 'Streetcar Squad');
  if (select array_agg(name order by id) from public.teams)
      <> array['Raccoon Patrol', 'Streetcar Squad'] then
    raise exception 'Team names did not save in stable team order';
  end if;
  perform public.set_team_names('Streetcar Squad', 'Raccoon Patrol');
  if (select array_agg(name order by id) from public.teams)
      <> array['Streetcar Squad', 'Raccoon Patrol'] then
    raise exception 'Swapping names failed';
  end if;
  perform public.set_team_names(' Streetcar Squad ', ' Raccoon Patrol ');

  foreach invalid_names slice 1 in array array[
    array['', 'Valid'], array['Valid', '   '],
    array['Same', 'Same'], array[repeat('x', 41), 'Valid'],
    array['Valid', repeat('x', 41)], array[null, 'Valid']
  ] loop
    begin
      perform public.set_team_names(invalid_names[1], invalid_names[2]);
      raise exception 'Invalid names were accepted';
    exception when invalid_parameter_value then null;
    end;
    if (select array_agg(name order by id) from public.teams)
        <> array['Streetcar Squad', 'Raccoon Patrol'] then
      raise exception 'Rejected rename partially changed team names';
    end if;
  end loop;

  begin
    insert into public.progress (team_id, task_id)
      select id, -2147483648 from public.teams limit 1;
    raise exception 'Gameplay role could insert progress';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.teams set access_token = gen_random_uuid();
    raise exception 'Gameplay role could change team tokens';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS: atomic naming, swaps, validation, and limited server privileges';
end $$;
reset role;

do $$
declare
  role_name text;
begin
  if exists (
    select id, access_token from public.teams except select id, access_token from team_setup_before
  ) or exists (
    (select * from public.progress except select * from team_progress_before)
    union all
    (select * from team_progress_before except select * from public.progress)
  ) then
    raise exception 'Renaming changed team identity, tokens, or progress';
  end if;
  foreach role_name in array array['anon', 'authenticated'] loop
    execute format('set local role %I', role_name);
    begin
      perform public.set_team_names('Public One', 'Public Two');
      raise exception 'Public role could execute team setup';
    exception when insufficient_privilege then null;
    end;
    reset role;
  end loop;
  raise notice 'PASS: invites and progress unchanged; public RPC execution denied';
end $$;
rollback;
select 'PASS: team setup verification rolled back; game data unchanged' as result;
