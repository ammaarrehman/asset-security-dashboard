-- Revert locally by resetting to the schema migration.
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;

-- Supabase defaults can also be global to the migration role.
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from public, anon, authenticated;
alter default privileges in schema public revoke all on sequences from public, anon, authenticated;
alter default privileges in schema private revoke execute on functions from public, anon, authenticated;

create function private.org_role(p_org uuid) returns public.member_role
language sql stable security definer set search_path = '' as $$
  select role from public.memberships where org_id = p_org and user_id = (select auth.uid())
$$;
grant execute on function private.org_role(uuid) to authenticated;

create function private.require_role(p_org uuid, p_roles public.member_role[], p_lock boolean default false)
returns public.member_role language plpgsql security definer set search_path = '' as $$
declare
  caller_role public.member_role;
begin
  caller_role := private.org_role(p_org);
  if caller_role is null or not (caller_role = any(p_roles)) then
    raise exception 'Workspace access denied' using errcode = '42501';
  end if;
  if p_lock then
    perform 1 from public.organizations where id = p_org for update;
    -- The membership can change while this request waits for the organization lock.
    caller_role := private.org_role(p_org);
    if caller_role is null or not (caller_role = any(p_roles)) then
      raise exception 'Workspace access denied' using errcode = '42501';
    end if;
  end if;
  return caller_role;
end;
$$;

-- Write access is through the checked API functions. There are no direct write grants or policies.
alter table public.organizations enable row level security;
alter table public.organizations force row level security;
create policy organizations_read on public.organizations for select to authenticated
  using (private.org_role(id) is not null);

alter table public.memberships enable row level security;
alter table public.memberships force row level security;
create policy memberships_read on public.memberships for select to authenticated
  using (user_id = (select auth.uid()) or private.org_role(org_id) in ('admin', 'worker'));

alter table public.profiles enable row level security;
alter table public.profiles force row level security;
create policy profiles_read on public.profiles for select to authenticated
  using (user_id = (select auth.uid()) or exists (
    select 1 from public.memberships m
    where m.user_id = profiles.user_id and private.org_role(m.org_id) in ('admin', 'worker')
  ));

alter table public.assets enable row level security;
alter table public.assets force row level security;
create policy assets_read on public.assets for select to authenticated
  using (private.org_role(org_id) in ('admin', 'worker'));

alter table public.follow_ups enable row level security;
alter table public.follow_ups force row level security;
create policy follow_ups_read on public.follow_ups for select to authenticated
  using (private.org_role(org_id) in ('admin', 'worker'));

alter table public.finding_states enable row level security;
alter table public.finding_states force row level security;
create policy finding_states_read on public.finding_states for select to authenticated
  using (private.org_role(org_id) is not null);

alter table public.finding_events enable row level security;
alter table public.finding_events force row level security;
create policy finding_events_read on public.finding_events for select to authenticated
  using (private.org_role(org_id) in ('admin', 'worker'));

alter table public.invitations enable row level security;
alter table public.invitations force row level security;
create policy invitations_read on public.invitations for select to authenticated
  using (private.org_role(org_id) = 'admin');

alter table public.audit_log enable row level security;
alter table public.audit_log force row level security;
create policy audit_log_read on public.audit_log for select to authenticated
  using (private.org_role(org_id) = 'admin');

grant select on public.organizations, public.profiles, public.memberships, public.assets, public.follow_ups,
  public.finding_states, public.finding_events, public.audit_log to authenticated;
grant select (id, org_id, email, role, invited_by, created_at, expires_at, accepted_at, accepted_by, revoked_at)
  on public.invitations to authenticated;

create function private.guard_assignment(p_org uuid, p_assignee uuid) returns void
language plpgsql set search_path = '' as $$
begin
  if p_assignee is not null and not exists (
    select 1 from public.memberships
    where org_id = p_org and user_id = p_assignee and role in ('admin', 'worker')
  ) then
    raise exception 'Assignee must be an Admin or Worker of this workspace' using errcode = '23514';
  end if;
end;
$$;

create function private.stamp_record() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform private.guard_assignment(new.org_id, new.assigned_to);
  if tg_table_name = 'assets' then
    if new.reviewed > (statement_timestamp() at time zone 'UTC')::date then
      raise exception 'Review date cannot be in the future' using errcode = '23514';
    end if;
  end if;
  if tg_op = 'INSERT' then
    new.version := 1;
    new.created_at := clock_timestamp();
    new.created_by := auth.uid();
  else
    if (new.id, new.org_id, new.created_at, new.created_by)
        is distinct from (old.id, old.org_id, old.created_at, old.created_by) then
      raise exception 'Record identity and creator are immutable' using errcode = '23514';
    end if;
    new.version := old.version + 1;
  end if;
  new.updated_at := clock_timestamp();
  new.updated_by := auth.uid();
  return new;
end;
$$;

create function private.guard_follow_up_scope() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.asset_id, new.category) is distinct from (old.asset_id, old.category) then
    raise exception 'Follow-up scope is immutable' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger assets_stamp before insert or update on public.assets
  for each row execute function private.stamp_record();
create trigger follow_up_scope before update on public.follow_ups
  for each row execute function private.guard_follow_up_scope();
create trigger follow_ups_stamp before insert or update on public.follow_ups
  for each row execute function private.stamp_record();

create function private.guard_admin_membership() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if (new.org_id, new.user_id) is distinct from (old.org_id, old.user_id) then
      raise exception 'Membership identity is immutable' using errcode = '23514';
    end if;
    if new.role = old.role then return new; end if;
  end if;
  perform 1 from public.organizations where id = old.org_id for update;
  -- The organization itself may be deleted by the operator.
  if found and old.role = 'admin' and not exists (
    select 1 from public.memberships where org_id = old.org_id and user_id <> old.user_id and role = 'admin'
  ) then
    raise exception 'A workspace must keep an Admin' using errcode = '23514';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
create trigger membership_guard before update or delete on public.memberships
  for each row execute function private.guard_admin_membership();

create function private.create_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  display text := private.trim_text(regexp_replace(coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1), ''),
    '[\x01-\x1f\x7f]', '', 'g'));
begin
  insert into public.profiles(user_id, display_name)
  values (new.id, coalesce(nullif(private.trim_text(left(display, 50)), ''), 'Member'));
  return new;
end;
$$;
create trigger workspace_profile after insert on auth.users
  for each row execute function private.create_profile();
