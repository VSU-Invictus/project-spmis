-- Enforce case-insensitive, whitespace-trimmed uniqueness of student_id_number
-- across both student_profiles (Admin CRUD) and pending student_registration
-- applications in approval_queue_items (Faculty registration).

create unique index if not exists student_profiles_student_id_number_normalized_uidx
  on public.student_profiles (lower(btrim(student_id_number)));

create unique index if not exists approval_queue_items_pending_student_id_uidx
  on public.approval_queue_items (lower(btrim(payload->>'student_id_number')))
  where type = 'student_registration' and status = 'pending';

create or replace function private.reject_duplicate_student_registration_id()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  normalized_id text;
begin
  if new.type = 'student_registration' and new.status = 'pending' then
    normalized_id := lower(btrim(coalesce(new.payload->>'student_id_number', '')));
    if normalized_id <> '' and exists (
      select 1
      from public.student_profiles
      where lower(btrim(student_id_number)) = normalized_id
    ) then
      raise exception using
        errcode = '23505',
        message = 'A student with this Student ID already exists.';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function private.reject_duplicate_student_registration_id() from public;

drop trigger if exists approval_queue_items_reject_duplicate_student_id on public.approval_queue_items;
create trigger approval_queue_items_reject_duplicate_student_id
  before insert or update of type, payload, status on public.approval_queue_items
  for each row execute function private.reject_duplicate_student_registration_id();
