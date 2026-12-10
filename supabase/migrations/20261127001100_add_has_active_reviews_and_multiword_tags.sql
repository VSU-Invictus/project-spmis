alter table public.tags drop constraint if exists tags_tag_check;
alter table public.tags add constraint tags_tag_check
  check (char_length(tag) between 1 and 50 and tag = lower(tag) and tag ~ '^[^[:space:]]+( [^[:space:]]+)*$');

alter type public.student_search_result add attribute has_active_reviews boolean;

create or replace function public.search_students(
  query text default null, program_id uuid default null, owner_id uuid default null,
  owner_department_id uuid default null, tag text default null
)
returns setof public.student_search_result
language sql stable security invoker set search_path = ''
as $$
  select s.id, s.student_id_number, s.first_name, s.last_name, s.middle_name,
         s.program_id, s.registration_source, s.created_at, s.updated_at,
         p.name, coalesce(matches.tags, '{}'::text[]), (matches.student_id is not null)
  from public.student_profiles s
  join public.programs p on p.id = s.program_id
  left join private.search_active_review_matches($1, $3, $4, $5) matches on matches.student_id = s.id
  where ($2 is null or s.program_id = $2)
    and (($3 is null and $4 is null and $5 is null) or matches.student_id is not null)
    and ($1 is null
      or strpos(lower(concat_ws(' ', s.first_name, s.middle_name, s.last_name)), lower($1)) > 0
      or strpos(lower(s.student_id_number), lower($1)) > 0
      or matches.text_matches)
$$;
