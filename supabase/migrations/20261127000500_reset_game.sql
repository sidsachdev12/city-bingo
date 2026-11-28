-- One explicit fresh-game operation. Names and both teams' checkmarks reset in
-- the same transaction; team identities, invite tokens, and tasks are retained.
create function public.reset_game()
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform public.set_team_names('The Raccoon Cartel', 'Unsupervised Behaviour');
  update public.progress set completed = false;
end;
$$;

revoke all on function public.reset_game() from public, anon, authenticated;
grant execute on function public.reset_game() to service_role;
