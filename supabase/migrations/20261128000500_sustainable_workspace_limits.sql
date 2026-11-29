begin;

-- Keep evidence stable while enabling accounting for existing organizations.
lock table public.organizations, public.follow_ups, public.work_ticket_notes,
  public.audit_log, public.finding_events in share row exclusive mode;

alter table private.work_limits
  add column paused boolean not null default false,
  add column enforce_retained_limits boolean not null default false,
  add column org_daily_units integer not null default 1200 check (org_daily_units > 0),
  add column actor_daily_units integer not null default 300 check (actor_daily_units > 0),
  add column active_per_creator integer not null default 40 check (active_per_creator > 0),
  add column ticket_reopens_per_day integer not null default 4 check (ticket_reopens_per_day > 0),
  add column ticket_transitions_per_day integer not null default 12 check (ticket_transitions_per_day > 0),
  add column org_registrations_per_day integer not null default 1500 check (org_registrations_per_day > 0),
  add column actor_registrations_per_day integer not null default 1000 check (actor_registrations_per_day > 0),
  add column other_audit_warning bigint not null default 30000 check (other_audit_warning > 0),
  add column finding_event_warning bigint not null default 50000 check (finding_event_warning > 0);

create table private.work_limit_increases (
  org_id uuid primary key references private.work_limits(org_id) on delete cascade,
  expires_at timestamptz not null check (isfinite(expires_at)),
  reason text not null check (btrim(reason) <> ''),
  org_burst integer check (org_burst > 0),
  org_per_minute integer check (org_per_minute > 0),
  actor_burst integer check (actor_burst > 0),
  actor_per_minute integer check (actor_per_minute > 0),
  active_ticket_limit bigint check (active_ticket_limit >= 0),
  active_per_creator integer check (active_per_creator > 0),
  org_daily_units integer check (org_daily_units > 0),
  actor_daily_units integer check (actor_daily_units > 0),
  org_registrations_per_day integer check (org_registrations_per_day > 0),
  actor_registrations_per_day integer check (actor_registrations_per_day > 0),
  retained_ticket_limit bigint check (retained_ticket_limit >= 0),
  org_note_limit bigint check (org_note_limit >= 0),
  ticket_note_limit bigint check (ticket_note_limit >= 0),
  work_audit_limit bigint check (work_audit_limit >= 0)
);

create trigger work_increase_history after insert or update or delete on private.work_limit_increases
for each row execute function private.record_work_limit_change();

create temporary table prior_work_increases on commit drop as
  select * from private.work_limits where expires_at > statement_timestamp() and isfinite(expires_at);

-- Recover an earlier permanent policy where the change ledger can establish one.
-- Without a known base, keep the old row and its values paused for operator review.
update private.work_limits as base
set (org_burst, org_per_minute, actor_burst, actor_per_minute, active_ticket_limit,
     retained_ticket_limit, org_note_limit, ticket_note_limit, work_audit_limit, reason, paused, expires_at) =
    (select coalesce(prior.org_burst, base.org_burst), coalesce(prior.org_per_minute, base.org_per_minute),
      coalesce(prior.actor_burst, base.actor_burst), coalesce(prior.actor_per_minute, base.actor_per_minute),
      coalesce(prior.active_ticket_limit, base.active_ticket_limit), coalesce(prior.retained_ticket_limit, base.retained_ticket_limit),
      coalesce(prior.org_note_limit, base.org_note_limit), coalesce(prior.ticket_note_limit, base.ticket_note_limit),
      coalesce(prior.work_audit_limit, base.work_audit_limit), coalesce(prior.reason, base.reason),
      prior.org_id is null, null::timestamptz
     from (select 1) anchor
     left join lateral (
       select restored.* from private.work_limit_history h
       cross join lateral jsonb_populate_record(null::private.work_limits,
         case when h.new_settings = 'null'::jsonb then null else h.new_settings end) restored
       where h.org_id = base.org_id and restored.org_id = base.org_id and restored.expires_at is null
       order by h.id desc limit 1
     ) prior on true)
where base.expires_at is not null;

insert into private.work_limit_increases (org_id, expires_at, reason, org_burst, org_per_minute, actor_burst, actor_per_minute,
  active_ticket_limit, retained_ticket_limit, org_note_limit, ticket_note_limit, work_audit_limit)
