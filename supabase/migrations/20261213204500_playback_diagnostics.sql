create table if not exists public.playback_diagnostics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null check (event_type in (
    'recovery_attempt',
    'recovery_failed',
    'possible_unexpected_termination',
    'pwa_update_ready'
  )),
  track_id uuid null,
  reason text null,
  attempts integer null,
  details jsonb not null default '{}'::jsonb,
  user_agent text null,
  created_at timestamptz not null default now()
);

create index if not exists playback_diagnostics_created_at_idx
  on public.playback_diagnostics(created_at desc);
create index if not exists playback_diagnostics_user_id_idx
  on public.playback_diagnostics(user_id, created_at desc);

alter table public.playback_diagnostics enable row level security;

create policy "users insert own playback diagnostics"
  on public.playback_diagnostics for insert to authenticated
  with check (auth.uid() = user_id);

create policy "admins read playback diagnostics"
  on public.playback_diagnostics for select to authenticated
  using (public.has_role(auth.uid(), 'admin'));

grant insert, select on public.playback_diagnostics to authenticated;
