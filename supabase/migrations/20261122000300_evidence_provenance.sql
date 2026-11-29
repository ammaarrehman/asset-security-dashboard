-- Keep the ticket's text out of the audit log. Notes follow organization retention even when
-- an Admin removes an active-device follow-up from the queue.
create table public.work_ticket_notes (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.organizations on delete cascade,
  ticket_id uuid not null,
  body public.note600 not null check (body <> ''),
  recorded_at timestamptz,
  actor_id uuid,
  actor_label text,
  check (recorded_at is not null or (actor_id is null and actor_label is null))
);
create index work_ticket_notes_timeline_idx on public.work_ticket_notes
  (org_id, ticket_id, recorded_at desc nulls last, id);

alter table public.work_ticket_notes enable row level security;
alter table public.work_ticket_notes force row level security;
create policy work_ticket_notes_read on public.work_ticket_notes for select to authenticated
  using (private.org_role(org_id) = 'admin' or (private.org_role(org_id) = 'worker'
    and exists (select 1 from public.follow_ups t where (t.org_id, t.id) = (work_ticket_notes.org_id, work_ticket_notes.ticket_id))));
revoke all on public.work_ticket_notes from public, anon, authenticated;

-- A record's last editor and edit date may describe a different change. The old audit
-- tracked only that a note changed, so it cannot establish when the surviving text was written.
insert into public.work_ticket_notes (org_id, ticket_id, body)
  select org_id, id, note from public.follow_ups where note <> '';

alter table public.follow_ups disable trigger follow_ups_stamp;
alter table public.follow_ups disable trigger follow_ups_audit;
update public.follow_ups set note = '' where note <> '';
alter table public.follow_ups enable trigger follow_ups_audit;
alter table public.follow_ups enable trigger follow_ups_stamp;
alter table public.follow_ups add check (note = '');

create function private.append_work_note(p_org uuid, p_ticket uuid, p_note public.note600)
returns void language sql set search_path = '' as $$
  insert into public.work_ticket_notes(org_id, ticket_id, body, recorded_at, actor_id, actor_label)
    select p_org, p_ticket, p_note, clock_timestamp(), auth.uid(),
      (select display_name from public.profiles where user_id = auth.uid())
    where p_note <> ''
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
  update public.follow_ups set status = draft.status, assigned_to = draft.assigned_to, due_on = draft.due_on,
    title = draft.title, description = draft.description, priority = draft.priority, work_category = draft.work_category, asset_id = draft.asset_id
    where org_id = p_org and id = p_id returning * into saved;
  perform private.append_work_note(p_org, p_id, draft.note);
  return saved;
end;
$$;

-- Keep the existing activity cursor. Negative IDs distinguish notes from audit IDs.
-- Undated legacy notes sort after timestamped entries and paginate using their own ID.
drop function public.work_activity(uuid, uuid, timestamptz, bigint);
create function public.work_activity(p_org uuid, p_id uuid, p_before_at timestamptz default null,
  p_before_id bigint default null)
returns table (id bigint, at timestamptz, actor_label text, action text, changes jsonb, note text)
language plpgsql stable security definer set search_path = '' as $$
declare
  caller_role public.member_role;
begin
  caller_role := private.require_role(p_org, array['admin','worker']::public.member_role[]);
  if not exists (select 1 from public.follow_ups t where (t.org_id, t.id) = (p_org, p_id))
    and not (caller_role = 'admin' and exists (select 1 from public.audit_log a
      where a.org_id = p_org and a.entity_type = 'follow_ups' and a.entity_id = p_id and a.action = 'delete')) then
    raise exception 'Work ticket is unavailable' using errcode = '42501';
  end if;
  if p_before_at is not null and p_before_id is null then
    raise exception 'Invalid activity page' using errcode = '22023';
  end if;
  return query
    select entry.id, entry.at, entry.actor_label, entry.action, entry.changes, entry.note from (
      (select a.id, a.at, a.actor_label, a.action, a.changes, null::text as note
        from public.audit_log a where a.org_id = p_org and a.entity_type = 'follow_ups' and a.entity_id = p_id
        and (p_before_id is null or (a.at, a.id) < (p_before_at, p_before_id))
        order by a.at desc, a.id desc limit 21)
      union all
      (select -n.id, n.recorded_at, n.actor_label,
          case when n.recorded_at is null then 'legacy_note' else 'note' end, '{}'::jsonb, n.body::text
        from public.work_ticket_notes n where (n.org_id, n.ticket_id) = (p_org, p_id)
        and (p_before_id is null
          or (n.recorded_at, -n.id) < (p_before_at, p_before_id)
          or (n.recorded_at is null and (p_before_at is not null or -n.id < p_before_id)))
        order by n.recorded_at desc nulls last, n.id asc limit 21)
    ) entry order by entry.at desc nulls last, entry.id desc limit 21;