select prior.org_id, prior.expires_at, prior.reason, prior.org_burst, prior.org_per_minute, prior.actor_burst, prior.actor_per_minute,
  prior.active_ticket_limit, prior.retained_ticket_limit, prior.org_note_limit, prior.ticket_note_limit, prior.work_audit_limit
from prior_work_increases prior join private.work_limits base using (org_id) where not base.paused;

-- Retain the old schema field for migration tooling and archived probe inputs.
alter table private.work_limits add constraint work_base_is_permanent check (expires_at is null);
alter table private.work_limits drop constraint work_limits_check;
alter table private.work_limits add constraint work_retained_threshold_nonnegative check (retained_ticket_limit >= 0);

alter table private.work_org_rate
  add column budget_day date,
  add column daily_units bigint not null default 0 check (daily_units >= 0),
  add column registrations bigint not null default 0 check (registrations >= 0);
alter table private.work_actor_rate
  add column budget_day date,
  add column daily_units bigint not null default 0 check (daily_units >= 0),
  add column registrations bigint not null default 0 check (registrations >= 0);

create table private.work_ticket_day (
  ticket_id uuid primary key references public.follow_ups(id) on delete cascade,
  budget_day date not null,
  transitions integer not null check (transitions >= 0),
  reopens integer not null check (reopens between 0 and transitions)
);
create index follow_ups_active_creator_idx on public.follow_ups (org_id, created_by)
  where status <> 'done' and created_by is not null;

create table private.workspace_evidence_usage (
  org_id uuid primary key references public.organizations(id) on delete cascade,
  other_audit_rows bigint not null default 0 check (other_audit_rows >= 0),
  finding_events bigint not null default 0 check (finding_events >= 0)
);

revoke all on private.work_limit_increases, private.work_ticket_day, private.workspace_evidence_usage
  from public, anon, authenticated, service_role;

create function private.effective_work_limits(p_org uuid, p_at timestamptz) returns private.work_limits
language plpgsql stable set search_path = '' as $$
declare
  limits private.work_limits;
  adjustment private.work_limit_increases;
begin
  select * into limits from private.work_limits where org_id = p_org;
  if not found then return null; end if;
  select * into adjustment from private.work_limit_increases where org_id = p_org and expires_at > p_at;
  if found then
    limits.org_burst := greatest(limits.org_burst, adjustment.org_burst);
    limits.org_per_minute := greatest(limits.org_per_minute, adjustment.org_per_minute);
    limits.actor_burst := greatest(limits.actor_burst, adjustment.actor_burst);
    limits.actor_per_minute := greatest(limits.actor_per_minute, adjustment.actor_per_minute);
    limits.active_ticket_limit := greatest(limits.active_ticket_limit, adjustment.active_ticket_limit);
    limits.active_per_creator := greatest(limits.active_per_creator, adjustment.active_per_creator);
    limits.org_daily_units := greatest(limits.org_daily_units, adjustment.org_daily_units);
    limits.actor_daily_units := greatest(limits.actor_daily_units, adjustment.actor_daily_units);
    limits.org_registrations_per_day := greatest(limits.org_registrations_per_day, adjustment.org_registrations_per_day);
    limits.actor_registrations_per_day := greatest(limits.actor_registrations_per_day, adjustment.actor_registrations_per_day);
    limits.retained_ticket_limit := greatest(limits.retained_ticket_limit, adjustment.retained_ticket_limit);
    limits.org_note_limit := greatest(limits.org_note_limit, adjustment.org_note_limit);
    limits.ticket_note_limit := greatest(limits.ticket_note_limit, adjustment.ticket_note_limit);
    limits.work_audit_limit := greatest(limits.work_audit_limit, adjustment.work_audit_limit);
  end if;
  return limits;
end;
$$;

create or replace function private.require_work_limits(p_org uuid) returns private.work_limits
language plpgsql set search_path = '' as $$
declare
  limits private.work_limits := private.effective_work_limits(p_org, clock_timestamp());
begin
  if limits.org_id is null then perform private.work_capacity_error('work_configuration_required'); end if;
  if limits.paused then perform private.work_capacity_error('workspace_writes_paused'); end if;
  return limits;
end;
$$;

