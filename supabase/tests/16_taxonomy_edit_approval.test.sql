begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(5);

set local role authenticated;
set local request.jwt.claim.sub = '30000000-0000-4000-8000-000000000001';
select lives_ok(
  $$insert into public.approval_queue_items (type, payload)
    values ('department_proposal', '{"department_id":"10000000-0000-4000-8000-000000000001","name":"Example Computing Updated"}')$$,
  'faculty may submit a department edit proposal'
);
select lives_ok(
  $$insert into public.approval_queue_items (type, payload)
    values ('department_proposal', '{"department_id":"10000000-0000-4000-8000-000000000002","name":"Example Mathematics"}')$$,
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
select throws_ok(
  $$select * from public.decide_applications_transaction(
      '30000000-0000-4000-8000-000000000004',
      jsonb_build_object('decision', 'approve', 'application_ids', jsonb_build_array((
        select id::text from public.approval_queue_items
        where type = 'department_proposal' and payload->>'name' = 'Example Mathematics'
        limit 1
      )))
    )$$,
  '23505', null,
  'department edit approval rejects a duplicate name without completing the decision'
);

select * from finish();
rollback;
