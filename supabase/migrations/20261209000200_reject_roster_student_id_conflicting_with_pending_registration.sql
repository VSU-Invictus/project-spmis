-- Enforce bidirectional cross-table student_id_number uniqueness with
-- transaction-scoped advisory locking so simultaneous writes to
-- public.student_profiles and public.approval_queue_items for the same
-- normalized student_id_number serialize cleanly under READ COMMITTED.
--
-- Approvals via decide_applications_transaction insert into student_profiles
-- with registration_source = 'faculty_applied' (unwritable by authenticated
-- clients due to column-level grants), acquire the same advisory lock, and
-- immediately transition the matching queue item to 'approved' in the same
-- transaction.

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
    if normalized_id <> '' then
      perform pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtext('spmis_student_id_number') & 2147483647,
        pg_catalog.hashtext(normalized_id) & 2147483647
      );
      if exists (
        select 1
        from public.student_profiles
        where lower(btrim(student_id_number)) = normalized_id
      ) then
        raise exception using
          errcode = '23505',
          message = 'A student with this Student ID already exists.';
      end if;
    end if;
  end if;

  return new;
end;
$$;

revoke all on function private.reject_duplicate_student_registration_id() from public;

create or replace function private.reject_roster_student_id_conflicting_with_pending_registration()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  normalized_id text;
begin
  normalized_id := lower(btrim(coalesce(new.student_id_number, '')));
  if normalized_id <> '' then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtext('spmis_student_id_number') & 2147483647,
      pg_catalog.hashtext(normalized_id) & 2147483647
    );
  end if;

  if tg_op = 'INSERT' and new.registration_source = 'faculty_applied' then
    return new;
  end if;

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
