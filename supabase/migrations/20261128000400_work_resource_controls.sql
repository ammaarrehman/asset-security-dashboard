begin;

-- Apply with Work writers quiesced. Keep the source rows stable through backfill and activation.
lock table public.organizations, public.follow_ups, public.work_ticket_notes, public.audit_log
  in share row exclusive mode;

create table private.work_limits (
  org_id uuid primary key references public.organizations(id) on delete cascade,
  org_burst integer not null check (org_burst > 0),
  org_per_minute integer not null check (org_per_minute > 0),
  actor_burst integer not null check (actor_burst > 0),
  actor_per_minute integer not null check (actor_per_minute > 0),
  active_ticket_limit bigint not null check (active_ticket_limit >= 0),
  retained_ticket_limit bigint not null check (retained_ticket_limit >= active_ticket_limit),
  org_note_limit bigint not null check (org_note_limit >= 0),
  ticket_note_limit bigint not null check (ticket_note_limit between 0 and org_note_limit),
  work_audit_limit bigint not null check (work_audit_limit >= 0),
  reason text not null check (btrim(reason) <> ''),
  expires_at timestamptz
);

create table private.work_limit_history (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.organizations(id) on delete cascade,
  changed_at timestamptz not null default clock_timestamp(),
  operator_name name not null default current_user,
  previous_settings jsonb,
  new_settings jsonb
);

create table private.work_usage (
  org_id uuid primary key references public.organizations(id) on delete cascade,
  active_tickets bigint not null default 0 check (active_tickets >= 0),
  retained_tickets bigint not null default 0 check (retained_tickets >= active_tickets),
  notes bigint not null default 0 check (notes >= 0),
  audit_rows bigint not null default 0 check (audit_rows >= 0),
  audit_reserved bigint not null default 0 check (audit_reserved >= 0)
);

create table private.work_ticket_usage (
  org_id uuid not null references public.organizations(id) on delete cascade,
  ticket_id uuid not null,
  notes bigint not null default 0 check (notes >= 0),
  primary key (org_id, ticket_id)
);

create table private.work_org_rate (
  org_id uuid primary key references public.organizations(id) on delete cascade,
  tokens numeric not null check (tokens >= 0),
  refilled_at timestamptz not null
);

create table private.work_actor_rate (
  org_id uuid not null references public.organizations(id) on delete cascade,
  actor_id uuid not null,
  tokens numeric not null check (tokens >= 0),
  refilled_at timestamptz not null,
  primary key (org_id, actor_id)
);

revoke all on private.work_limits, private.work_limit_history, private.work_usage, private.work_ticket_usage,
  private.work_org_rate, private.work_actor_rate from public, anon, authenticated, service_role;

create function private.record_work_limit_change() returns trigger
language plpgsql set search_path = '' as $$
declare
  target_org uuid := case when tg_op = 'DELETE' then old.org_id else new.org_id end;
begin
  if tg_op = 'UPDATE' and new.org_id <> old.org_id then
    raise exception 'Work limit organization is immutable';
  end if;
  perform 1 from public.organizations where id = target_org for update;
  if found then
    insert into private.work_limit_history (org_id, previous_settings, new_settings)
    values (target_org, case when tg_op <> 'INSERT' then to_jsonb(old) end,
      case when tg_op <> 'DELETE' then to_jsonb(new) end);
  end if;
  return null;
end;
$$;

create trigger work_limit_history after insert or update or delete on private.work_limits
for each row execute function private.record_work_limit_change();

create function private.init_work_usage() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into private.work_usage (org_id) values (new.id);
  return null;
end;
$$;

create trigger organizations_init_work_usage after insert on public.organizations
for each row execute function private.init_work_usage();

create function private.work_audit_obligations(ticket public.follow_ups) returns integer
language sql immutable set search_path = '' as $$
  select case when ticket.id is null then 0 else
    (ticket.status <> 'done')::integer + (ticket.assigned_to is not null)::integer
    + (ticket.asset_id is not null)::integer
    + (ticket.category is not null and ticket.archived_asset_id is null)::integer end
