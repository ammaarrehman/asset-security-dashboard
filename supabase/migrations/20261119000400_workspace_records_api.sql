-- Revert locally by resetting to the finding-history migration.
-- Validate allowed keys before a JSON payload can populate a table record.
create function private.checked_fields(p_input jsonb, p_allowed text[]) returns jsonb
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
    if item.key in ('name', 'owner', 'os') and item.value #>> '{}' ~ '[\x01-\x1f\x7f]' then
      raise exception 'Unsupported control character' using errcode = '22023';
    end if;
    if item.key in ('notes', 'note') and item.value #>> '{}' ~ '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]' then
      raise exception 'Unsupported control character' using errcode = '22023';
    end if;
    if item.key in ('name', 'owner', 'os', 'notes', 'note', 'reviewed', 'due_on') then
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

create function public.create_assets(p_org uuid, p_records jsonb) returns setof public.assets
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
      array['name', 'type', 'os', 'owner', 'endpoint', 'patch', 'backup', 'reviewed', 'notes', 'assigned_to']));
    return query insert into public.assets(org_id, name, type, os, owner, endpoint, patch, backup, reviewed, notes, assigned_to)
      values (p_org, draft.name, draft.type, coalesce(draft.os, ''), coalesce(draft.owner, ''),
        coalesce(draft.endpoint, 'Unknown'), coalesce(draft.patch, 'Unknown'), coalesce(draft.backup, 'Unknown'),
        draft.reviewed, coalesce(draft.notes, ''), draft.assigned_to) returning *;
  end loop;
end;
$$;

create function public.update_asset(p_org uuid, p_id uuid, p_expected_version bigint, p_patch jsonb)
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
  if caller_role = 'admin' then allowed := allowed || array['name', 'type', 'os', 'owner', 'assigned_to']; end if;
  draft := jsonb_populate_record(current_asset, private.checked_fields(p_patch, allowed));
  update public.assets set name = draft.name, type = draft.type, os = draft.os, owner = draft.owner,
    endpoint = draft.endpoint, patch = draft.patch, backup = draft.backup, reviewed = draft.reviewed,
    notes = draft.notes, assigned_to = draft.assigned_to
    where org_id = p_org and id = p_id returning * into draft;
  return draft;
end;
$$;

