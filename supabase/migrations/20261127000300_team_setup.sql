-- Gameplay only updates the 62 progress rows seeded by earlier migrations.
revoke insert on table public.progress from service_role;

-- The setup form can rename existing teams, preserving IDs, invite tokens, and
-- progress. A deferrable unique constraint permits swapping names atomically.
alter table public.teams drop constraint teams_name_key;
alter table public.teams add constraint teams_name_key
  unique (name) deferrable initially immediate;
alter table public.teams add constraint teams_name_length
  check (char_length(name) <= 40);
grant update (name) on table public.teams to service_role;

create function public.set_team_names(first_name text, second_name text)
returns setof public.teams
language plpgsql
security invoker
set search_path = ''
as $$
declare
  team_ids uuid[];
begin
  first_name := btrim(first_name);
  second_name := btrim(second_name);
  if first_name is null or second_name is null
     or first_name = '' or second_name = ''
     or char_length(first_name) > 40 or char_length(second_name) > 40
     or first_name = second_name then
    raise exception 'Choose two different team names, each 1 to 40 characters'
      using errcode = '22023';
  end if;

  -- Stable ordering keeps each input associated with the same team after a
  -- rename, regardless of how the new names sort alphabetically.
  select array_agg(id order by id) into team_ids from public.teams;
  if cardinality(team_ids) is distinct from 2 then
    raise exception 'Expected exactly two existing teams';
  end if;

  update public.teams
  set name = case id when team_ids[1] then first_name else second_name end
  where id = any(team_ids);

  return query select * from public.teams order by id;
end;
$$;

revoke all on function public.set_team_names(text, text)
  from public, anon, authenticated;
grant execute on function public.set_team_names(text, text) to service_role;