$$;

-- Accept only the fields whose changes discharge a specific obligation.
create function private.work_essential_update(prior public.follow_ups, next public.follow_ups, changes jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select changes <> '{}'::jsonb and changes - array_remove(array[
    case when prior.status <> 'done' and next.status = 'done' then 'status' end,
    case when prior.assigned_to is not null and next.assigned_to is null then 'assigned_to' end,
    case when prior.asset_id is not null and next.asset_id is null
      and next.archived_asset_id = prior.asset_id then 'asset_id' end,
    case when prior.asset_id is not null and next.asset_id is null
      and next.archived_asset_id = prior.asset_id then 'archived_asset_id' end
  ], null) = '{}'::jsonb
$$;

create function private.work_source_identities(p_org uuid)
returns table (ticket_id uuid, notes bigint) language sql stable set search_path = '' as $$
  select sources.ticket_id, sum(sources.notes)::bigint from (
    select t.id as ticket_id, 0::bigint as notes from public.follow_ups t where t.org_id = p_org
    union all
    select n.ticket_id, count(*) from public.work_ticket_notes n where n.org_id = p_org group by n.ticket_id
    union all
    select distinct a.entity_id, 0::bigint from public.audit_log a where a.org_id = p_org and a.entity_type = 'follow_ups'
  ) sources group by sources.ticket_id
$$;

-- Operator-only. Rebuild derived counts from the source rows without touching records or rate state.
create function private.reconcile_work_usage(p_org uuid) returns private.work_usage
language plpgsql set search_path = '' as $$
declare
  rebuilt private.work_usage;
begin
  perform 1 from public.organizations where id = p_org for update;
  if not found then raise exception 'Organization unavailable'; end if;
  delete from private.work_ticket_usage where org_id = p_org;
  insert into private.work_ticket_usage (org_id, ticket_id, notes)
    select p_org, s.ticket_id, s.notes from private.work_source_identities(p_org) s;
  insert into private.work_usage (org_id, active_tickets, retained_tickets, notes, audit_rows, audit_reserved)
  values (p_org,
    (select count(*) from public.follow_ups t where t.org_id = p_org and t.status <> 'done'),
    (select count(*) from private.work_ticket_usage t where t.org_id = p_org),
    (select coalesce(sum(t.notes), 0) from private.work_ticket_usage t where t.org_id = p_org),
    (select count(*) from public.audit_log a where a.org_id = p_org and a.entity_type = 'follow_ups'),
    (select coalesce(sum(private.work_audit_obligations(t)), 0) from public.follow_ups t where t.org_id = p_org))
  on conflict (org_id) do update set active_tickets = excluded.active_tickets, retained_tickets = excluded.retained_tickets,
    notes = excluded.notes, audit_rows = excluded.audit_rows, audit_reserved = excluded.audit_reserved
  returning * into rebuilt;
  return rebuilt;
end;
$$;

do $$
declare
  workspace uuid;
begin
  for workspace in select id from public.organizations order by id loop
    perform private.reconcile_work_usage(workspace);
  end loop;
end;
$$;

create function private.work_capacity_error(p_limit text) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception 'Work capacity unavailable' using errcode = 'PT409', detail = p_limit;
end;
$$;

create function private.require_work_limits(p_org uuid) returns private.work_limits
language plpgsql set search_path = '' as $$
declare
  limits private.work_limits;
begin
  select * into limits from private.work_limits where org_id = p_org
    and (expires_at is null or expires_at > clock_timestamp());
  if not found then perform private.work_capacity_error('work_configuration_required'); end if;
  return limits;
end;
$$;

create function private.refill_work_rate(p_tokens numeric, p_then timestamptz, p_now timestamptz, p_ceiling integer, p_per_minute integer)
returns numeric language sql immutable set search_path = '' as $$
  select case when p_tokens is null then p_ceiling
    else least(p_ceiling, p_tokens + greatest(0, extract(epoch from p_now - p_then)) * p_per_minute / 60) end
$$;

-- RPCs take the established live role + organization lock before charging in organization/actor order.
create function private.charge_work_rate(p_org uuid, p_amount integer) returns void
language plpgsql set search_path = '' as $$
declare
  limits private.work_limits := private.require_work_limits(p_org);
  org_rate private.work_org_rate;
  actor_rate private.work_actor_rate;
  actor uuid := auth.uid();
  charged_at timestamptz := clock_timestamp();
  org_tokens numeric;
  actor_tokens numeric;
begin
  select * into org_rate from private.work_org_rate where org_id = p_org;
  select * into actor_rate from private.work_actor_rate where org_id = p_org and actor_id = actor;
  org_tokens := private.refill_work_rate(org_rate.tokens, org_rate.refilled_at, charged_at, limits.org_burst, limits.org_per_minute);
  actor_tokens := private.refill_work_rate(actor_rate.tokens, actor_rate.refilled_at, charged_at, limits.actor_burst, limits.actor_per_minute);
  if least(org_tokens, actor_tokens) < p_amount then
    raise exception 'Work request rate exceeded' using errcode = 'PT429';
  end if;
  insert into private.work_org_rate (org_id, tokens, refilled_at)
    values (p_org, org_tokens - p_amount, greatest(charged_at, org_rate.refilled_at))
    on conflict (org_id) do update set tokens = excluded.tokens, refilled_at = excluded.refilled_at;
  insert into private.work_actor_rate (org_id, actor_id, tokens, refilled_at)
    values (p_org, actor, actor_tokens - p_amount, greatest(charged_at, actor_rate.refilled_at))
    on conflict (org_id, actor_id) do update set tokens = excluded.tokens, refilled_at = excluded.refilled_at;
end;
$$;

-- Called by the Work audit writer using the same redacted diff it will insert.
create function private.account_work_ticket(p_org uuid, p_id uuid, prior public.follow_ups, next public.follow_ups, changes jsonb)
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
    if retained_delta > 0 and usage.retained_tickets + retained_delta > limits.retained_ticket_limit then
      perform private.work_capacity_error('retained_ticket_limit');
    end if;
    if (audit_delta > 0 or reserve_delta > 0)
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

create function private.account_work_note() returns trigger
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
  if per_ticket >= limits.ticket_note_limit then perform private.work_capacity_error('ticket_note_limit'); end if;
  if total >= limits.org_note_limit then perform private.work_capacity_error('org_note_limit'); end if;
  update private.work_ticket_usage set notes = notes + 1 where org_id = new.org_id and ticket_id = new.ticket_id;
  update private.work_usage set notes = notes + 1 where org_id = new.org_id;
  return null;
end;
$$;

create trigger work_note_account after insert on public.work_ticket_notes
for each row execute function private.account_work_note();

create or replace function private.audit_change() returns trigger
language plpgsql set search_path = '' as $$
declare
  before_row jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) else '{}'::jsonb end;
  after_row jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) else '{}'::jsonb end;
  target_row jsonb := case when tg_op = 'DELETE' then before_row else after_row end;
  target_org uuid := coalesce(target_row->>'org_id', target_row->>'id')::uuid;
  target_id uuid := coalesce(target_row->>'id', target_row->>'user_id')::uuid;
  details jsonb;
  target_label text;
  performed_by uuid := auth.uid();
