-- Replace only the original seeded pair. Any custom names are left intact.
-- The setup RPC uses stable UUID order, matching the first/second UI cards.
do $$
begin
  if (select count(*) = 2 and bool_and(name in ('Team A', 'Team B'))
      from public.teams) then
    perform public.set_team_names('The Raccoon Cartel', 'Unsupervised Behaviour');
  end if;
end;
$$;
