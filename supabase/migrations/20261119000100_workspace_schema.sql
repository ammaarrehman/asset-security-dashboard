-- Local rollback during development: reset the isolated project to the preceding migration.
create schema private;
create extension if not exists pgcrypto with schema extensions;

create type public.member_role as enum ('admin', 'worker', 'viewer');
create type public.device_type as enum ('Laptop', 'Desktop', 'Server', 'Mobile', 'Network', 'Other');
create type public.endpoint_state as enum ('Enabled', 'Missing', 'Unknown');
create type public.patch_state as enum ('Up to date', 'Overdue', 'Unknown');
create type public.backup_state as enum ('Enabled', 'Disabled', 'Unknown');
create type public.finding_category as enum ('endpoint', 'patch', 'backup', 'missing', 'review');
create type public.finding_kind as enum ('gap', 'unknown');
create type public.follow_up_status as enum ('open', 'in_progress', 'blocked', 'done');

-- The editor counts UTF-16 units for device text. Follow-up notes count code points.
create function private.utf16_length(value text) returns integer
language sql immutable strict set search_path = '' as $$
  select char_length(value) + char_length(regexp_replace(value, U&'[^\+010000-\+10FFFF]', '', 'g'))
$$;
create function private.trim_text(value text) returns text
language sql immutable strict set search_path = '' as $$
  select btrim(value, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')
$$;

create domain public.line100 as text check (
  value = private.trim_text(value) and private.utf16_length(value) <= 100 and value !~ '[\x01-\x1f\x7f]'
);
create domain public.note600 as text check (
  value = private.trim_text(value) and char_length(value) <= 600 and value !~ '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]'
);

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name public.line100 not null check (name <> ''),
  review_window_days integer not null default 90 check (review_window_days between 30 and 365),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);

create table public.profiles (
  user_id uuid primary key references auth.users on delete cascade,
  display_name public.line100 not null check (char_length(display_name) between 1 and 80)
);

create table public.memberships (
  org_id uuid not null references public.organizations on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  role public.member_role not null,
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid,
  primary key (org_id, user_id)
);
create index memberships_user_idx on public.memberships (user_id, org_id);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations on delete cascade,
  email text not null check (email = lower(btrim(email)) and char_length(email) <= 254
    and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  role public.member_role not null,
  token_hash bytea not null unique check (octet_length(token_hash) = 32),
  invited_by uuid,
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default (clock_timestamp() + interval '7 days'),
  accepted_at timestamptz,
  accepted_by uuid,
  revoked_at timestamptz,
  check ((accepted_at is null) = (accepted_by is null)),
  check (accepted_at is null or revoked_at is null)
);
create unique index invitations_one_pending on public.invitations (org_id, email)
  where accepted_at is null and revoked_at is null;

create table public.assets (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations on delete cascade,
  name public.line100 not null check (name <> ''),
  type public.device_type not null,
  os public.line100 not null default '',
  owner public.line100 not null default '',
  endpoint public.endpoint_state not null default 'Unknown',
  patch public.patch_state not null default 'Unknown',
  backup public.backup_state not null default 'Unknown',
  reviewed date check (reviewed between date '0001-01-01' and date '9999-12-31'),
  notes public.note600 not null default '' check (private.utf16_length(notes) <= 600),
  assigned_to uuid,
  version bigint not null default 1,
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid,
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid,
  unique (org_id, id),
  foreign key (org_id, assigned_to) references public.memberships on delete set null (assigned_to)
);
create index assets_assignee_idx on public.assets (org_id, assigned_to);

create table public.follow_ups (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  asset_id uuid not null,
  category public.finding_category not null,
  status public.follow_up_status not null default 'open',
  assigned_to uuid,
  due_on date check (due_on between date '0001-01-01' and date '9999-12-31'),
  note public.note600 not null default '',
  version bigint not null default 1,
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid,
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid,
  foreign key (org_id, asset_id) references public.assets (org_id, id) on delete cascade,
  foreign key (org_id, assigned_to) references public.memberships on delete set null (assigned_to)
);
create unique index follow_ups_one_active on public.follow_ups (org_id, asset_id, category) where status <> 'done';
create index follow_ups_assignee_idx on public.follow_ups (org_id, assigned_to);

create table public.finding_states (
  org_id uuid not null,
  asset_id uuid not null,
  category public.finding_category not null,
  kind public.finding_kind not null,
  code text not null,
  evidence jsonb not null,
  first_recorded_at timestamptz not null,
  changed_at timestamptz not null,
  resolved_at timestamptz,
  reopened boolean not null default false,
  primary key (org_id, asset_id, category),
  foreign key (org_id, asset_id) references public.assets (org_id, id) on delete cascade
);
create index finding_states_recent_idx on public.finding_states (org_id, changed_at desc);

create table public.finding_events (
  id bigint generated always as identity primary key,
  org_id uuid not null,
  asset_id uuid not null,
  category public.finding_category not null,
  at timestamptz not null,
  actor_id uuid,
  transition text not null check (transition in ('recorded', 'changed', 'resolved', 'reopened')),
  kind public.finding_kind not null,
  code text not null,
  evidence jsonb not null,
  foreign key (org_id, asset_id, category) references public.finding_states on delete cascade
);
create index finding_events_recent_idx on public.finding_events (org_id, at desc, id desc);

create table public.audit_log (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.organizations on delete cascade,
  at timestamptz not null default clock_timestamp(),
  actor_id uuid,
  action text not null,
  entity_type text not null,
  entity_id uuid not null,
  changes jsonb not null
);
create index audit_recent_idx on public.audit_log (org_id, at desc, id desc);