create function public.delete_asset(p_org uuid, p_id uuid, p_expected_version bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_role(p_org, array['admin']::public.member_role[], true);
  delete from public.assets where org_id = p_org and id = p_id and version = p_expected_version;
  if not found then raise exception 'Device unavailable or version conflict' using errcode = '40001'; end if;
end;
$$;

create function public.create_follow_up(p_org uuid, p_asset uuid, p_category public.finding_category, p_fields jsonb)
returns public.follow_ups language plpgsql security definer set search_path = '' as $$
declare
  target public.assets;
  draft public.follow_ups;
  review_window integer;
begin
  perform private.require_role(p_org, array['admin']::public.member_role[], true);
  select * into target from public.assets where org_id = p_org and id = p_asset;
  if not found then raise exception 'Device is unavailable' using errcode = '42501'; end if;
  select review_window_days into review_window from public.organizations where id = p_org;
  if not exists (select 1 from private.device_findings(target, (clock_timestamp() at time zone 'UTC')::date, review_window)
    where category = p_category) then
    raise exception 'The finding is no longer active' using errcode = '23514';
  end if;
  if p_fields <> '{}'::jsonb or p_fields is null then
    draft := jsonb_populate_record(null::public.follow_ups,
      private.checked_fields(p_fields, array['assigned_to', 'due_on', 'note']));
  end if;
  insert into public.follow_ups(org_id, asset_id, category, assigned_to, due_on, note)
    values (p_org, p_asset, p_category, draft.assigned_to, draft.due_on, coalesce(draft.note, '')) returning * into draft;
  return draft;
end;
$$;

create function public.update_follow_up(p_org uuid, p_id uuid, p_expected_version bigint, p_patch jsonb)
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
    raise exception 'Follow-up is unavailable' using errcode = '42501';
  end if;
  if current_task.version is distinct from p_expected_version then
    raise exception 'Follow-up version conflict' using errcode = '40001';
  end if;
  if caller_role = 'admin' then allowed := allowed || array['assigned_to', 'due_on']; end if;
  draft := jsonb_populate_record(current_task, private.checked_fields(p_patch, allowed));
  update public.follow_ups set status = draft.status, assigned_to = draft.assigned_to, due_on = draft.due_on, note = draft.note
    where org_id = p_org and id = p_id returning * into draft;
  return draft;
end;
$$;

create function public.delete_follow_up(p_org uuid, p_id uuid, p_expected_version bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_role(p_org, array['admin']::public.member_role[], true);
  delete from public.follow_ups where org_id = p_org and id = p_id and version = p_expected_version;
  if not found then raise exception 'Follow-up unavailable or version conflict' using errcode = '40001'; end if;
end;
$$;

create function public.update_organization(p_org uuid, p_name text, p_review_window integer)
returns public.organizations language plpgsql security definer set search_path = '' as $$
declare
  updated public.organizations;
begin
  perform private.require_role(p_org, array['admin']::public.member_role[], true);
  update public.organizations set name = coalesce(p_name, name), review_window_days = coalesce(p_review_window, review_window_days),
    updated_at = clock_timestamp() where id = p_org returning * into updated;
  if p_review_window is not null then perform private.sync_org_findings(p_org); end if;
  return updated;
end;
$$;

create function public.refresh_findings(p_org uuid) returns integer
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_role(p_org, array['admin']::public.member_role[], true);
  return private.sync_org_findings(p_org);
end;
$$;

-- Limited device fields for leadership. No owner, assignee, notes, or author identifiers.
create function public.workspace_devices(p_org uuid)
returns table (id uuid, name text, type public.device_type, os text, endpoint public.endpoint_state,
  patch public.patch_state, backup public.backup_state, reviewed date, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role(p_org, array['admin','worker','viewer']::public.member_role[]);
  return query select a.id, a.name::text, a.type, a.os::text, a.endpoint, a.patch, a.backup, a.reviewed, a.updated_at
    from public.assets a where a.org_id = p_org order by a.name, a.id;
end;
$$;

-- Active conditions are evaluated as of today even before a lifecycle refresh runs.
create function public.workspace_findings(p_org uuid)
returns table (asset_id uuid, category public.finding_category, kind public.finding_kind, code text, evidence jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role(p_org, array['admin','worker','viewer']::public.member_role[]);
  return query select a.id, f.category, f.kind, f.code, f.evidence
    from public.assets a join public.organizations o on o.id = a.org_id
    cross join lateral private.device_findings(a, (statement_timestamp() at time zone 'UTC')::date, o.review_window_days) f
    where a.org_id = p_org order by a.id, f.category;
end;
$$;

create function public.workspace_summary(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
begin
  perform private.require_role(p_org, array['admin','worker','viewer']::public.member_role[]);
  select jsonb_build_object(
    'devices', (select count(*) from public.assets where org_id = p_org),
    'active_findings', (select count(*) from public.workspace_findings(p_org)),
    'open_follow_ups', (select count(*) from public.follow_ups where org_id = p_org and status <> 'done')
  ) into result;
  return result;
end;
$$;

-- Explicit grants also close any platform-wide default function ACLs.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.create_assets(uuid, jsonb),
  public.update_asset(uuid, uuid, bigint, jsonb), public.delete_asset(uuid, uuid, bigint),
  public.create_follow_up(uuid, uuid, public.finding_category, jsonb),
  public.update_follow_up(uuid, uuid, bigint, jsonb), public.delete_follow_up(uuid, uuid, bigint),
  public.update_organization(uuid, text, integer), public.refresh_findings(uuid),
  public.workspace_devices(uuid), public.workspace_findings(uuid), public.workspace_summary(uuid)
to authenticated;
