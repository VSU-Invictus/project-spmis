begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(15);

-- 1. Admin direct create rejects case/whitespace variants of an existing student_id_number
set local role authenticated;
set local request.jwt.claim.sub = '30000000-0000-4000-8000-000000000004';
select throws_ok(
  $$insert into public.student_profiles (student_id_number, first_name, last_name, program_id)
    values (' test-001 ', 'Duplicate', 'Case', '20000000-0000-4000-8000-000000000001')$$,
  '23505',
  null,
  'admin cannot create a student with a case/whitespace-duplicate student_id_number'
);

-- 2. Admin direct update cannot change a student_id_number to match another student (case-insensitive)
select throws_ok(
  $$update public.student_profiles
    set student_id_number = 'test-001'
    where id = '40000000-0000-4000-8000-000000000002'$$,
  '23505',
  null,
  'admin cannot update a student_id_number to duplicate another student'
);

-- 3. Active faculty cannot submit a student_registration for an already-existing student_id_number
set local request.jwt.claim.sub = '30000000-0000-4000-8000-000000000001';
select throws_ok(
  $$insert into public.approval_queue_items (type, payload)
    values ('student_registration', '{"student_id_number":" test-001 ","first_name":"Dup","last_name":"Student","program_id":"20000000-0000-4000-8000-000000000001"}')$$,
  '23505',
  'A student with this Student ID already exists.',
  'faculty registration rejects student_id_number that already exists in student_profiles'
);

-- 4. Active faculty cannot submit a second pending student_registration with the same student_id_number
select throws_ok(
  $$insert into public.approval_queue_items (type, payload)
    values ('student_registration', '{"student_id_number":"test-003","first_name":"Dup","last_name":"Pending","program_id":"20000000-0000-4000-8000-000000000001"}')$$,
  '23505',
  null,
  'faculty registration rejects duplicate pending student_id_number'
);

-- 5. Active faculty can submit a unique new student_registration
select lives_ok(
  $$insert into public.approval_queue_items (type, payload)
    values ('student_registration', '{"student_id_number":"TEST-UNIQUE-999","first_name":"Fresh","last_name":"Applicant","program_id":"20000000-0000-4000-8000-000000000001"}')$$,
  'faculty can submit a unique student_registration'
);

-- 6. Rejecting a pending application frees its student_id_number for re-submission
reset role;
update public.approval_queue_items
  set status = 'rejected',
      decided_by = '30000000-0000-4000-8000-000000000004',
      decided_at = now(),
      decision_reason = 'Needs correction'
  where type = 'student_registration'
    and status = 'pending'
    and lower(btrim(payload->>'student_id_number')) = 'test-unique-999';

set local role authenticated;
set local request.jwt.claim.sub = '30000000-0000-4000-8000-000000000001';
select lives_ok(
  $$insert into public.approval_queue_items (type, payload)
    values ('student_registration', '{"student_id_number":"TEST-UNIQUE-999","first_name":"Fresh","last_name":"Applicant","program_id":"20000000-0000-4000-8000-000000000001"}')$$,
  'rejected student_registration frees student_id_number for re-submission'
);

-- 10. Pending registration insert acquires the shared transaction-scoped advisory lock
reset role;
select is(
  (select count(*) from pg_catalog.pg_locks
   where locktype = 'advisory'
     and pid = pg_catalog.pg_backend_pid()
     and classid = (pg_catalog.hashtext('spmis_student_id_number') & 2147483647)::oid
     and objid = (pg_catalog.hashtext('test-unique-999') & 2147483647)::oid
     and granted),
  1::bigint,
  'pending student_registration acquires the shared student_id advisory xact lock'
);

-- 7. Admin direct create cannot insert a student_id_number that matches a pending student_registration
set local role authenticated;
set local request.jwt.claim.sub = '30000000-0000-4000-8000-000000000004';
select throws_ok(
  $$insert into public.student_profiles (student_id_number, first_name, last_name, program_id)
    values (' test-003 ', 'Conflict', 'Pending', '20000000-0000-4000-8000-000000000001')$$,
  '23505',
  'A pending registration application for this Student ID already exists.',
  'admin cannot directly create a student whose student_id_number matches a pending student_registration'
);