-- Every caller has already checked its role and taken the organization lock.
-- The minute bucket and UTC-day budgets share rows and commit only with the mutation.
create function private.charge_workspace_rate(p_org uuid, p_amount integer, p_daily integer, p_registrations integer default 0)
returns void language plpgsql set search_path = '' as $$
declare
  limits private.work_limits := private.require_work_limits(p_org);
  org_rate private.work_org_rate;
  actor_rate private.work_actor_rate;
  actor uuid := auth.uid();
  charged_at timestamptz := clock_timestamp();
  utc_day date := (statement_timestamp() at time zone 'UTC')::date;
  org_tokens numeric;
  actor_tokens numeric;
  org_units bigint;
  actor_units bigint;
  org_registrations bigint;
  actor_registrations bigint;
begin
  select * into org_rate from private.work_org_rate where org_id = p_org;
  select * into actor_rate from private.work_actor_rate where org_id = p_org and actor_id = actor;
  org_units := p_daily + case when org_rate.budget_day = utc_day then org_rate.daily_units else 0 end;
  actor_units := p_daily + case when actor_rate.budget_day = utc_day then actor_rate.daily_units else 0 end;
  org_registrations := p_registrations + case when org_rate.budget_day = utc_day then org_rate.registrations else 0 end;
  actor_registrations := p_registrations + case when actor_rate.budget_day = utc_day then actor_rate.registrations else 0 end;
  if org_units > limits.org_daily_units or actor_units > limits.actor_daily_units then
    raise exception 'Daily change budget exhausted' using errcode = 'PT429', detail = 'daily_changes';
  end if;
  if p_registrations > 0 and (org_registrations > limits.org_registrations_per_day
    or actor_registrations > limits.actor_registrations_per_day) then
    raise exception 'Daily device registration budget exhausted' using errcode = 'PT429', detail = 'daily_registrations';
  end if;
  org_tokens := private.refill_work_rate(org_rate.tokens, org_rate.refilled_at, charged_at, limits.org_burst, limits.org_per_minute);
  actor_tokens := private.refill_work_rate(actor_rate.tokens, actor_rate.refilled_at, charged_at, limits.actor_burst, limits.actor_per_minute);
  if least(org_tokens, actor_tokens) < p_amount then
    raise exception 'Workspace request rate exceeded' using errcode = 'PT429';
  end if;
  insert into private.work_org_rate (org_id, tokens, refilled_at, budget_day, daily_units, registrations)
    values (p_org, org_tokens - p_amount, greatest(charged_at, org_rate.refilled_at), utc_day, org_units, org_registrations)
    on conflict (org_id) do update set tokens = excluded.tokens, refilled_at = excluded.refilled_at,
      budget_day = excluded.budget_day, daily_units = excluded.daily_units, registrations = excluded.registrations;
  insert into private.work_actor_rate (org_id, actor_id, tokens, refilled_at, budget_day, daily_units, registrations)
    values (p_org, actor, actor_tokens - p_amount, greatest(charged_at, actor_rate.refilled_at), utc_day, actor_units, actor_registrations)
    on conflict (org_id, actor_id) do update set tokens = excluded.tokens, refilled_at = excluded.refilled_at,
      budget_day = excluded.budget_day, daily_units = excluded.daily_units, registrations = excluded.registrations;
end;
$$;

create or replace function private.charge_work_rate(p_org uuid, p_amount integer) returns void
language sql set search_path = '' as $$
  select private.charge_workspace_rate(p_org, p_amount, p_amount)
$$;

create function private.charge_ticket_transition(p_org uuid, p_ticket uuid, p_reopening boolean)
returns void language plpgsql set search_path = '' as $$
declare
  limits private.work_limits := private.require_work_limits(p_org);
  utc_day date := (statement_timestamp() at time zone 'UTC')::date;
  charged private.work_ticket_day;
begin
  insert into private.work_ticket_day as prior (ticket_id, budget_day, transitions, reopens)
    values (p_ticket, utc_day, 1, p_reopening::integer)
    on conflict (ticket_id) do update set budget_day = utc_day,
      transitions = 1 + case when prior.budget_day = utc_day then prior.transitions else 0 end,
      reopens = p_reopening::integer + case when prior.budget_day = utc_day then prior.reopens else 0 end
    returning * into charged;
  if charged.reopens > limits.ticket_reopens_per_day or charged.transitions > limits.ticket_transitions_per_day then
    raise exception 'Daily ticket status budget exhausted' using errcode = 'PT429',
      detail = 'daily_ticket_transitions';
  end if;