end;
$$;
revoke execute on function public.work_activity(uuid, uuid, timestamptz, bigint) from public, anon, authenticated;
grant execute on function public.work_activity(uuid, uuid, timestamptz, bigint) to authenticated;

-- Missing keys mean unknown origin. Store only provenance for the four hygiene fields.
-- Display names are visible to operational roles. Viewer projections omit them.
alter table public.assets add column provenance jsonb not null default '{}';
alter table public.finding_states add column provenance jsonb not null default '{}';
alter table public.finding_events add column provenance jsonb not null default '{}';
create index finding_events_asset_category_idx on public.finding_events (org_id, asset_id, category, id desc);

create function private.evidence_provenance(p_provenance jsonb, p_fields jsonb, p_include_actor boolean)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(field, case when p_include_actor then detail else detail - 'recorded_by' end), '{}'::jsonb)
  from jsonb_each(p_provenance) as items(field, detail) where p_fields ? field
$$;

create function private.record_device_provenance(
  p_device public.assets, p_prior public.assets, p_source text, p_observed date)
returns jsonb language sql set search_path = '' as $$
  with recorded as materialized (select clock_timestamp() as at)
  select coalesce(p_prior.provenance, '{}'::jsonb) || coalesce(jsonb_object_agg(field,
    jsonb_strip_nulls(jsonb_build_object('source', p_source, 'recorded_at', recorded.at,
      'recorded_by', (select display_name from public.profiles where user_id = auth.uid()),
      'observed_on', case when field <> 'reviewed' and value <> 'Unknown' then p_observed end))), '{}'::jsonb)
  from jsonb_each_text(to_jsonb(p_device)) as inputs(field, value) cross join recorded
  where field in ('endpoint', 'patch', 'backup', 'reviewed') and (
    (p_prior.id is null and value is not null and value <> 'Unknown') or
    (p_prior.id is not null and value is distinct from (to_jsonb(p_prior)->>field))
  )
$$;

-- Reuse the date normalization used for review dates and keep the date optional.
create function private.control_observation_date(p_fields jsonb) returns date
language plpgsql set search_path = '' as $$
declare
  observed date;
begin
  if not p_fields ? 'observed_on' then return null; end if;
  observed := (private.checked_fields(jsonb_build_object('reviewed', p_fields->'observed_on'),
    array['reviewed'])->>'reviewed')::date;
  if observed > (statement_timestamp() at time zone 'UTC')::date then
    raise exception 'Observation date cannot be in the future' using errcode = '23514';
  end if;
  return observed;
end;
$$;

create function private.write_new_assets(p_org uuid, p_records jsonb, p_source text) returns setof public.assets
language plpgsql set search_path = '' as $$
declare
  input jsonb;
  draft public.assets;
  fields jsonb;
  observed date;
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

create or replace function public.create_assets(p_org uuid, p_records jsonb) returns setof public.assets
language sql security definer set search_path = '' as $$
  select * from private.write_new_assets(p_org, p_records, 'manual')
$$;

create function public.import_assets(p_org uuid, p_records jsonb) returns setof public.assets
language sql security definer set search_path = '' as $$
  select * from private.write_new_assets(p_org, p_records, 'csv')
