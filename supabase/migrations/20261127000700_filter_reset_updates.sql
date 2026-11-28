-- Keep the full-game reset compatible with API sessions that require filtered
-- UPDATE statements. Already-false rows need no write; both teams are reset.
create or replace function public.reset_game()
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform public.set_team_names('The Raccoon Cartel', 'Unsupervised Behaviour');
  update public.progress
  set completed = false
  where completed = true;
end;
$$;

revoke all on function public.reset_game() from public, anon, authenticated;
grant execute on function public.reset_game() to service_role;
