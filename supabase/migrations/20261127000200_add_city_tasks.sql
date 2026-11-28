-- The supplied 30 regular tasks and one bonus task, in their original order.
insert into public.tasks (sort_order, description) values
  (1, 'Find a personalised number plate'),
  (2, 'Find a car older than you'),
  (3, 'Find a shop with a ridiculous name'),
  (4, 'Find someone with the same birthday as you'),
  (5, 'Win rock-paper-scissors against three strangers'),
  (6, 'Find someone who speaks four languages'),
  (7, 'Find someone taller than 6''5"'),
  (8, 'Recreate a famous movie scene in public'),
  (9, 'Perform a synchronised dance in public'),
  (10, 'Get a stranger to rate your outfit'),
  (11, 'Get a free food sample'),
  (12, 'Land three consecutive bottle flips'),
  (13, 'Teach a stranger a new skill'),
  (14, 'Find a location featured in a movie'),
  (15, 'Find an animal that isn''t a dog, cat or bird'),
  (16, 'Trade a small object for something more valuable with consent'),
  (17, 'Take a photo with a Toronto streetcar in the background'),
  (18, 'Find three different languages on signs within the same block.'),
  (19, 'Find someone who has lived in Toronto for over 20 years and ask them for one underrated Toronto recommendation.'),
  (20, 'Find a building that looks like it belongs in another country.'),
  (21, 'Take a photo that represents the phrase "Toronto is expensive."'),
  (22, 'Recreate the iconic TORONTO sign photo, but you are the letters'),
  (23, 'Take a photo that looks like you''re in Europe.'),
  (24, 'Find a mural'),
  (25, 'Find someone wearing maple leafs jersey'),
  (26, 'Touch a body of water'),
  (27, 'Incorporate the CN tower in a creative touristy photo'),
  (28, 'Find someone who is not wearing regular clothes'),
  (29, 'Ask 3 questions to the guy preaching in dundas square (or anywhere)'),
  (30, 'Exchange an article of clothing with someone (no accessories)'),
  (31, 'Bonus: Find a celebrity (minimum 100K followers)');

insert into public.progress (team_id, task_id)
select teams.id, tasks.id
from public.teams cross join public.tasks;
