create table if not exists public.audio_stream_tokens (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  file_id text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists audio_stream_tokens_expires_at_idx
  on public.audio_stream_tokens (expires_at);

alter table public.audio_stream_tokens enable row level security;
revoke all on public.audio_stream_tokens from anon, authenticated;
grant all on public.audio_stream_tokens to service_role;

