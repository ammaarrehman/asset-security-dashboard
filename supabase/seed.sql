-- Fictional local development accounts only. Never apply this seed to a hosted project.
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
select ('00000000-0000-4000-8001-' || lpad(num::text, 12, '0'))::uuid,
  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  handle || '@example.test',
  extensions.crypt('Fictional workspace test passphrase', extensions.gen_salt('bf', 4)),
  case when handle <> 'unconfirmed' then now() end,
  '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('display_name', display),
  now(), now(), '', '', '', ''
from (values
  (1, 'admin-a', 'Avery Admin'), (2, 'admin-a-peer', 'Avery Backup Admin'),
  (3, 'worker-a', 'Avery Worker'), (4, 'worker-a-peer', 'Avery Second Worker'),
  (5, 'viewer-a', 'Avery Viewer'), (6, 'admin-b', 'Birch Admin'),
  (7, 'worker-b', 'Birch Worker'), (8, 'viewer-b', 'Birch Viewer'),
  (9, 'outsider', 'Fictional Outsider'), (10, 'invitee', 'Fictional Invitee'), (11, 'unconfirmed', 'Unconfirmed Invitee')
) as fixtures(num, handle, display);

insert into auth.identities(provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select id::text, id, jsonb_build_object('sub', id::text, 'email', email, 'email_verified', email_confirmed_at is not null),
  'email', now(), now(), now()
from auth.users where id::text like '00000000-0000-4000-8001-%' and email like '%@example.test';

insert into public.organizations(id, name) values
  ('00000000-0000-4000-8002-000000000001', 'Avery Literacy'),
  ('00000000-0000-4000-8002-000000000002', 'Birch Food Project');

-- Test-only settings for the shared fictional fixture. Hosted projects require explicit approval.
insert into private.work_limits (org_id, org_burst, org_per_minute, actor_burst, actor_per_minute,
  active_ticket_limit, retained_ticket_limit, org_note_limit, ticket_note_limit, work_audit_limit, reason,
  org_daily_units, actor_daily_units, active_per_creator)
select id, 256, 120, 256, 120, 500, 2500, 2000, 100, 12000, 'Fictional browser and API fixtures',
  12000, 6000, 500
from public.organizations where id in (
  '00000000-0000-4000-8002-000000000001', '00000000-0000-4000-8002-000000000002'
);

insert into public.memberships(org_id, user_id, role)
select ('00000000-0000-4000-8002-' || lpad(org::text, 12, '0'))::uuid,
  ('00000000-0000-4000-8001-' || lpad(person::text, 12, '0'))::uuid, permission::public.member_role
from (values
  (1,1,'admin'), (1,2,'admin'), (1,3,'worker'), (1,4,'worker'), (1,5,'viewer'),
  (2,6,'admin'), (2,7,'worker'), (2,8,'viewer'), (2,2,'viewer')
) as team(org, person, permission);

insert into public.assets(id, org_id, name, type, os, owner, endpoint, patch, backup, reviewed, notes, assigned_to) values
  ('00000000-0000-4000-8003-000000000001', '00000000-0000-4000-8002-000000000001',
    'Avery Intake Laptop', 'Laptop', 'Windows 11', 'Intake', 'Enabled', 'Overdue', 'Enabled',
    (now() at time zone 'UTC')::date, 'Fictional staff-only note', '00000000-0000-4000-8001-000000000003'),
  ('00000000-0000-4000-8003-000000000002', '00000000-0000-4000-8002-000000000001',
    'Avery Reception Laptop', 'Laptop', 'Windows 11', 'Intake', 'Unknown', 'Up to date', 'Enabled',
    (now() at time zone 'UTC')::date - 60, 'Fictional staff-only note', '00000000-0000-4000-8001-000000000004'),
  ('00000000-0000-4000-8003-000000000003', '00000000-0000-4000-8002-000000000002',
    'Birch Dispatch Tablet', 'Mobile', 'iPadOS', 'Dispatch', 'Unknown', 'Overdue', 'Disabled',
    null, 'Fictional staff-only note', '00000000-0000-4000-8001-000000000007');

insert into public.follow_ups(id, org_id, asset_id, category, assigned_to) values
  ('00000000-0000-4000-8004-000000000001', '00000000-0000-4000-8002-000000000001', '00000000-0000-4000-8003-000000000001',
    'patch', '00000000-0000-4000-8001-000000000003'),
  ('00000000-0000-4000-8004-000000000002', '00000000-0000-4000-8002-000000000001', '00000000-0000-4000-8003-000000000002',
    'missing', '00000000-0000-4000-8001-000000000004'),
  ('00000000-0000-4000-8004-000000000003', '00000000-0000-4000-8002-000000000002', '00000000-0000-4000-8003-000000000003',
    'backup', '00000000-0000-4000-8001-000000000007');

-- Undated ticket notes exercise the legacy activity presentation.
insert into public.work_ticket_notes (org_id, ticket_id, body) values
  ('00000000-0000-4000-8002-000000000001', '00000000-0000-4000-8004-000000000001', 'Arrange a review'),
  ('00000000-0000-4000-8002-000000000001', '00000000-0000-4000-8004-000000000002', 'Confirm the recorded controls'),
  ('00000000-0000-4000-8002-000000000002', '00000000-0000-4000-8004-000000000003', 'Review backup records');

-- An expired invitation for the API denial test. The fixture token is public test data.
insert into public.invitations(org_id, email, role, token_hash, expires_at)
values ('00000000-0000-4000-8002-000000000002', 'invitee@example.test', 'viewer',
  extensions.digest(repeat('e', 64), 'sha256'), now() - interval '1 day');
