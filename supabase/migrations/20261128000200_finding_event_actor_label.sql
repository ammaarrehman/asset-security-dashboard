alter table public.finding_events add column actor_label text;

-- Keep pre-migration and system attribution unknown. Capture names only as new events are written.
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
  performed_by uuid := auth.uid();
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
    insert into public.finding_events(org_id, asset_id, category, at, actor_id, actor_label, transition, kind, code, evidence, provenance)
    values (prior.org_id, prior.asset_id, prior.category, prior.changed_at, performed_by,
      (select p.display_name from public.profiles p where p.user_id = performed_by),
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