$$;
revoke execute on function public.import_assets(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.import_assets(uuid, jsonb) to authenticated;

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
  update public.assets set name = draft.name, type = draft.type, os = draft.os, owner = draft.owner, asset_tag = draft.asset_tag,
    endpoint = draft.endpoint, patch = draft.patch, backup = draft.backup, reviewed = draft.reviewed,
    notes = draft.notes, assigned_to = draft.assigned_to,
    provenance = private.record_device_provenance(draft, current_asset, 'manual', observed)
    where org_id = p_org and id = p_id returning * into draft;
  return draft;
end;
$$;

create or replace function private.sync_device_findings(p_asset public.assets, p_window integer)
returns integer language plpgsql set search_path = '' as $$
declare
  observed_at timestamptz := clock_timestamp();
  finding_category public.finding_category;
  prior public.finding_states;
  current_finding record;
  transition_name text;
  snapshot jsonb;
  event_count integer := 0;
begin
  for finding_category in select unnest(enum_range(null::public.finding_category)) loop
    select * into prior from public.finding_states s
      where s.org_id = p_asset.org_id and s.asset_id = p_asset.id and s.category = finding_category;
    select * into current_finding from private.device_findings(p_asset, (observed_at at time zone 'UTC')::date, p_window) f
      where f.category = finding_category;
    if found then
      snapshot := private.evidence_provenance(p_asset.provenance, current_finding.evidence, false);
      if prior.asset_id is null then
        transition_name := 'recorded';
        insert into public.finding_states(org_id, asset_id, category, kind, code, evidence, first_recorded_at, changed_at, provenance)
        values (p_asset.org_id, p_asset.id, finding_category, current_finding.kind, current_finding.code, current_finding.evidence,
          observed_at, observed_at, snapshot) returning * into prior;
      elsif prior.resolved_at is not null or (prior.kind, prior.code, prior.evidence)
          is distinct from (current_finding.kind, current_finding.code, current_finding.evidence) then
        transition_name := case when prior.resolved_at is not null then 'reopened' else 'changed' end;
        update public.finding_states set
          kind = current_finding.kind, code = current_finding.code, evidence = current_finding.evidence, provenance = snapshot,
          changed_at = greatest(changed_at, observed_at), resolved_at = null, reopened = reopened or transition_name = 'reopened'
        where org_id = p_asset.org_id and asset_id = p_asset.id and category = finding_category
        returning * into prior;
      else
        continue;
      end if;
    elsif prior.asset_id is not null and prior.resolved_at is null then
      transition_name := 'resolved';
      update public.finding_states set changed_at = greatest(changed_at, observed_at), resolved_at = greatest(changed_at, observed_at)
      where org_id = p_asset.org_id and asset_id = p_asset.id and category = finding_category
      returning * into prior;
    else
      continue;
    end if;
    insert into public.finding_events(org_id, asset_id, category, at, actor_id, transition, kind, code, evidence, provenance)
    values (prior.org_id, prior.asset_id, prior.category, prior.changed_at, auth.uid(),
      transition_name, prior.kind, prior.code, prior.evidence,
      case when transition_name = 'resolved' then coalesce((
        select e.provenance from public.finding_events e
        where (e.org_id, e.asset_id, e.category) = (prior.org_id, prior.asset_id, prior.category)
        order by e.id desc limit 1), prior.provenance)
      else private.evidence_provenance(p_asset.provenance, prior.evidence, true) end);
    event_count := event_count + 1;
  end loop;
  return event_count;
end;
$$;

drop function public.finding_history_page(uuid, uuid, public.finding_category, integer);
create function public.finding_history_page(p_org uuid, p_after_asset uuid default null,
  p_after_category public.finding_category default null, p_limit integer default 250)
returns table (asset_id uuid, category public.finding_category, first_recorded_at timestamptz,
  changed_at timestamptz, resolved_at timestamptz, reopened boolean, evidence jsonb,
  archived_name text, archived_at timestamptz, provenance jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare
  caller_role public.member_role;
begin
  caller_role := private.require_role(p_org, array['admin','worker','viewer']::public.member_role[]);
  if (p_after_asset is null) <> (p_after_category is null) or p_limit is null or p_limit not between 1 and 250 then
    raise exception 'Invalid finding history page' using errcode = '22023';
  end if;
  return query select s.asset_id, s.category, s.first_recorded_at, s.changed_at, s.resolved_at, s.reopened, s.evidence,
    a.name::text, a.archived_at, case when caller_role = 'viewer' then s.provenance else coalesce((
      select e.provenance from public.finding_events e
      where (e.org_id, e.asset_id, e.category) = (s.org_id, s.asset_id, s.category)
      order by e.id desc limit 1), s.provenance) end
    from public.finding_states s left join public.archived_devices a
    on (a.org_id, a.id) = (s.org_id, s.asset_id) where s.org_id = p_org
    and (p_after_asset is null or (s.asset_id, s.category) > (p_after_asset, p_after_category))
    order by s.asset_id, s.category limit p_limit;
end;
$$;
revoke execute on function public.finding_history_page(uuid, uuid, public.finding_category, integer) from public, anon;
grant execute on function public.finding_history_page(uuid, uuid, public.finding_category, integer) to authenticated;

drop function public.workspace_devices(uuid);
create function public.workspace_devices(p_org uuid)
returns table (id uuid, name text, type public.device_type, os text, endpoint public.endpoint_state,
  patch public.patch_state, backup public.backup_state, reviewed date, updated_at timestamptz, provenance jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role(p_org, array['admin','worker','viewer']::public.member_role[]);
  return query select a.id, a.name::text, a.type, a.os::text, a.endpoint, a.patch, a.backup, a.reviewed, a.updated_at,
    private.evidence_provenance(a.provenance, a.provenance, false)
    from public.assets a where a.org_id = p_org order by a.name, a.id;
end;
$$;

revoke execute on function public.workspace_devices(uuid) from public, anon, authenticated;
grant execute on function public.workspace_devices(uuid) to authenticated;