begin
  if not exists (select 1 from public.organizations where id = target_org) then return null; end if;
  details := private.audit_details(tg_table_name, before_row, after_row);
  if tg_table_name = 'follow_ups' then
    perform private.account_work_ticket(target_org, target_id,
      jsonb_populate_record(null::public.follow_ups, before_row),
      jsonb_populate_record(null::public.follow_ups, after_row), details);
  end if;
  if details = '{}'::jsonb then return null; end if;
  target_label := case tg_table_name
    when 'follow_ups' then coalesce(
      (select name from public.assets where org_id = target_org and id = (target_row->>'asset_id')::uuid),
      (select name from public.archived_devices where org_id = target_org and id = coalesce(target_row->>'archived_asset_id', target_row->>'asset_id')::uuid))
    when 'memberships' then (select display_name from public.profiles where user_id = target_id)
    else target_row->>'name' end;
  insert into public.audit_log(org_id, actor_id, actor_label, action, entity_type, entity_id, entity_label, changes)
    values (target_org, performed_by, (select display_name from public.profiles where user_id = performed_by),
      case when tg_table_name = 'assets' and tg_op = 'DELETE' then 'archive' else lower(tg_op) end,
      tg_table_name, target_id, target_label, details);
  return null;
end;
$$;

create or replace function public.create_work_ticket(p_org uuid, p_fields jsonb, p_asset uuid default null,
  p_finding public.finding_category default null)
