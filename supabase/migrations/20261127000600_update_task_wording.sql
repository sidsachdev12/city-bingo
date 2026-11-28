-- Edit task text in place so saved completion state and task IDs are retained.
update public.tasks
set description = 'Find a stranger wearing a single layer of clothes outdoors'
where sort_order = 28;

update public.tasks
set description = replace(description, 'Find someone', 'Find a stranger')
where description like '%Find someone%';