end;
$$;

create or replace function private.account_work_ticket(p_org uuid, p_id uuid, prior public.follow_ups, next public.follow_ups, changes jsonb)
returns void language plpgsql set search_path = '' as $$
declare
  limits private.work_limits;
  usage private.work_usage;
  active_delta integer := coalesce((next.status <> 'done')::integer, 0) - coalesce((prior.status <> 'done')::integer, 0);
  retained_delta integer := 0;
  reserve_delta integer := private.work_audit_obligations(next) - private.work_audit_obligations(prior);
  audit_delta integer := (changes <> '{}'::jsonb)::integer;
  essential boolean := case when next.id is null then prior.category is not null and prior.archived_asset_id is null
    else private.work_essential_update(prior, next, changes) end;
begin
  -- A checked RPC already owns this lock. This also covers internal trigger writes and operator maintenance.
  perform 1 from public.organizations where id = p_org for update;
  if not found then return; end if;
  select * into strict usage from private.work_usage where org_id = p_org;
  if prior.id is null then
    insert into private.work_ticket_usage (org_id, ticket_id) values (p_org, p_id) on conflict do nothing;
    get diagnostics retained_delta = row_count;
  end if;
  if not essential or reserve_delta >= 0 then
    limits := private.require_work_limits(p_org);
    if active_delta > 0 and usage.active_tickets + active_delta > limits.active_ticket_limit then
      perform private.work_capacity_error('active_ticket_limit');
    end if;
    if active_delta > 0 and next.created_by is not null and (
      select count(*) from public.follow_ups t where t.org_id = p_org
        and t.created_by = next.created_by and t.status <> 'done'
    ) > limits.active_per_creator then
      perform private.work_capacity_error('creator_active_limit');
    end if;
    if limits.enforce_retained_limits and retained_delta > 0 and usage.retained_tickets + retained_delta > limits.retained_ticket_limit then
      perform private.work_capacity_error('retained_ticket_limit');
    end if;
    if limits.enforce_retained_limits and (audit_delta > 0 or reserve_delta > 0)
      and usage.audit_rows + usage.audit_reserved + audit_delta + reserve_delta > limits.work_audit_limit then
      perform private.work_capacity_error('work_audit_limit');
    end if;
  end if;
  if active_delta <> 0 or retained_delta <> 0 or audit_delta <> 0 or reserve_delta <> 0 then
    update private.work_usage set active_tickets = active_tickets + active_delta,
      retained_tickets = retained_tickets + retained_delta, audit_rows = audit_rows + audit_delta,
      audit_reserved = audit_reserved + reserve_delta where org_id = p_org;
  end if;
end;
$$;

create or replace function private.account_work_note() returns trigger
language plpgsql set search_path = '' as $$
declare
  limits private.work_limits;
  total bigint;
  per_ticket bigint;
begin
  perform 1 from public.organizations where id = new.org_id for update;
  limits := private.require_work_limits(new.org_id);
  select notes into strict total from private.work_usage where org_id = new.org_id;
  select notes into strict per_ticket from private.work_ticket_usage
    where org_id = new.org_id and ticket_id = new.ticket_id;
  if limits.enforce_retained_limits and per_ticket >= limits.ticket_note_limit then perform private.work_capacity_error('ticket_note_limit'); end if;
  if limits.enforce_retained_limits and total >= limits.org_note_limit then perform private.work_capacity_error('org_note_limit'); end if;
  update private.work_ticket_usage set notes = notes + 1 where org_id = new.org_id and ticket_id = new.ticket_id;
  update private.work_usage set notes = notes + 1 where org_id = new.org_id;
  return null;
end;
$$;

create or replace function public.update_follow_up(p_org uuid, p_id uuid, p_expected_version bigint, p_patch jsonb)
returns public.follow_ups language plpgsql security definer set search_path = '' as $$
declare
  caller_role public.member_role;
  current_task public.follow_ups;
  draft public.follow_ups;
  saved public.follow_ups;
  allowed text[] := array['status', 'note'];
  changes jsonb;
