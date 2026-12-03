-- Run against a local/test database after the presence migration. Always rolls back.
begin;
do $$
declare
  v_id uuid := gen_random_uuid();
  v_token uuid;
  v_result jsonb;
  v_seen timestamptz;
begin
  v_result := public.heartbeat_checkout_presence(v_id);
  v_token := (v_result->>'token')::uuid;
  if (v_result->>'active_count')::integer <> 0 then raise exception 'New opens must not count'; end if;
  begin
    perform public.heartbeat_checkout_presence(v_id, gen_random_uuid());
    raise exception 'Invalid token was accepted';
  exception when insufficient_privilege then null;
  end;
  select last_seen_at into v_seen from public.checkout_presence where session_id = v_id;
  perform public.heartbeat_checkout_presence(v_id, v_token);
  if (select last_seen_at from public.checkout_presence where session_id = v_id) <> v_seen then
    raise exception 'Rapid heartbeats bypassed throttle';
  end if;
  update public.checkout_presence set created_at = clock_timestamp() - interval '45 seconds',
    last_seen_at = clock_timestamp() - interval '31 seconds' where session_id = v_id;
  v_result := public.heartbeat_checkout_presence(v_id, v_token);
  if (v_result->>'active_count')::integer <> 1 then raise exception 'Mature heartbeat must count'; end if;
  insert into public.checkout_presence(session_id, created_at, last_seen_at)
    values(gen_random_uuid(), clock_timestamp() - interval '2 minutes', clock_timestamp() - interval '91 seconds');
  perform public.heartbeat_checkout_presence(v_id, v_token);
  if (select count(*) from public.checkout_presence) <> 1 then raise exception 'Expired sessions not pruned'; end if;
  update public.checkout_presence set created_at = clock_timestamp() - interval '31 minutes' where session_id = v_id;
  v_result := public.heartbeat_checkout_presence(v_id, v_token);
  if (v_result->>'active_count')::integer <> 0 or (v_result->>'token')::uuid = v_token then
    raise exception 'Expired lifetime was not replaced';
  end if;
  insert into public.checkout_presence(session_id) select gen_random_uuid() from generate_series(1,119);
  v_result := public.heartbeat_checkout_presence(gen_random_uuid());
  if v_result->>'token' is not null or (select count(*) from public.checkout_presence) <> 120 then
    raise exception 'Admission limit bypassed';
  end if;
end;
$$;
set local role anon;
do $$
begin
  begin
    perform session_id from public.checkout_presence;
    raise exception 'Anonymous clients can read sessions';
  exception when insufficient_privilege then null;
  end;
  perform public.heartbeat_checkout_presence(gen_random_uuid());
end;
$$;
rollback;
