create table public.meta_purchase_deliveries (
  payment_id text primary key,
  event_id text not null unique,
  event_time timestamptz not null,
  status text not null check (status in ('processing', 'sent', 'failed')),
  attempts integer not null default 1 check (attempts > 0),
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz
);

alter table public.meta_purchase_deliveries enable row level security;
grant all on public.meta_purchase_deliveries to service_role;

create function public.claim_meta_purchase_delivery(
  p_payment_id text,
  p_event_id text,
  p_event_time timestamptz
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  affected_rows integer := 0;
begin
  insert into public.meta_purchase_deliveries(payment_id, event_id, event_time, status)
  values (p_payment_id, p_event_id, p_event_time, 'processing')
  on conflict (payment_id) do nothing;

  if found then
    return true;
  end if;

  update public.meta_purchase_deliveries
  set status = 'processing',
      attempts = attempts + 1,
      last_error = null,
      updated_at = now()
  where payment_id = p_payment_id
    and (
      status = 'failed'
      or (status = 'processing' and updated_at < now() - interval '5 minutes')
    );
  get diagnostics affected_rows = row_count;
  return affected_rows > 0;
end;
$$;

create function public.mark_meta_purchase_sent(p_payment_id text) returns void
language sql
security definer
set search_path = public
as $$
  update public.meta_purchase_deliveries
  set status = 'sent', sent_at = now(), updated_at = now(), last_error = null
  where payment_id = p_payment_id;
$$;

create function public.mark_meta_purchase_failed(p_payment_id text, p_error text) returns void
language sql
security definer
set search_path = public
as $$
  update public.meta_purchase_deliveries
  set status = 'failed', last_error = left(coalesce(p_error, 'unknown'), 500), updated_at = now()
  where payment_id = p_payment_id and status <> 'sent';
$$;

revoke all on function public.claim_meta_purchase_delivery(text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.mark_meta_purchase_sent(text) from public, anon, authenticated;
revoke all on function public.mark_meta_purchase_failed(text, text) from public, anon, authenticated;
grant execute on function public.claim_meta_purchase_delivery(text, text, timestamptz) to service_role;
grant execute on function public.mark_meta_purchase_sent(text) to service_role;
grant execute on function public.mark_meta_purchase_failed(text, text) to service_role;

alter table public.assinaturas add column mp_payment_id text;
create unique index assinaturas_mp_payment_id_uidx
  on public.assinaturas(mp_payment_id)
  where mp_payment_id is not null;

create function public.activate_paid_subscription_once(
  p_user_id uuid,
  p_plan text,
  p_price numeric,
  p_starts_at timestamptz,
  p_expires_at timestamptz,
  p_payment_id text
) returns table(subscription_id uuid, activated boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  existing_id uuid;
  new_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  select id into existing_id
  from public.assinaturas
  where mp_payment_id = p_payment_id;

  if existing_id is not null then
    return query select existing_id, false;
    return;
  end if;

  update public.assinaturas
  set status = 'inactive'
  where user_id = p_user_id and status = 'active';

  insert into public.assinaturas(user_id, plan, status, price, starts_at, expires_at, mp_payment_id)
  values (p_user_id, p_plan, 'active', p_price, p_starts_at, p_expires_at, p_payment_id)
  returning id into new_id;

  return query select new_id, true;
end;
$$;

revoke all on function public.activate_paid_subscription_once(uuid, text, numeric, timestamptz, timestamptz, text)
  from public, anon, authenticated;
grant execute on function public.activate_paid_subscription_once(uuid, text, numeric, timestamptz, timestamptz, text)
  to service_role;
