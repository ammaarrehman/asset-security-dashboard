-- Extend existing finding follow-ups in place. Keep their identifiers, notes and versions.
create type public.work_category as enum ('setup', 'issue', 'repair', 'return', 'maintenance', 'security');
create type public.work_priority as enum ('low', 'normal', 'high');

create function private.follow_up_title(p_category public.finding_category) returns text
language sql immutable strict set search_path = '' as $$
  select case p_category when 'endpoint' then 'Endpoint protection' when 'patch' then 'Patch management'
    when 'backup' then 'Backup readiness' when 'missing' then 'Missing information' when 'review' then 'Review recency' end
$$;

alter table public.follow_ups
  alter column asset_id drop not null, alter column category drop not null,
  add column title public.line100 not null default '',
  add column description public.note600 not null default '',
  add column work_category public.work_category not null default 'security',
  add column priority public.work_priority not null default 'normal',
  add column completed_at timestamptz,
  add column archived_asset_id uuid,
  add foreign key (org_id) references public.organizations on delete cascade,
  add foreign key (org_id, archived_asset_id) references public.archived_devices (org_id, id),
  add check (asset_id is null or archived_asset_id is null),
  add check (category is null or (work_category = 'security' and num_nonnulls(asset_id, archived_asset_id) = 1)),
  add check (category is not null or description <> '');

alter table public.follow_ups disable trigger follow_ups_stamp;
alter table public.follow_ups disable trigger follow_ups_audit;
update public.follow_ups set title = private.follow_up_title(category),
  completed_at = case when status = 'done' then updated_at end;
alter table public.follow_ups enable trigger follow_ups_audit;
alter table public.follow_ups enable trigger follow_ups_stamp;
alter table public.follow_ups add check (title <> ''), add check ((completed_at is not null) = (status = 'done'));

create function private.stamp_work_details() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.title = '' and new.category is not null then
    new.title := private.follow_up_title(new.category);
  end if;
  if new.status = 'done' then
    if tg_op = 'INSERT' or old.status <> 'done' then new.completed_at := clock_timestamp();
    else new.completed_at := old.completed_at;
    end if;
  else
    new.completed_at := null;
  end if;
  return new;
end;
$$;
create trigger follow_ups_completion before insert or update on public.follow_ups
  for each row execute function private.stamp_work_details();

create or replace function private.guard_follow_up_scope() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.category is distinct from old.category then
    raise exception 'Finding link is immutable' using errcode = '23514';
  end if;
  if new.archived_asset_id is distinct from old.archived_asset_id
    or (old.category is not null and new.asset_id is distinct from old.asset_id) then
    if not (old.asset_id is not null and new.asset_id is null and new.archived_asset_id is not distinct from old.asset_id
      and exists (select 1 from public.archived_devices where (org_id, id) = (old.org_id, old.asset_id))) then
      raise exception 'Retained device link is immutable' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

create or replace function private.retain_deleted_device() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.organizations where id = old.org_id) then
    if exists (select 1 from public.device_custody
        where org_id = old.org_id and asset_id = old.id and returned_on is null) then
      raise exception 'Record the device return before archiving' using errcode = 'P4201';
    end if;
    insert into public.archived_devices(org_id, id, name, type) values (old.org_id, old.id, old.name, old.type);
    update public.follow_ups set asset_id = null, archived_asset_id = old.id where (org_id, asset_id) = (old.org_id, old.id);
  end if;
  return old;
end;
$$;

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
    if item.key in ('assigned_to', 'reviewed', 'due_on', 'asset_id') and item.value = 'null'::jsonb then
      normalized := normalized || jsonb_build_object(item.key, null);
      continue;
    end if;
    if jsonb_typeof(item.value) <> 'string' then
      raise exception 'Record field must be text' using errcode = '22023';
    end if;
    if item.key in ('name', 'owner', 'os', 'asset_tag', 'title') and item.value #>> '{}' ~ '[\x01-\x1f\x7f]' then
      raise exception 'Unsupported control character' using errcode = '22023';
    end if;
    if item.key in ('notes', 'note', 'description') and item.value #>> '{}' ~ '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]' then
      raise exception 'Unsupported control character' using errcode = '22023';
    end if;
    if item.key in ('name', 'owner', 'os', 'asset_tag', 'title', 'notes', 'note', 'description', 'reviewed', 'due_on') then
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

