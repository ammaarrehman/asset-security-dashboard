-- Supabase Auth calls this before a public user can be created.
-- The submitted value is an untrusted SHA-256 proof of the invitation token.
-- Membership still requires a signed-in, confirmed matching email and the raw token.
create function private.before_workspace_signup(event jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  signup_email text := lower(btrim(event #>> '{user,email}'));
  proof text := event #>> '{user,user_metadata,invite_proof}';
begin
  if signup_email is not null and proof ~ '^[0-9a-f]{64}$' and exists (
    select 1 from public.invitations
    where email = signup_email and token_hash = decode(proof, 'hex')
      and revoked_at is null and accepted_at is null and expires_at > statement_timestamp()
  ) then
    return '{}'::jsonb;
  end if;
  return '{"error":{"http_code":403,"message":"A current workspace invitation is required."}}'::jsonb;
end;
$$;

revoke all on function private.before_workspace_signup(jsonb) from public, anon, authenticated;
grant usage on schema private to supabase_auth_admin;
grant execute on function private.before_workspace_signup(jsonb) to supabase_auth_admin;

create function private.remove_signup_proof() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.raw_user_meta_data := new.raw_user_meta_data - 'invite_proof';
  return new;
end;
$$;
revoke all on function private.remove_signup_proof() from public, anon, authenticated;
create trigger strip_workspace_signup_proof before insert on auth.users
  for each row execute function private.remove_signup_proof();
