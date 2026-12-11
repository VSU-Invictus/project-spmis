begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(10);

set local role authenticated;
set local request.jwt.claim.sub = '30000000-0000-4000-8000-000000000001';
select lives_ok(
  $$insert into public.approval_queue_items (type, payload)
    values ('department_proposal', '{"department_id":"10000000-0000-4000-8000-000000000001","name":"Example Computing Updated"}')$$,
  'faculty may submit a department edit proposal'
);
select lives_ok(
  $$insert into public.approval_queue_items (type, payload)
    values ('department_proposal', '{"department_id":"10000000-0000-4000-8000-000000000002","name":"Example Computing Updated"}')$$,
  'faculty may submit a department edit proposal with a duplicate target name'
);

reset role;
set local request.jwt.claim.sub = '';
set local role service_role;
select lives_ok(
  $$select * from public.decide_applications_transaction(
      '30000000-0000-4000-8000-000000000004',
      jsonb_build_object('decision', 'approve', 'application_ids', jsonb_build_array((
        select id::text from public.approval_queue_items
        where type = 'department_proposal' and payload->>'name' = 'Example Computing Updated'
        limit 1
      )))
    )$$,
  'approving a department edit updates the existing department'
);
select is(
  (select name from public.departments where id = '10000000-0000-4000-8000-000000000001'),
  'Example Computing Updated',
  'department edit approval preserves the target department ID'
);
select is(
  (select count(*) from public.audit_log_entries a
    join public.approval_queue_items q on q.id = a.entity_id
    where q.type = 'department_proposal'
      and q.payload->>'name' = 'Example Computing Updated'
      and a.action = 'application.approve'
      and a.actor_id = '30000000-0000-4000-8000-000000000004'
      and a.actor_role = 'admin'),
  1::bigint,
  'department edit approval records an attributed admin decision audit entry'
);
select throws_ok(
  $$select * from public.decide_applications_transaction(
      '30000000-0000-4000-8000-000000000004',
      jsonb_build_object('decision', 'approve', 'application_ids', jsonb_build_array((
        select id::text from public.approval_queue_items
        where type = 'department_proposal' and status = 'pending'
          and payload->>'department_id' = '10000000-0000-4000-8000-000000000002'
        limit 1
      )))
    )$$,
  '23505', null,
  'department edit approval rejects a duplicate name without completing the decision'
);

reset role;
set local request.jwt.claim.sub = '30000000-0000-4000-8000-000000000001';
select lives_ok(
  $$insert into public.approval_queue_items (type, payload) values
    ('department_proposal', '{"department_id":"10000000-0000-4000-8000-000000000002","name":"Rejected Department Name"}'),
    ('student_registration', '{"student_id":"40000000-0000-4000-8000-000000000001","student_id_number":"TEST-EDIT-REJECT","first_name":"Rejected","last_name":"Student","program_id":"20000000-0000-4000-8000-000000000001"}')$$,
  'faculty may submit student and department edit proposals for rejection'
);

reset role;
set local request.jwt.claim.sub = '';
set local role service_role;
select lives_ok(
  $$select * from public.decide_applications_transaction(
      '30000000-0000-4000-8000-000000000004',
      jsonb_build_object(
        'decision', 'reject',
        'reason', 'Supporting documentation is required.',
        'application_ids', (select jsonb_agg(id::text) from public.approval_queue_items
          where status = 'pending' and (
            payload->>'name' = 'Rejected Department Name'
            or payload->>'student_id' = '40000000-0000-4000-8000-000000000001'
          ))
      )
    )$$,
  'rejecting student and department edit applications succeeds'
);
select is(
  (select name from public.departments where id = '10000000-0000-4000-8000-000000000002'),
  'Example Mathematics',
  'rejected department edit leaves the department unchanged'
);
select is(
  (select first_name || ':' || student_id_number from public.student_profiles where id = '40000000-0000-4000-8000-000000000001'),
  'Example:TEST-001',
  'rejected student edit leaves the student profile unchanged'
);

select * from finish();
rollback;
