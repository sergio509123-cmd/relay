create table if not exists connections (
  id text primary key,
  owner_sub text not null,
  platform text not null,
  account_name text not null default '',
  account_id text not null default '',
  access_token text not null default '',
  refresh_token text not null default '',
  token_expires_at timestamptz,
  meta jsonb not null default '{}'::jsonb,
  demo boolean not null default false,
  connected_at timestamptz not null default now(),
  unique (owner_sub, platform)
);

create index if not exists connections_owner_idx on connections (owner_sub);

create table if not exists uploads (
  id text primary key,
  owner_sub text not null,
  title text not null,
  description text not null default '',
  tags text[] not null default '{}',
  scheduled_at timestamptz,
  video_name text not null default '',
  video_size bigint not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists uploads_owner_idx on uploads (owner_sub, created_at desc);

create table if not exists upload_targets (
  id text primary key,
  upload_id text not null references uploads (id) on delete cascade,
  platform text not null,
  status text not null default 'pending',
  error_message text,
  external_id text,
  external_url text,
  updated_at timestamptz not null default now()
);

create index if not exists upload_targets_upload_idx on upload_targets (upload_id);