begin
  caller_role := private.require_role(p_org, array['admin','worker']::public.member_role[], true);
  select * into current_task from public.follow_ups where org_id = p_org and id = p_id;
  if not found or (caller_role = 'worker' and current_task.assigned_to is distinct from auth.uid()) then
    raise exception 'Work ticket is unavailable' using errcode = '42501';
  end if;
  if current_task.version is distinct from p_expected_version then
    raise exception 'Work ticket version conflict' using errcode = '40001';
  end if;
  if caller_role = 'admin' then
    allowed := allowed || array['assigned_to', 'due_on', 'title', 'description', 'priority'];
    if current_task.category is null then
      allowed := allowed || array['work_category'];
      if current_task.archived_asset_id is null then allowed := allowed || array['asset_id']; end if;
    end if;
  end if;
  draft := jsonb_populate_record(current_task, private.checked_fields(p_patch, allowed));
  if draft.asset_id is distinct from current_task.asset_id and draft.asset_id is not null
    and not exists (select 1 from public.assets where (org_id, id) = (p_org, draft.asset_id)) then
    raise exception 'Device is unavailable' using errcode = '42501';
  end if;
  changes := private.audit_details('follow_ups', to_jsonb(current_task), to_jsonb(draft) - 'note' || jsonb_build_object('note', current_task.note));
  if draft.status is distinct from current_task.status and draft.status <> 'done' then
    perform private.charge_ticket_transition(p_org, p_id, current_task.status = 'done');
  end if;
  if coalesce(draft.note, '') <> '' or not private.work_essential_update(current_task, draft, changes) then
    perform private.charge_work_rate(p_org, 1 + (changes <> '{}'::jsonb)::integer +
      case when draft.note <> '' then 1 else 0 end +
      case when current_task.status = 'done' and draft.status <> 'done' then 1 else 0 end);
  end if;
  update public.follow_ups set status = draft.status, assigned_to = draft.assigned_to, due_on = draft.due_on,
    title = draft.title, description = draft.description, priority = draft.priority, work_category = draft.work_category, asset_id = draft.asset_id
    where org_id = p_org and id = p_id returning * into saved;
  perform private.append_work_note(p_org, p_id, draft.note);
  return saved;
end;
$$;

create or replace function private.write_new_assets(p_org uuid, p_records jsonb, p_source text) returns setof public.assets
language plpgsql set search_path = '' as $$
declare
  input jsonb;
  draft public.assets;
  fields jsonb;
  observed date;
  total integer;
  registrations integer;
begin
  perform private.require_role(p_org, array['admin']::public.member_role[], true);
  if jsonb_typeof(p_records) is distinct from 'array' then
    raise exception 'An array of devices is required' using errcode = '22023';
  end if;
  select count(*) into total from public.assets where org_id = p_org;
  registrations := jsonb_array_length(p_records);
  if total + registrations > 1000 then
    raise exception 'Inventory may contain at most 1,000 devices' using errcode = '23514';
  end if;
  -- Charge the whole batch before writing. One transaction still validates and inserts every device.
  perform private.charge_workspace_rate(p_org, greatest(1, (registrations + 24) / 25),
    greatest(1, (registrations + 24) / 25), registrations);
  for input in select value from jsonb_array_elements(p_records) loop
    fields := private.checked_fields(input,
      array['name', 'type', 'os', 'owner', 'asset_tag', 'endpoint', 'patch', 'backup', 'reviewed', 'notes', 'assigned_to']
      || case when p_source = 'manual' then array['observed_on'] else array[]::text[] end);
    observed := private.control_observation_date(fields);
    draft := jsonb_populate_record(null::public.assets, fields);
    if observed is not null and not coalesce(
      draft.endpoint <> 'Unknown' or draft.patch <> 'Unknown' or draft.backup <> 'Unknown', false) then
      raise exception 'Observation date requires a recorded control' using errcode = '23514';
    end if;
    return query insert into public.assets(org_id, name, type, os, owner, asset_tag, endpoint, patch, backup, reviewed, notes, assigned_to, provenance)
      values (p_org, draft.name, draft.type, coalesce(draft.os, ''), coalesce(draft.owner, ''), coalesce(draft.asset_tag, ''),
        coalesce(draft.endpoint, 'Unknown'), coalesce(draft.patch, 'Unknown'), coalesce(draft.backup, 'Unknown'),
        draft.reviewed, coalesce(draft.notes, ''), draft.assigned_to,
        private.record_device_provenance(draft, null::public.assets, p_source, observed)) returning *;
  end loop;
end;
$$;

