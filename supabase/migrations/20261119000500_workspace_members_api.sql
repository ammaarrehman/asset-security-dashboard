-- Revert locally by resetting to the records API migration.
create function private.issue_invitation(p_org uuid, p_email text, p_role public.member_role)
returns table (invitation_id uuid, token text) language plpgsql set search_path = '' as $$
declare
  email_address text := lower(btrim(p_email));
  raw_token text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  update public.invitations set revoked_at = clock_timestamp()
    where org_id = p_org and email = email_address and accepted_at is null and revoked_at is null;
  return query
    insert into public.invitations(org_id, email, role, token_hash, invited_by)
    values (p_org, email_address, p_role, extensions.digest(raw_token, 'sha256'), auth.uid())
    returning id, raw_token;
end;
$$;

create function private.provision_organization(p_name public.line100, p_admin_email text)
returns table (org_id uuid, invitation_id uuid, token text)
language plpgsql set search_path = '' as $$
declare
  new_org uuid;
begin
  insert into public.organizations(name) values (p_name) returning id into new_org;
  return query select new_org, i.invitation_id, i.token from private.issue_invitation(new_org, p_admin_email, 'admin') i;
end;
$$;

create function public.create_invitation(p_org uuid, p_email text, p_role public.member_role)
returns table (invitation_id uuid, token text) language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_role(p_org, array['admin']::public.member_role[], true);
  return query select * from private.issue_invitation(p_org, p_email, p_role);
end;
$$;

create function public.preview_invitation(p_token text)
returns table (organization_name text, role public.member_role, email text)
language sql stable security definer set search_path = '' as $$
  select o.name::text, i.role, i.email
  from public.invitations i join public.organizations o on o.id = i.org_id
  where length(p_token) = 64 and i.token_hash = extensions.digest(p_token, 'sha256')
    and i.revoked_at is null and i.accepted_at is null and i.expires_at > statement_timestamp()
$$;

create function public.accept_invitation(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  email_address text;
  invitation public.invitations;
  target_org uuid;
  lookup_hash bytea;
begin
  if caller is null or p_token is null or length(p_token) <> 64 then
    raise exception 'Invitation is unavailable' using errcode = '42501';
  end if;
  lookup_hash := extensions.digest(p_token, 'sha256');
  select lower(email) into email_address from auth.users where id = caller and email_confirmed_at is not null for share;
  select org_id into target_org from public.invitations where token_hash = lookup_hash and email = email_address
    and accepted_at is null and revoked_at is null and expires_at > clock_timestamp();
  if not found then raise exception 'Invitation is unavailable' using errcode = '42501'; end if;
  perform 1 from public.organizations where id = target_org for update;
  select * into invitation from public.invitations where token_hash = lookup_hash and email = email_address
    and accepted_at is null and revoked_at is null and expires_at > clock_timestamp() for update;
  if not found or private.org_role(target_org) is not null then
    raise exception 'Invitation is unavailable' using errcode = '42501';
  end if;
  insert into public.memberships(org_id, user_id, role, created_by)
    values (invitation.org_id, caller, invitation.role, invitation.invited_by);
  update public.invitations set accepted_at = clock_timestamp(), accepted_by = caller where id = invitation.id;
  return invitation.org_id;
end;
$$;

create function public.revoke_invitation(p_org uuid, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_role(p_org, array['admin']::public.member_role[], true);
  update public.invitations set revoked_at = clock_timestamp() where org_id = p_org and id = p_id
    and revoked_at is null and accepted_at is null;
  if not found then raise exception 'Invitation is unavailable' using errcode = '42501'; end if;
end;
$$;

create function public.change_member_role(p_org uuid, p_user uuid, p_role public.member_role) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_role(p_org, array['admin']::public.member_role[], true);
  if p_user is not distinct from auth.uid() then
    raise exception 'You cannot change your own role' using errcode = '42501';
  end if;
  if p_role = 'viewer' then
    update public.assets set assigned_to = null where org_id = p_org and assigned_to = p_user;
    update public.follow_ups set assigned_to = null where org_id = p_org and assigned_to = p_user;
  end if;
  update public.memberships set role = p_role where org_id = p_org and user_id = p_user;
  if not found then raise exception 'Member is unavailable' using errcode = '42501'; end if;
end;
$$;

create function public.remove_member(p_org uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_role(p_org, array['admin']::public.member_role[], true);
  if p_user is not distinct from auth.uid() then
    raise exception 'Use the workspace leave action' using errcode = '42501';
  end if;
  delete from public.memberships where org_id = p_org and user_id = p_user;
  if not found then raise exception 'Member is unavailable' using errcode = '42501'; end if;
end;
$$;

create function public.leave_organization(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_role(p_org, array['admin','worker']::public.member_role[], true);
  delete from public.memberships where org_id = p_org and user_id = auth.uid();
end;
$$;

create function public.org_member_emails(p_org uuid) returns table (user_id uuid, email text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role(p_org, array['admin']::public.member_role[]);
  return query select m.user_id, u.email::text from public.memberships m join auth.users u on u.id = m.user_id
    where m.org_id = p_org;
end;
$$;

create function public.update_display_name(p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.memberships m where m.user_id = auth.uid() and m.role in ('admin', 'worker')
  ) then
    raise exception 'Profile update unavailable' using errcode = '42501';
  end if;
  update public.profiles set display_name = p_name where user_id = auth.uid();
end;
$$;

revoke execute on function
  public.create_invitation(uuid, text, public.member_role), public.preview_invitation(text),
  public.accept_invitation(text), public.revoke_invitation(uuid, uuid),
  public.change_member_role(uuid, uuid, public.member_role), public.remove_member(uuid, uuid),
  public.leave_organization(uuid), public.org_member_emails(uuid), public.update_display_name(text)
from public, anon, authenticated;
grant execute on function public.preview_invitation(text) to anon, authenticated;
grant execute on function
  public.create_invitation(uuid, text, public.member_role), public.accept_invitation(text),
  public.revoke_invitation(uuid, uuid), public.change_member_role(uuid, uuid, public.member_role),
  public.remove_member(uuid, uuid), public.leave_organization(uuid), public.org_member_emails(uuid),
  public.update_display_name(text)
to authenticated;

-- The only client-executable private function is the policy's membership lookup.
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.org_role(uuid) to authenticated;
