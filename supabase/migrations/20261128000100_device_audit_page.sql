-- Populated projects may prebuild this exact index concurrently before applying this migration.
create index if not exists audit_log_device_page_idx
  on public.audit_log (org_id, entity_id, at desc, id desc) where entity_type = 'assets';

-- A failed concurrent build can leave an invalid index with this name.
do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_index i
    where i.indexrelid = 'public.audit_log_device_page_idx'::regclass and i.indisvalid and i.indisready
      and pg_catalog.pg_get_indexdef(i.indexrelid) =
        'CREATE INDEX audit_log_device_page_idx ON public.audit_log USING btree (org_id, entity_id, at DESC, id DESC) WHERE (entity_type = ''assets''::text)'
  ) then
    raise exception 'Device audit index is invalid or has an unexpected definition';
  end if;
end;
$$;

create function public.device_audit_page(p_org uuid, p_asset uuid, p_before_at timestamptz default null,
  p_before_id text default null)
returns table (id text, at timestamptz, action text, actor_label text)
language plpgsql stable security definer set search_path = '' as $$
declare
  before_id bigint;
begin
  perform private.require_role(p_org, array['admin']::public.member_role[]);
  if (p_before_at is null) <> (p_before_id is null) then
    raise exception 'Invalid device audit cursor' using errcode = '22023';
  end if;
  if p_before_id is not null then
    if not pg_catalog.isfinite(p_before_at) or p_before_id !~ '^[0-9]{1,19}$' then
      raise exception 'Invalid device audit cursor' using errcode = '22023';
    end if;
    begin
      before_id := p_before_id::bigint;
    exception when numeric_value_out_of_range then
      raise exception 'Invalid device audit cursor' using errcode = '22023';
    end;
    if before_id <= 0 then
      raise exception 'Invalid device audit cursor' using errcode = '22023';
    end if;
  end if;

  if not exists (select 1 from public.assets d where (d.org_id, d.id) = (p_org, p_asset))
    and not exists (select 1 from public.archived_devices d where (d.org_id, d.id) = (p_org, p_asset)) then
    return;
  end if;

  -- Separate statements keep the cursor an index bound even with a generic query plan.
  if before_id is null then
    return query
      select a.id::text, a.at, a.action, a.actor_label from public.audit_log a
      where a.org_id = p_org and a.entity_id = p_asset and a.entity_type = 'assets'
      order by a.at desc, a.id desc limit 26;
  else
    return query
      select a.id::text, a.at, a.action, a.actor_label from public.audit_log a
      where a.org_id = p_org and a.entity_id = p_asset and a.entity_type = 'assets'
        and (a.at, a.id) < (p_before_at, before_id)
      order by a.at desc, a.id desc limit 26;
  end if;
end;
$$;

revoke execute on function public.device_audit_page(uuid, uuid, timestamptz, text) from public, anon, authenticated, service_role;
grant execute on function public.device_audit_page(uuid, uuid, timestamptz, text) to authenticated;