create or replace function private.audit_details(p_entity text, p_before jsonb, p_after jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(key, case when key in ('notes', 'note', 'owner', 'os', 'asset_tag', 'title', 'description') then '{"changed":true}'::jsonb
    else jsonb_build_object('from', p_before->key, 'to', p_after->key) end), '{}'::jsonb)
  from jsonb_object_keys(p_before || p_after) as field(key)
  where p_before->key is distinct from p_after->key and key = any(case p_entity
    when 'organizations' then array['name', 'review_window_days']
    when 'assets' then array['name', 'type', 'endpoint', 'patch', 'backup', 'reviewed', 'assigned_to', 'notes', 'owner', 'os', 'asset_tag']
    when 'follow_ups' then array['asset_id', 'archived_asset_id', 'category', 'status', 'assigned_to', 'due_on', 'note', 'work_category', 'priority', 'title', 'description']
    when 'memberships' then array['role']
    when 'invitations' then array['role', 'expires_at', 'accepted_at', 'revoked_at']
    else array[]::text[] end)
$$;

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

create function public.create_work_ticket(p_org uuid, p_fields jsonb, p_asset uuid default null,
  p_finding public.finding_category default null)
returns public.follow_ups language plpgsql security definer set search_path = '' as $$
declare
  caller_role public.member_role;
  target public.assets;
  draft public.follow_ups;
  review_window integer;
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
  insert into public.follow_ups(org_id, asset_id, category, title, description, work_category, priority, assigned_to, due_on, note)
    values (p_org, p_asset, p_finding, coalesce(draft.title, ''),
      coalesce(draft.description, ''), coalesce(draft.work_category, 'security'), coalesce(draft.priority, 'normal'),
      draft.assigned_to, draft.due_on, coalesce(draft.note, '')) returning * into draft;
  return draft;
end;
$$;

-- Existing entry points retain their narrower contract and create a ticket of category Security.
create or replace function public.create_follow_up(p_org uuid, p_asset uuid, p_category public.finding_category, p_fields jsonb)
returns public.follow_ups language plpgsql security definer set search_path = '' as $$
declare
  fields jsonb := '{"work_category":"security"}'::jsonb;
begin
  perform private.require_role(p_org, array['admin']::public.member_role[]);
  if p_category is null or p_asset is null then raise exception 'Device and finding are required' using errcode = '23514'; end if;
  if p_fields is distinct from '{}'::jsonb then
    fields := fields || private.checked_fields(p_fields, array['assigned_to', 'due_on', 'note']);
  end if;
  return public.create_work_ticket(p_org, fields, p_asset, p_category);
end;
$$;

create or replace function public.update_follow_up(p_org uuid, p_id uuid, p_expected_version bigint, p_patch jsonb)
returns public.follow_ups language plpgsql security definer set search_path = '' as $$
declare
  caller_role public.member_role;
  current_task public.follow_ups;
  draft public.follow_ups;
  allowed text[] := array['status', 'note'];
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
  update public.follow_ups set status = draft.status, assigned_to = draft.assigned_to, due_on = draft.due_on, note = draft.note,
    title = draft.title, description = draft.description, priority = draft.priority, work_category = draft.work_category, asset_id = draft.asset_id
    where org_id = p_org and id = p_id returning * into draft;
  return draft;
end;
$$;

create or replace function public.delete_follow_up(p_org uuid, p_id uuid, p_expected_version bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_role(p_org, array['admin']::public.member_role[], true);
  delete from public.follow_ups where org_id = p_org and id = p_id and version = p_expected_version
    and category is not null and archived_asset_id is null;
  if not found then raise exception 'Follow-up unavailable or version conflict' using errcode = '40001'; end if;
end;
$$;

create index audit_work_ticket_idx on public.audit_log (org_id, entity_id, at desc, id desc)
  where entity_type = 'follow_ups';

-- Reuse the sanitized audit events. Operational roles receive only this ticket's activity.
create function public.work_activity(p_org uuid, p_id uuid, p_before_at timestamptz default null,
  p_before_id bigint default null)
returns table (id bigint, at timestamptz, actor_label text, action text, changes jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role(p_org, array['admin','worker']::public.member_role[]);
  if not exists (select 1 from public.follow_ups t where t.org_id = p_org and t.id = p_id) then
    raise exception 'Work ticket is unavailable' using errcode = '42501';
  end if;
  if (p_before_at is null) <> (p_before_id is null) then
    raise exception 'Invalid activity page' using errcode = '22023';
  end if;
  return query select a.id, a.at, a.actor_label, a.action, a.changes
    from public.audit_log a where a.org_id = p_org and a.entity_type = 'follow_ups' and a.entity_id = p_id
    and (p_before_at is null or (a.at, a.id) < (p_before_at, p_before_id))
    order by a.at desc, a.id desc limit 21;
end;
$$;

revoke execute on function public.create_work_ticket(uuid, jsonb, uuid, public.finding_category),
  public.work_activity(uuid, uuid, timestamptz, bigint) from public, anon, authenticated;
grant execute on function public.create_work_ticket(uuid, jsonb, uuid, public.finding_category),
  public.work_activity(uuid, uuid, timestamptz, bigint) to authenticated;
