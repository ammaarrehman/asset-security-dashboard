-- Operational deletion retains a small device reference and the existing finding timeline.
-- Organization erasure cascades to retained references, findings, events and audit entries.
create table public.archived_devices (
  org_id uuid not null references public.organizations on delete cascade,
  id uuid not null,
  name public.line100 not null,
  type public.device_type not null,
  archived_at timestamptz not null default clock_timestamp(),
  primary key (org_id, id)
);
alter table public.archived_devices enable row level security;
alter table public.archived_devices force row level security;
create policy archived_devices_read on public.archived_devices for select to authenticated
  using (private.org_role(org_id) is not null);
grant select on public.archived_devices to authenticated;

alter table public.finding_states drop constraint finding_states_org_id_asset_id_fkey;
alter table public.finding_states add foreign key (org_id) references public.organizations on delete cascade;

create function private.retain_deleted_device() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.organizations where id = old.org_id) then
    insert into public.archived_devices(org_id, id, name, type) values (old.org_id, old.id, old.name, old.type);
  end if;
  return old;
end;
$$;
create trigger assets_retain before delete on public.assets
  for each row execute function private.retain_deleted_device();

create function public.finding_history_page(p_org uuid, p_after_asset uuid default null,
  p_after_category public.finding_category default null, p_limit integer default 250)
returns table (asset_id uuid, category public.finding_category, first_recorded_at timestamptz,
  changed_at timestamptz, resolved_at timestamptz, reopened boolean, evidence jsonb,
  archived_name text, archived_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role(p_org, array['admin','worker','viewer']::public.member_role[]);
  if (p_after_asset is null) <> (p_after_category is null) or p_limit is null or p_limit not between 1 and 250 then
    raise exception 'Invalid finding history page' using errcode = '22023';
  end if;
  return query select s.asset_id, s.category, s.first_recorded_at, s.changed_at, s.resolved_at, s.reopened, s.evidence,
    a.name::text, a.archived_at from public.finding_states s left join public.archived_devices a
    on (a.org_id, a.id) = (s.org_id, s.asset_id) where s.org_id = p_org
    and (p_after_asset is null or (s.asset_id, s.category) > (p_after_asset, p_after_category))
    order by s.asset_id, s.category limit p_limit;
end;
$$;
revoke execute on function public.finding_history_page(uuid, uuid, public.finding_category, integer) from public, anon;
grant execute on function public.finding_history_page(uuid, uuid, public.finding_category, integer) to authenticated;

create function private.reconcile_review_findings() returns integer
language plpgsql set search_path = '' as $$
declare
  workspace record;
  device public.assets;
  utc_day date := (statement_timestamp() at time zone 'UTC')::date;
  events integer := 0;
begin
  -- The same organization lock is used by writes, refreshes and review-window changes.
  -- Skip busy workspaces and let the next hourly run catch up.
  for workspace in select id, review_window_days from public.organizations order by id for update skip locked loop
    for device in
      select a.* from public.assets a
      left join public.finding_states s on (s.org_id, s.asset_id, s.category) = (a.org_id, a.id, 'review'::public.finding_category)
      cross join lateral (select case
        when a.reviewed is null then 'review_missing'
        when a.reviewed > utc_day then 'review_future'
        when a.reviewed < utc_day - workspace.review_window_days then 'review_overdue'
      end as code) expected
      where a.org_id = workspace.id
        and expected.code is distinct from case when s.resolved_at is null then s.code end
    loop
      events := events + private.sync_device_findings(device, workspace.review_window_days);
    end loop;
  end loop;
  return events;
end;
$$;
revoke execute on function private.reconcile_review_findings() from public, anon, authenticated;

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('workspace-reconcile-review-findings', '5 * * * *', 'select private.reconcile_review_findings()');