-- 8. Admin direct update cannot change a student_id_number to match a pending student_registration
select throws_ok(
  $$update public.student_profiles
    set student_id_number = 'test-003'
    where id = '40000000-0000-4000-8000-000000000002'$$,
  '23505',
  'A pending registration application for this Student ID already exists.',
  'admin cannot update a student_id_number to match a pending student_registration'
);

-- 9. Approving a pending student_registration via decide_applications_transaction still succeeds
reset role;
set local request.jwt.claim.sub = '';
set local role service_role;
select lives_ok(
  $$select * from public.decide_applications_transaction(
      '30000000-0000-4000-8000-000000000004',
      jsonb_build_object(
        'application_ids',
        jsonb_build_array((
          select id::text from public.approval_queue_items
          where type = 'student_registration'
            and status = 'pending'
            and lower(btrim(payload->>'student_id_number')) = 'test-003'
          limit 1
        )),
        'decision', 'approve'
      )
    )$$,
  'approving a pending student_registration succeeds cleanly without tripping the reverse trigger'
);

-- 11. Roster insert acquires the exact same shared advisory lock key
set local role authenticated;
set local request.jwt.claim.sub = '30000000-0000-4000-8000-000000000004';
insert into public.student_profiles (student_id_number, first_name, last_name, program_id)
  values ('TEST-LOCK-888', 'Lock', 'Check', '20000000-0000-4000-8000-000000000001');
reset role;
select is(
  (select count(*) from pg_catalog.pg_locks
   where locktype = 'advisory'
     and pid = pg_catalog.pg_backend_pid()
     and classid = (pg_catalog.hashtext('spmis_student_id_number') & 2147483647)::oid
     and objid = (pg_catalog.hashtext('test-lock-888') & 2147483647)::oid
     and granted),
  1::bigint,
  'student_profiles insert acquires the same shared student_id advisory xact lock'
);

-- 12. An edit may retain its target student's current ID, but not another student's ID.
set local role authenticated;
set local request.jwt.claim.sub = '30000000-0000-4000-8000-000000000001';
select lives_ok(
  $$insert into public.approval_queue_items (type, payload)
    values ('student_registration', '{"student_id":"40000000-0000-4000-8000-000000000001","student_id_number":"TEST-001","first_name":"Updated","last_name":"Student","program_id":"20000000-0000-4000-8000-000000000001"}')$$,
  'student edit may retain its own student ID'
);
select throws_ok(
  $$insert into public.approval_queue_items (type, payload)
    values ('student_registration', '{"student_id":"40000000-0000-4000-8000-000000000001","student_id_number":"TEST-002","first_name":"Collision","last_name":"Student","program_id":"20000000-0000-4000-8000-000000000001"}')$$,
  '23505', 'A student with this Student ID already exists.',
  'student edit cannot take another student ID'
);

-- 13. Approval updates the targeted profile instead of inserting a second student.
reset role;
set local request.jwt.claim.sub = '';
set local role service_role;
select lives_ok(
  $$select * from public.decide_applications_transaction(
      '30000000-0000-4000-8000-000000000004',
      jsonb_build_object('decision', 'approve', 'application_ids', jsonb_build_array((
        select id::text from public.approval_queue_items
        where type = 'student_registration' and status = 'pending'
          and payload->>'student_id' = '40000000-0000-4000-8000-000000000001'
        limit 1
      )))
    )$$,
  'student edit approval updates the existing profile'
);
select is(
  (select first_name || ':' || student_id_number from public.student_profiles where id = '40000000-0000-4000-8000-000000000001'),
  'Updated:TEST-001',
  'student edit approval preserves the ID and applies proposed profile data'
);

select * from finish();
rollback;
