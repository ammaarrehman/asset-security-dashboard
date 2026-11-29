begin;

-- Use the pilot defaults for future policy rows. Existing operator values remain authoritative.
alter table private.work_limits
  alter column org_registrations_per_day set default 300,
  alter column actor_registrations_per_day set default 100;

-- Supersedes the finding count in the original function's inline comment.
comment on function public.update_asset(uuid, uuid, bigint, jsonb) is
  'A discretionary edit costs two minute-bucket units and six daily units and can emit one audit row and up to five finding transitions.';

commit;
