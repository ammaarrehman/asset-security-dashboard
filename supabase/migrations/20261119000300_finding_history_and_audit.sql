-- Revert locally by resetting to the isolation migration.
-- Keep this rule evaluation in parity with src/domain/security.ts and findingSources in insights.ts.
create function private.device_findings(p_asset public.assets, p_day date, p_window integer)
returns table(category public.finding_category, kind public.finding_kind, code text, evidence jsonb)
language sql immutable set search_path = '' as $$
  select 'endpoint'::public.finding_category, 'gap'::public.finding_kind, 'endpoint_missing', jsonb_build_object('endpoint', p_asset.endpoint)
    where p_asset.endpoint = 'Missing'
  union all
  select 'patch', 'gap', 'patch_overdue', jsonb_build_object('patch', p_asset.patch)
    where p_asset.patch = 'Overdue'
  union all
  select 'backup', 'gap', 'backup_disabled', jsonb_build_object('backup', p_asset.backup)
    where p_asset.backup = 'Disabled'
  union all
  select 'missing', 'unknown', 'controls_unknown', jsonb_strip_nulls(jsonb_build_object(
    'endpoint', case when p_asset.endpoint = 'Unknown' then 'Unknown' end,
    'patch', case when p_asset.patch = 'Unknown' then 'Unknown' end,
    'backup', case when p_asset.backup = 'Unknown' then 'Unknown' end))
    where 'Unknown' in (p_asset.endpoint::text, p_asset.patch::text, p_asset.backup::text)
  union all
  select 'review', case when p_asset.reviewed < p_day - p_window then 'gap'::public.finding_kind else 'unknown' end,
    case when p_asset.reviewed is null then 'review_missing'
         when p_asset.reviewed > p_day then 'review_future' else 'review_overdue' end,
    jsonb_build_object('reviewed', p_asset.reviewed)
    where p_asset.reviewed is null or p_asset.reviewed > p_day or p_asset.reviewed < p_day - p_window
$$;

create function private.sync_device_findings(p_asset public.assets, p_window integer)
returns integer language plpgsql set search_path = '' as $$
declare
  observed_at timestamptz := clock_timestamp();
  finding_category public.finding_category;
  prior public.finding_states;
  current_finding record;
  transition_name text;
  event_count integer := 0;
begin
  for finding_category in select unnest(enum_range(null::public.finding_category)) loop
    select * into prior from public.finding_states s
      where s.org_id = p_asset.org_id and s.asset_id = p_asset.id and s.category = finding_category;
    select * into current_finding from private.device_findings(p_asset, (observed_at at time zone 'UTC')::date, p_window) f
      where f.category = finding_category;
    if found then
      if prior.asset_id is null then
        transition_name := 'recorded';
        insert into public.finding_states(org_id, asset_id, category, kind, code, evidence, first_recorded_at, changed_at)
        values (p_asset.org_id, p_asset.id, finding_category, current_finding.kind, current_finding.code, current_finding.evidence,
          observed_at, observed_at) returning * into prior;
      elsif prior.resolved_at is not null or (prior.kind, prior.code, prior.evidence)
          is distinct from (current_finding.kind, current_finding.code, current_finding.evidence) then
        transition_name := case when prior.resolved_at is not null then 'reopened' else 'changed' end;
        update public.finding_states set
          kind = current_finding.kind, code = current_finding.code, evidence = current_finding.evidence,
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
    insert into public.finding_events(org_id, asset_id, category, at, actor_id, transition, kind, code, evidence)
    values (prior.org_id, prior.asset_id, prior.category, prior.changed_at, auth.uid(),
      transition_name, prior.kind, prior.code, prior.evidence);
    event_count := event_count + 1;
  end loop;
  return event_count;
end;
$$;

create function private.sync_org_findings(p_org uuid) returns integer
language sql volatile set search_path = '' as $$
  select coalesce(sum(private.sync_device_findings(a, o.review_window_days)), 0)::integer
  from public.assets a join public.organizations o on o.id = a.org_id where a.org_id = p_org
$$;

create function private.refresh_changed_device() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform private.sync_device_findings(new, (select review_window_days from public.organizations where id = new.org_id));
  return new;
end;
$$;
create trigger assets_findings after insert or update of endpoint, patch, backup, reviewed on public.assets
  for each row execute function private.refresh_changed_device();

create function private.audit_change() returns trigger
language plpgsql set search_path = '' as $$
declare
  before_row jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) else '{}'::jsonb end;
  after_row jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) else '{}'::jsonb end;
  target_row jsonb := case when tg_op = 'DELETE' then before_row else after_row end;
  target_org uuid := coalesce(target_row->>'org_id', target_row->>'id')::uuid;
  target_id uuid := coalesce(target_row->>'id', target_row->>'user_id')::uuid;
  details jsonb;
begin
  -- An operator deleting the organization also removes its audit history.
  if not exists (select 1 from public.organizations where id = target_org) then return null; end if;
  select jsonb_object_agg(key, jsonb_build_object('from', before_row->key, 'to', after_row->key))
    into details
    from jsonb_object_keys(before_row || after_row) as field(key)
    where key not in ('id', 'org_id', 'user_id', 'version', 'created_by', 'created_at', 'updated_by', 'updated_at', 'token_hash')
      and before_row->key is distinct from after_row->key;
  if details is not null then
    insert into public.audit_log(org_id, actor_id, action, entity_type, entity_id, changes)
    values (target_org, auth.uid(), lower(tg_op), tg_table_name, target_id, details);
  end if;
  return null;
end;
$$;

create trigger organizations_audit after insert or update on public.organizations
  for each row execute function private.audit_change();
create trigger assets_audit after insert or update or delete on public.assets
  for each row execute function private.audit_change();
create trigger follow_ups_audit after insert or update or delete on public.follow_ups
  for each row execute function private.audit_change();
create trigger memberships_audit after insert or update or delete on public.memberships
  for each row execute function private.audit_change();
create trigger invitations_audit after insert or update on public.invitations
  for each row execute function private.audit_change();
