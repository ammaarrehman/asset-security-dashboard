create or replace function public.create_invitation(p_org uuid, p_email text, p_role public.member_role)
returns table (invitation_id uuid, token text) language plpgsql security definer set search_path = '' as $$
declare
  email_address text := lower(btrim(p_email));
begin
  perform private.require_role(p_org, array['admin']::public.member_role[], true);
  if exists (
    select 1 from public.memberships m join auth.users u on u.id = m.user_id
    where m.org_id = p_org and lower(btrim(u.email)) = email_address
  ) then
    raise exception 'This person is already a member of this organization. Manage their access in Members.'
      using errcode = 'P4202';
  end if;
  return query select * from private.issue_invitation(p_org, email_address, p_role);
end;
$$;