returns public.follow_ups language plpgsql security definer set search_path = '' as $$
declare
  caller_role public.member_role;
  target public.assets;
  draft public.follow_ups;
  review_window integer;
  saved public.follow_ups;
  allowed text[] := array['title', 'description', 'work_category', 'priority', 'note'];
begin
  caller_role := private.require_role(p_org, array['admin','worker']::public.member_role[], true);
  if caller_role = 'admin' then allowed := allowed || array['assigned_to', 'due_on']; end if;
  if p_finding is not null and (caller_role <> 'admin' or p_asset is null) then
    raise exception 'Finding link is unavailable' using errcode = '42501';
  end if;
  if p_asset is not null then
    select * into target from public.assets where org_id = p_org and id = p_asset;
    if not found then raise exception 'Device is unavailable' using errcode = '42501'; end if;
  end if;
  if p_finding is not null then
    select review_window_days into review_window from public.organizations where id = p_org;
    if not exists (select 1 from private.device_findings(target, (clock_timestamp() at time zone 'UTC')::date, review_window)
      where category = p_finding) then
      raise exception 'The finding is no longer active' using errcode = '23514';
    end if;
  end if;
  draft := jsonb_populate_record(null::public.follow_ups, private.checked_fields(p_fields, allowed));
  -- Request, ticket, audit row, and any normalized optional note.
  perform private.charge_work_rate(p_org, 3 + case when draft.note <> '' then 1 else 0 end);
  insert into public.follow_ups(org_id, asset_id, category, title, description, work_category, priority, assigned_to, due_on)
    values (p_org, p_asset, p_finding, coalesce(draft.title, ''),
      coalesce(draft.description, ''), coalesce(draft.work_category, 'security'), coalesce(draft.priority, 'normal'),
      draft.assigned_to, draft.due_on) returning * into saved;
  perform private.append_work_note(p_org, saved.id, draft.note);
  return saved;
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
  if coalesce(draft.note, '') <> '' or not private.work_essential_update(current_task, draft, changes) then
    perform private.charge_work_rate(p_org, 1 + (changes <> '{}'::jsonb)::integer +
      case when draft.note <> '' then 1 else 0 end);
  end if;
  update public.follow_ups set status = draft.status, assigned_to = draft.assigned_to, due_on = draft.due_on,
    title = draft.title, description = draft.description, priority = draft.priority, work_category = draft.work_category, asset_id = draft.asset_id
    where org_id = p_org and id = p_id returning * into saved;
  perform private.append_work_note(p_org, p_id, draft.note);
  return saved;
end;
$$;

revoke execute on function private.reconcile_work_usage(uuid), private.work_source_identities(uuid),
  private.require_work_limits(uuid), private.charge_work_rate(uuid, integer), private.account_work_note(),
  private.account_work_ticket(uuid, uuid, public.follow_ups, public.follow_ups, jsonb), private.record_work_limit_change(),
  private.init_work_usage(), private.work_capacity_error(text), private.work_audit_obligations(public.follow_ups),
  private.work_essential_update(public.follow_ups, public.follow_ups, jsonb),
  private.refill_work_rate(numeric, timestamptz, timestamptz, integer, integer)
from public, anon, authenticated, service_role;

commit;
