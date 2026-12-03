-- Short-lived checkout sessions only: no names, contact details, IPs or fingerprints.
create table public.checkout_presence (
  session_id uuid primary key,
  heartbeat_token uuid not null default gen_random_uuid(),
  created_at timestamptz not null default clock_timestamp(),
  last_seen_at timestamptz not null default clock_timestamp()
);
create index checkout_presence_last_seen_idx on public.checkout_presence (last_seen_at);
create index checkout_presence_created_idx on public.checkout_presence (created_at);
alter table public.checkout_presence enable row level security;
-- No client policies: all access goes through the bounded RPC below.
revoke all on public.checkout_presence from public, anon, authenticated;

create function public.heartbeat_checkout_presence(p_session_id uuid, p_token uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamptz := clock_timestamp();
  v_session public.checkout_presence%rowtype;
  v_count integer;
begin
  if p_session_id is null then
    raise exception 'Missing anonymous session' using errcode = '22023';
  end if;
  -- Serialize admission and cleanup so concurrent anonymous calls cannot bypass caps.
  perform pg_catalog.pg_advisory_xact_lock(726410203);
  delete from public.checkout_presence
    where last_seen_at < v_now - interval '90 seconds'
       or created_at < v_now - interval '30 minutes';

  select * into v_session from public.checkout_presence where session_id = p_session_id;
  if found then
    if p_token is distinct from v_session.heartbeat_token then
      raise exception 'Invalid presence token' using errcode = '42501';
    end if;
    -- Repeated requests cannot extend presence faster than the heartbeat cadence.
    if v_session.last_seen_at <= v_now - interval '20 seconds' then
      update public.checkout_presence set last_seen_at = v_now where session_id = p_session_id;
    end if;
  else
    -- Bounded storage and admission; idle sessions are pruned on the next request.
    -- This limits abuse without storing IP addresses or fingerprinting visitors.
    if (select count(*) from public.checkout_presence) >= 500
       or (select count(*) from public.checkout_presence where created_at >= v_now - interval '1 minute') >= 120 then
      return jsonb_build_object('token', null, 'active_count', 0);
    end if;
    insert into public.checkout_presence(session_id, created_at, last_seen_at)
      values (p_session_id, v_now, v_now) returning * into v_session;
  end if;

  -- Require a subsequent heartbeat after 30 seconds, rather than counting opens.
  select count(*)::integer into v_count from public.checkout_presence
    where last_seen_at >= v_now - interval '90 seconds'
      and last_seen_at >= created_at + interval '30 seconds';
  return jsonb_build_object('token', v_session.heartbeat_token, 'active_count', v_count);
end;
$$;
revoke all on function public.heartbeat_checkout_presence(uuid, uuid) from public;
grant execute on function public.heartbeat_checkout_presence(uuid, uuid) to anon, authenticated;

comment on function public.heartbeat_checkout_presence(uuid, uuid) is
  'Approximate recent checkout sessions, not unique people or purchases. Anonymous clients cannot be made Sybil-proof without additional verification. No PII stored; TTL 90s; maximum lifetime 30m; bounded admission/storage.';
