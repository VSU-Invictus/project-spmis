alter table public.approval_queue_items
  drop constraint approval_queue_items_submitted_by_fkey;

alter table public.approval_queue_items
  add constraint approval_queue_items_submitted_by_fkey
  foreign key (submitted_by)
  references public.faculty_profiles (id)
  on delete set null;
