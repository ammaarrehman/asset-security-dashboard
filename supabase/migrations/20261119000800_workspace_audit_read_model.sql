-- Store only the audit fields needed for follow-up, even when a raw record contains free-text secrets.
create function private.audit_details(p_entity text, p_before jsonb, p_after jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(key, case when key in ('notes', 'note', 'owner', 'os') then '{"changed":true}'::jsonb
    else jsonb_build_object('from', p_before->key, 'to', p_after->key) end), '{}'::jsonb)
  from jsonb_object_keys(p_before || p_after) as field(key)
  where p_before->key is distinct from p_after->key and key = any(case p_entity
    when 'organizations' then array['name', 'review_window_days']
    when 'assets' then array['name', 'type', 'endpoint', 'patch', 'backup', 'reviewed', 'assigned_to', 'notes', 'owner', 'os']
    when 'follow_ups' then array['asset_id', 'category', 'status', 'assigned_to', 'due_on', 'note']
    when 'memberships' then array['role']
    when 'invitations' then array['role', 'expires_at', 'accepted_at', 'revoked_at']
    else array[]::text[] end)
$$;

-- Remove old raw notes, email addresses and other unneeded fields from existing entries.
update public.audit_log a set changes = private.audit_details(a.entity_type,
  (select coalesce(jsonb_object_agg(key, value->'from') filter (where value->'from' <> 'null'::jsonb), '{}'::jsonb)
    from jsonb_each(a.changes)),
  (select coalesce(jsonb_object_agg(key, value->'to') filter (where value->'to' <> 'null'::jsonb), '{}'::jsonb)
    from jsonb_each(a.changes)));

alter table public.audit_log add column actor_label text, add column entity_label text;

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
      (select name from public.archived_devices where org_id = target_org and id = (target_row->>'asset_id')::uuid))
    when 'memberships' then (select display_name from public.profiles where user_id = target_id)
    else target_row->>'name' end;
  insert into public.audit_log(org_id, actor_id, actor_label, action, entity_type, entity_id, entity_label, changes)
    values (target_org, performed_by, (select display_name from public.profiles where user_id = performed_by),
      case when tg_table_name = 'assets' and tg_op = 'DELETE' then 'archive' else lower(tg_op) end,
      tg_table_name, target_id, target_label, details);
  return null;
end;
$$;

create function public.audit_page(p_org uuid, p_before_at timestamptz default null,
  p_before_id bigint default null, p_limit integer default 26)
returns setof public.audit_log
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role(p_org, array['admin']::public.member_role[]);
  if (p_before_at is null) <> (p_before_id is null) or p_limit is null or p_limit not between 1 and 51 then
    raise exception 'Invalid audit page' using errcode = '22023';
  end if;
  return query select a.* from public.audit_log a where a.org_id = p_org
    and (p_before_at is null or (a.at, a.id) < (p_before_at, p_before_id))
    order by a.at desc, a.id desc limit p_limit;
end;
$$;
revoke execute on function public.audit_page(uuid, timestamptz, bigint, integer) from public, anon;
grant execute on function public.audit_page(uuid, timestamptz, bigint, integer) to authenticated;
