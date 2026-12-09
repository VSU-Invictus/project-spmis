-- Enforce cross-table student_id_number uniqueness in the reverse direction:
-- prevent Admin direct inserts or updates on public.student_profiles from
-- colliding with an existing pending student_registration application.
-- Approvals via decide_applications_transaction insert with
-- registration_source = 'faculty_applied' (unwritable by authenticated clients
-- due to column-level grants) and immediately transition the matching queue
-- item to 'approved' in the same transaction.

create or replace function private.reject_roster_student_id_conflicting_with_pending_registration()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  normalized_id text;
begin
  if tg_op = 'INSERT' and new.registration_source = 'faculty_applied' then
    return new;
  end if;

  normalized_id := lower(btrim(coalesce(new.student_id_number, '')));
  if normalized_id <> '' and exists (
    select 1
    from public.approval_queue_items
    where type = 'student_registration'
      and status = 'pending'
      and lower(btrim(payload->>'student_id_number')) = normalized_id
  ) then
    raise exception using
      errcode = '23505',
      message = 'A pending registration application for this Student ID already exists.';
  end if;

  return new;
end;
$$;

revoke all on function private.reject_roster_student_id_conflicting_with_pending_registration() from public;

drop trigger if exists student_profiles_reject_pending_registration_student_id on public.student_profiles;
create trigger student_profiles_reject_pending_registration_student_id
  before insert or update of student_id_number on public.student_profiles
  for each row execute function private.reject_roster_student_id_conflicting_with_pending_registration();