create or replace function public.update_asset(p_org uuid, p_id uuid, p_expected_version bigint, p_patch jsonb)
returns public.assets language plpgsql security definer set search_path = '' as $$
declare
  caller_role public.member_role;
  current_asset public.assets;
  draft public.assets;
  fields jsonb;
  observed date;
  allowed text[] := array['endpoint', 'patch', 'backup', 'reviewed', 'notes', 'observed_on'];
begin
  caller_role := private.require_role(p_org, array['admin','worker']::public.member_role[], true);
  select * into current_asset from public.assets where org_id = p_org and id = p_id;
  if not found or (caller_role = 'worker' and current_asset.assigned_to is distinct from auth.uid()) then
    raise exception 'Device is unavailable' using errcode = '42501';
  end if;
  if current_asset.version is distinct from p_expected_version then
    raise exception 'Device version conflict' using errcode = '40001';
  end if;
  if caller_role = 'admin' then allowed := allowed || array['name', 'type', 'os', 'owner', 'asset_tag', 'assigned_to']; end if;
  fields := private.checked_fields(p_patch, allowed);
  observed := private.control_observation_date(fields);
  draft := jsonb_populate_record(current_asset, fields);
  if observed is not null and not (
    (draft.endpoint <> 'Unknown' and draft.endpoint <> current_asset.endpoint)
    or (draft.patch <> 'Unknown' and draft.patch <> current_asset.patch)
    or (draft.backup <> 'Unknown' and draft.backup <> current_asset.backup)
  ) then
    raise exception 'Observation date requires a changed control' using errcode = '23514';
  end if;
  -- A pure assignment clear remains available for recovery. A regular edit can emit
  -- one audit row plus a transition for each of the four finding categories.
  if not (current_asset.assigned_to is not null and draft.assigned_to is null
    and to_jsonb(draft) - 'assigned_to' = to_jsonb(current_asset) - 'assigned_to') then
    perform private.charge_workspace_rate(p_org, 2, 6);
  end if;
  update public.assets set name = draft.name, type = draft.type, os = draft.os, owner = draft.owner, asset_tag = draft.asset_tag,
    endpoint = draft.endpoint, patch = draft.patch, backup = draft.backup, reviewed = draft.reviewed,
    notes = draft.notes, assigned_to = draft.assigned_to,
    provenance = private.record_device_provenance(draft, current_asset, 'manual', observed)
    where org_id = p_org and id = p_id returning * into draft;
  return draft;
end;
$$;

