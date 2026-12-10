-- Actor UUIDs are historical identifiers. Keep the audit entry and its actor ID
-- intact when the corresponding profile is deleted.
alter table public.audit_log_entries
  drop constraint audit_log_entries_actor_id_fkey;
