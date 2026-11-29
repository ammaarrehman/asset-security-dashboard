-- Existing devices and CSVs start without an inventory tag or a custody record.
alter table public.assets add column asset_tag public.line100 not null default '';

create or replace function private.checked_fields(p_input jsonb, p_allowed text[]) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  item record;
  normalized jsonb := '{}'::jsonb;
begin
  if jsonb_typeof(p_input) is distinct from 'object' or p_input = '{}'::jsonb then
    raise exception 'Record fields must be a non-empty object' using errcode = '22023';
  end if;
  for item in select * from jsonb_each(p_input) loop
    if not (item.key = any(p_allowed)) then
      raise exception 'Record field is outside the allowed update scope' using errcode = '42501';
    end if;
    if item.key in ('assigned_to', 'reviewed', 'due_on') and item.value = 'null'::jsonb then
      normalized := normalized || jsonb_build_object(item.key, null);
      continue;
    end if;
    if jsonb_typeof(item.value) <> 'string' then
      raise exception 'Record field must be text' using errcode = '22023';
    end if;
    if item.key in ('name', 'owner', 'os', 'asset_tag') and item.value #>> '{}' ~ '[\x01-\x1f\x7f]' then
      raise exception 'Unsupported control character' using errcode = '22023';
    end if;
    if item.key in ('notes', 'note') and item.value #>> '{}' ~ '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]' then
      raise exception 'Unsupported control character' using errcode = '22023';
    end if;
    if item.key in ('name', 'owner', 'os', 'asset_tag', 'notes', 'note', 'reviewed', 'due_on') then
      item.value := to_jsonb(private.trim_text(item.value #>> '{}'));
    end if;
    if item.key in ('reviewed', 'due_on') then
      if item.value = '""'::jsonb then
        normalized := normalized || jsonb_build_object(item.key, null);
        continue;
      end if;
      if item.value #>> '{}' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
        raise exception 'Date must use YYYY-MM-DD' using errcode = '22023';
      end if;
    end if;
    normalized := normalized || jsonb_build_object(item.key, item.value);
  end loop;
  return normalized;
end;
$$;

create or replace function public.create_assets(p_org uuid, p_records jsonb) returns setof public.assets
language plpgsql security definer set search_path = '' as $$
declare
  input jsonb;
  draft public.assets;
  total integer;
begin
  perform private.require_role(p_org, array['admin']::public.member_role[], true);
  if jsonb_typeof(p_records) is distinct from 'array' then
    raise exception 'An array of devices is required' using errcode = '22023';
  end if;
  select count(*) into total from public.assets where org_id = p_org;
  if total + jsonb_array_length(p_records) > 1000 then
    raise exception 'Inventory may contain at most 1,000 devices' using errcode = '23514';
  end if;
  for input in select value from jsonb_array_elements(p_records) loop
    draft := jsonb_populate_record(null::public.assets, private.checked_fields(input,
      array['name', 'type', 'os', 'owner', 'asset_tag', 'endpoint', 'patch', 'backup', 'reviewed', 'notes', 'assigned_to']));
    return query insert into public.assets(org_id, name, type, os, owner, asset_tag, endpoint, patch, backup, reviewed, notes, assigned_to)
      values (p_org, draft.name, draft.type, coalesce(draft.os, ''), coalesce(draft.owner, ''), coalesce(draft.asset_tag, ''),
        coalesce(draft.endpoint, 'Unknown'), coalesce(draft.patch, 'Unknown'), coalesce(draft.backup, 'Unknown'),
        draft.reviewed, coalesce(draft.notes, ''), draft.assigned_to) returning *;
  end loop;
end;
$$;

create or replace function public.update_asset(p_org uuid, p_id uuid, p_expected_version bigint, p_patch jsonb)
returns public.assets language plpgsql security definer set search_path = '' as $$
declare
  caller_role public.member_role;
  current_asset public.assets;
  draft public.assets;
  allowed text[] := array['endpoint', 'patch', 'backup', 'reviewed', 'notes'];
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
  draft := jsonb_populate_record(current_asset, private.checked_fields(p_patch, allowed));
  update public.assets set name = draft.name, type = draft.type, os = draft.os, owner = draft.owner, asset_tag = draft.asset_tag,
    endpoint = draft.endpoint, patch = draft.patch, backup = draft.backup, reviewed = draft.reviewed,
    notes = draft.notes, assigned_to = draft.assigned_to
    where org_id = p_org and id = p_id returning * into draft;
  return draft;
end;
$$;

create or replace function private.audit_details(p_entity text, p_before jsonb, p_after jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(key, case when key in ('notes', 'note', 'owner', 'os', 'asset_tag') then '{"changed":true}'::jsonb
    else jsonb_build_object('from', p_before->key, 'to', p_after->key) end), '{}'::jsonb)
  from jsonb_object_keys(p_before || p_after) as field(key)
  where p_before->key is distinct from p_after->key and key = any(case p_entity
    when 'organizations' then array['name', 'review_window_days']
    when 'assets' then array['name', 'type', 'endpoint', 'patch', 'backup', 'reviewed', 'assigned_to', 'notes', 'owner', 'os', 'asset_tag']
    when 'follow_ups' then array['asset_id', 'category', 'status', 'assigned_to', 'due_on', 'note']
    when 'memberships' then array['role']
    when 'invitations' then array['role', 'expires_at', 'accepted_at', 'revoked_at']
    else array[]::text[] end)
$$;

create type public.device_custody_status as enum ('issued', 'return_requested', 'returned');
create type public.device_holder_kind as enum ('employee', 'volunteer');

-- Keep custody after archival, using the same organization lifetime as retained finding history.
-- New records are created only by the checked transition function against a live device.
create table public.device_custody (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.organizations on delete cascade,
  asset_id uuid not null,
  holder_name public.line100 not null check (holder_name <> ''),
  holder_kind public.device_holder_kind not null,
  handed_off_on date not null check (handed_off_on between date '0001-01-01' and date '9999-12-31'),
  handoff_note public.note600 not null default '' check (private.utf16_length(handoff_note) <= 600),
  issued_at timestamptz not null default clock_timestamp(),
  issued_by uuid not null,
  return_requested_at timestamptz,
  return_requested_by uuid,
  returned_on date check (returned_on between handed_off_on and date '9999-12-31'),
  returned_at timestamptz,
  returned_by uuid,
  check ((return_requested_at is null) = (return_requested_by is null)),
  check ((returned_on is null) = (returned_at is null) and (returned_at is null) = (returned_by is null)),
  check (return_requested_at >= issued_at and returned_at >= coalesce(return_requested_at, issued_at))
);
create index device_custody_history_idx on public.device_custody (org_id, asset_id, id desc);
create unique index device_custody_one_outstanding on public.device_custody (org_id, asset_id) where returned_on is null;

alter table public.device_custody enable row level security;
alter table public.device_custody force row level security;
create policy device_custody_read on public.device_custody for select to authenticated
  using (private.org_role(org_id) in ('admin', 'worker'));
revoke all on public.device_custody from public, anon, authenticated;
grant select (id, org_id, asset_id, holder_name, holder_kind, handed_off_on, handoff_note,
  return_requested_at, returned_on) on public.device_custody to authenticated;

create function private.custody_status(p_record public.device_custody) returns public.device_custody_status
language sql immutable set search_path = '' as $$
  select case when p_record.id is null then null
    when p_record.returned_on is not null then 'returned'
    when p_record.return_requested_at is not null then 'return_requested'
    else 'issued' end::public.device_custody_status
$$;

-- Inventory needs one compact projection per device. Viewer gets status only.
create function public.workspace_custody(p_org uuid)
returns table (asset_id uuid, custody_id bigint, status public.device_custody_status, holder_name text)
language plpgsql stable security definer set search_path = '' as $$
declare
  caller_role public.member_role;
begin
  caller_role := private.require_role(p_org, array['admin', 'worker', 'viewer']::public.member_role[]);
  return query select a.id, case when caller_role <> 'viewer' then (prior.custody).id end, private.custody_status(prior.custody),
    case when caller_role <> 'viewer' and (prior.custody).returned_on is null then (prior.custody).holder_name::text end
    from public.assets a cross join lateral (
      select c as custody from public.device_custody c
      where (c.org_id, c.asset_id) = (a.org_id, a.id)
      order by c.id desc limit 1
    ) prior where a.org_id = p_org order by a.id;
end;
$$;

create function public.change_device_custody(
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

-- Direct API clients can neither write custody rows nor change the past through the transition RPC.
revoke execute on function public.workspace_custody(uuid),
  public.change_device_custody(uuid, uuid, public.device_custody_status, bigint, public.device_custody_status, date, text, public.device_holder_kind, text)
  from public, anon, authenticated;
grant execute on function public.workspace_custody(uuid),
  public.change_device_custody(uuid, uuid, public.device_custody_status, bigint, public.device_custody_status, date, text, public.device_holder_kind, text)
  to authenticated;

create or replace function private.retain_deleted_device() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.organizations where id = old.org_id) then
    if exists (select 1 from public.device_custody
        where org_id = old.org_id and asset_id = old.id and returned_on is null) then
      raise exception 'Record the device return before archiving' using errcode = 'P4201';
    end if;
    insert into public.archived_devices(org_id, id, name, type) values (old.org_id, old.id, old.name, old.type);
  end if;
  return old;
end;
$$;