create or replace function public.change_device_custody(
  p_org uuid, p_asset uuid, p_action public.device_custody_status,
  p_expected_id bigint default null, p_expected_status public.device_custody_status default null,
  p_on date default null, p_holder_name text default null, p_holder_kind public.device_holder_kind default null,
  p_note text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  caller_role public.member_role;
  actor uuid := auth.uid();
  target public.assets;
  prior public.device_custody;
  prior_status public.device_custody_status;
begin
  caller_role := private.require_role(p_org, array['admin', 'worker']::public.member_role[], true);
  select * into target from public.assets where org_id = p_org and id = p_asset;
  if not found or (caller_role = 'worker' and (p_action = 'issued' or target.assigned_to is distinct from actor)) then
    raise exception 'Device custody is unavailable' using errcode = '42501';
  end if;

  select * into prior from public.device_custody
    where org_id = p_org and asset_id = p_asset order by id desc limit 1;
  prior_status := private.custody_status(prior);
  if prior.id is distinct from p_expected_id or prior_status is distinct from p_expected_status then
    raise exception 'Device custody changed' using errcode = '40001';
  end if;

  if p_action is null or
    (p_action = 'issued' and prior_status in ('issued', 'return_requested')) or
    (p_action = 'return_requested' and prior_status is distinct from 'issued') or
    (p_action = 'returned' and (prior_status is null or prior_status = 'returned')) then
    raise exception 'Invalid custody transition' using errcode = '23514';
  end if;
  if (p_action <> 'issued' and num_nonnulls(p_holder_name, p_holder_kind, p_note) <> 0)
    or (p_action = 'return_requested' and p_on is not null) then
    raise exception 'Fields are outside this custody action' using errcode = '22023';
  end if;
  if p_action in ('issued', 'returned') and
    (p_on is null or p_on < coalesce(prior.returned_on, prior.handed_off_on, date '0001-01-01')
      or p_on > (clock_timestamp() at time zone 'UTC')::date) then
    raise exception 'Custody date is outside the allowed range' using errcode = 'P4202';
  end if;

  case p_action
    when 'issued' then
      if nullif(private.trim_text(p_holder_name), '') is null or p_holder_kind is null
        or p_holder_name ~ '[\x01-\x1f\x7f]' or p_note ~ '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]' then
        raise exception 'Enter a recipient and valid handoff details' using errcode = '22023';
      end if;
      -- Return and return requests can discharge an existing issue after exhaustion.
      perform private.charge_workspace_rate(p_org, 2, 4);
      insert into public.device_custody (org_id, asset_id, holder_name, holder_kind, handed_off_on, handoff_note, issued_by)
        values (p_org, p_asset, private.trim_text(p_holder_name), p_holder_kind, p_on,
          coalesce(private.trim_text(p_note), ''), actor);
    when 'return_requested' then
      update public.device_custody set return_requested_at = clock_timestamp(), return_requested_by = actor where id = prior.id;
    when 'returned' then
      update public.device_custody set returned_on = p_on, returned_at = clock_timestamp(), returned_by = actor where id = prior.id;
  end case;

  insert into public.audit_log (org_id, actor_id, actor_label, action, entity_type, entity_id, entity_label, changes)
    values (p_org, actor, (select display_name from public.profiles where user_id = actor), p_action::text,
      'device_custody', p_asset, target.name,
      case when p_on is null then '{}'::jsonb else jsonb_build_object('custody_date', jsonb_build_object('to', p_on)) end);
end;
$$;

create or replace function public.create_invitation(p_org uuid, p_email text, p_role public.member_role)
returns table (invitation_id uuid, token text) language plpgsql security definer set search_path = '' as $$
declare
  email_address text := lower(btrim(p_email));
begin
  perform private.require_role(p_org, array['admin']::public.member_role[], true);
  if exists (
    select 1 from public.memberships m join auth.users u on u.id = m.user_id
    where m.org_id = p_org and lower(btrim(u.email)) = email_address
  ) then
    raise exception 'This person is already a member of this organization. Manage their access in Members.'
      using errcode = 'P4202';
  end if;
  perform private.charge_workspace_rate(p_org, 3, 4);
  return query select * from private.issue_invitation(p_org, email_address, p_role);
end;
$$;

create or replace function public.update_organization(p_org uuid, p_name text, p_review_window integer)
returns public.organizations language plpgsql security definer set search_path = '' as $$
declare
  updated public.organizations;
  current_window integer;
begin
  perform private.require_role(p_org, array['admin']::public.member_role[], true);
  select review_window_days into current_window from public.organizations where id = p_org;
  if p_review_window is not null and p_review_window <> current_window then
    -- Give a bulk policy change a substantial daily cost. Refetches and renames cost less.
    perform private.charge_workspace_rate(p_org, 12, 120);
  else
    perform private.charge_workspace_rate(p_org, 1, 2);
  end if;
  update public.organizations set name = coalesce(p_name, name), review_window_days = coalesce(p_review_window, review_window_days),
    updated_at = clock_timestamp() where id = p_org returning * into updated;
  if p_review_window is not null and p_review_window <> current_window then perform private.sync_org_findings(p_org); end if;
  return updated;
end;
$$;

create or replace function public.refresh_findings(p_org uuid) returns integer
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_role(p_org, array['admin']::public.member_role[], true);
  perform private.charge_workspace_rate(p_org, 10, 20);
  return private.sync_org_findings(p_org);
end;
$$;

create or replace function public.change_member_role(p_org uuid, p_user uuid, p_role public.member_role) returns void
language plpgsql security definer set search_path = '' as $$
declare
  prior_role public.member_role;
begin
  perform private.require_role(p_org, array['admin']::public.member_role[], true);
  if p_user is not distinct from auth.uid() then
    raise exception 'You cannot change your own role' using errcode = '42501';
  end if;
  select role into prior_role from public.memberships where org_id = p_org and user_id = p_user;
  if not found then raise exception 'Member is unavailable' using errcode = '42501'; end if;
  -- Every promotion spends budget. Demotion stays available to contain abuse.
  if p_role < prior_role then perform private.charge_workspace_rate(p_org, 2, 4); end if;
  if p_role = 'viewer' then
    update public.assets set assigned_to = null where org_id = p_org and assigned_to = p_user;
    update public.follow_ups set assigned_to = null where org_id = p_org and assigned_to = p_user;
  end if;
  update public.memberships set role = p_role where org_id = p_org and user_id = p_user;
end;
$$;

-- After restore, rebuild the two independent evidence totals without modifying evidence.
create function private.reconcile_workspace_evidence(p_org uuid) returns void
language plpgsql set search_path = '' as $$
begin
  perform 1 from public.organizations where id = p_org for update;
  if not found then raise exception 'Organization unavailable'; end if;
  insert into private.workspace_evidence_usage (org_id, other_audit_rows, finding_events)
    values (p_org,
      (select count(*) from public.audit_log where org_id = p_org and entity_type <> 'follow_ups'),
      (select count(*) from public.finding_events where org_id = p_org))
    on conflict (org_id) do update set other_audit_rows = excluded.other_audit_rows,
      finding_events = excluded.finding_events;
end;
$$;

do $$
declare workspace uuid;
begin
  for workspace in select id from public.organizations order by id loop
    perform private.reconcile_workspace_evidence(workspace);
  end loop;
end;
$$;

-- Track actual rows for customer, operator and scheduled writes. Evidence is append-only
-- except on organization erasure, which cascades to the totals.
create function private.count_workspace_evidence() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'audit_log' then
    insert into private.workspace_evidence_usage as usage (org_id, other_audit_rows)
      select org_id, count(*) from inserted where entity_type <> 'follow_ups' group by org_id order by org_id
      on conflict (org_id) do update set other_audit_rows = usage.other_audit_rows + excluded.other_audit_rows;
  else
    insert into private.workspace_evidence_usage as usage (org_id, finding_events)
      select org_id, count(*) from inserted group by org_id order by org_id
      on conflict (org_id) do update set finding_events = usage.finding_events + excluded.finding_events;
  end if;
  return null;
end;
$$;

create trigger workspace_audit_count after insert on public.audit_log
  referencing new table as inserted for each statement execute function private.count_workspace_evidence();
create trigger workspace_findings_count after insert on public.finding_events
  referencing new table as inserted for each statement execute function private.count_workspace_evidence();

-- Expose one snapshot to live Admins only. Retained thresholds are evidence warnings
-- unless the operator has explicitly enabled the existing Work storage guard.
create function public.workspace_capacity(p_org uuid)
returns table (metric text, used bigint, maximum bigint, enforced boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  limits private.work_limits;
  work private.work_usage;
  evidence private.workspace_evidence_usage;
  daily private.work_org_rate;
begin
  perform private.require_role(p_org, array['admin']::public.member_role[]);
  limits := private.effective_work_limits(p_org, statement_timestamp());
  select * into work from private.work_usage where org_id = p_org;
  select * into evidence from private.workspace_evidence_usage where org_id = p_org;
  select * into daily from private.work_org_rate where org_id = p_org
    and budget_day = (statement_timestamp() at time zone 'UTC')::date;
  return query values
    ('active_tickets'::text, work.active_tickets, limits.active_ticket_limit, true),
    ('daily_changes', coalesce(daily.daily_units, 0), limits.org_daily_units::bigint, true),
    ('daily_registrations', coalesce(daily.registrations, 0), limits.org_registrations_per_day::bigint, true),
    ('retained_tickets', work.retained_tickets, limits.retained_ticket_limit, limits.enforce_retained_limits),
    ('notes', work.notes, limits.org_note_limit, limits.enforce_retained_limits),
    ('work_history', work.audit_rows + work.audit_reserved, limits.work_audit_limit, limits.enforce_retained_limits),
    ('other_history', coalesce(evidence.other_audit_rows, 0), limits.other_audit_warning, false),
    ('finding_history', coalesce(evidence.finding_events, 0), limits.finding_event_warning, false),
    ('configuration', case when limits.paused then 1 else 0 end::bigint,
      case when limits.org_id is not null then 1 end::bigint, true);
end;
$$;

revoke execute on function private.effective_work_limits(uuid, timestamptz),
  private.charge_workspace_rate(uuid, integer, integer, integer), private.charge_ticket_transition(uuid, uuid, boolean),
  private.reconcile_workspace_evidence(uuid), private.count_workspace_evidence(), public.workspace_capacity(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.workspace_capacity(uuid) to authenticated;

commit;
