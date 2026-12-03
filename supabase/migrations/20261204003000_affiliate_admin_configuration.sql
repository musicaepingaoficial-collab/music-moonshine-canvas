alter table public.afiliados add column active boolean not null default true;

create table public.affiliate_program_settings (
  id smallint primary key default 1 check (id = 1),
  enabled boolean not null default true,
  referrals_per_reward integer not null default 2 check (referrals_per_reward > 0),
  months_per_reward integer not null default 1 check (months_per_reward > 0),
  bonus_interval integer not null default 10 check (bonus_interval > 0),
  bonus_months integer not null default 6 check (bonus_months >= 0),
  require_approved_payment boolean not null default true,
  commission_enabled boolean not null default true,
  default_commission_percent numeric not null default 10 check (default_commission_percent between 0 and 100),
  offer_text text not null default 'A cada 2 assinantes você ganha 1 mês. A cada 10, recebe mais 6 meses de bônus.',
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

insert into public.affiliate_program_settings (id) values (1);
alter table public.affiliate_program_settings enable row level security;
create policy "Authenticated read affiliate settings" on public.affiliate_program_settings
  for select to authenticated using (true);
create policy "Admins manage affiliate settings" on public.affiliate_program_settings
  for all to authenticated using (public.has_role(auth.uid(), 'admin'::app_role))
  with check (public.has_role(auth.uid(), 'admin'::app_role));

create table public.affiliate_reward_events (
  id uuid primary key default gen_random_uuid(),
  afiliado_id uuid not null references public.afiliados(id) on delete cascade,
  indicacao_id uuid references public.indicacoes(id) on delete set null,
  months_delta integer not null,
  referral_count integer,
  event_type text not null check (event_type in ('automatic', 'manual')),
  reason text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create unique index affiliate_reward_events_indicacao_auto_idx
  on public.affiliate_reward_events(indicacao_id) where event_type = 'automatic' and indicacao_id is not null;
create index affiliate_reward_events_affiliate_idx on public.affiliate_reward_events(afiliado_id, created_at desc);
alter table public.affiliate_reward_events enable row level security;
create policy "Affiliates view own reward events" on public.affiliate_reward_events
  for select to authenticated using (
    exists (select 1 from public.afiliados a where a.id = afiliado_id and a.user_id = auth.uid())
    or public.has_role(auth.uid(), 'admin'::app_role)
  );
create policy "Admins manage reward events" on public.affiliate_reward_events
  for all to authenticated using (public.has_role(auth.uid(), 'admin'::app_role))
  with check (public.has_role(auth.uid(), 'admin'::app_role));
grant select on public.affiliate_program_settings, public.affiliate_reward_events to authenticated;
grant all on public.affiliate_program_settings, public.affiliate_reward_events to service_role;

drop function public.admin_afiliados_stats();
create function public.admin_afiliados_stats()
returns table(
  afiliado_id uuid, user_id uuid, name text, email text, whatsapp text, code text,
  active boolean, commission_percent numeric, reward_months_granted integer,
  created_at timestamptz, last_conversion_at timestamptz,
  clicks bigint, signups bigint, pending bigint, conversions bigint,
  revenue numeric, commission_due numeric
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(), 'admin'::app_role) then raise exception 'forbidden'; end if;
  return query
  select a.id, a.user_id, p.name, p.email, p.whatsapp, a.code, a.active,
    a.commission_percent, a.reward_months_granted, a.created_at,
    i.last_conversion_at, coalesce(c.clicks,0), coalesce(i.signups,0),
    coalesce(i.pending,0), coalesce(i.conversions,0), coalesce(r.revenue,0)::numeric,
    case when s.commission_enabled then round(coalesce(r.revenue,0)::numeric * a.commission_percent / 100, 2) else 0 end
  from public.afiliados a
  left join public.profiles p on p.id=a.user_id
  cross join public.affiliate_program_settings s
  left join (select afiliado_id aid,count(*)::bigint clicks from public.afiliado_clicks group by afiliado_id)c on c.aid=a.id
  left join (select afiliado_id aid,count(*)::bigint signups,
    count(*) filter(where status='pending')::bigint pending,
    count(*) filter(where converted_at is not null)::bigint conversions,
    max(converted_at) last_conversion_at from public.indicacoes group by afiliado_id)i on i.aid=a.id
  left join (select ind.afiliado_id aid,sum(ass.price) revenue from public.indicacoes ind
    join public.assinaturas ass on ass.id=ind.assinatura_id where ind.converted_at is not null group by ind.afiliado_id)r on r.aid=a.id
  order by coalesce(r.revenue,0) desc, coalesce(c.clicks,0) desc;
end $$;
grant execute on function public.admin_afiliados_stats() to authenticated;

create function public.admin_adjust_affiliate_months(_afiliado_id uuid, _months integer, _reason text)
returns void language plpgsql security definer set search_path=public as $$
declare _user_id uuid; _subscription public.assinaturas%rowtype; _base timestamptz;
begin
  if not public.has_role(auth.uid(),'admin'::app_role) then raise exception 'forbidden'; end if;
  if _months = 0 or length(trim(coalesce(_reason,''))) < 3 then raise exception 'Informe meses e motivo'; end if;
  select user_id into _user_id from public.afiliados where id=_afiliado_id;
  if _user_id is null then raise exception 'Afiliado não encontrado'; end if;
  select * into _subscription from public.assinaturas where user_id=_user_id and status='active'
    order by created_at desc limit 1 for update;
  if _subscription.id is null then
    if _months < 0 then raise exception 'Não há assinatura para reduzir'; end if;
    insert into public.assinaturas(user_id,plan,status,price,starts_at,expires_at)
      values(_user_id,'mensal','active',0,now(),now()+make_interval(months=>_months));
  elsif _subscription.expires_at is null then raise exception 'Acesso vitalício não pode ser ajustado em meses';
  else
    _base := greatest(_subscription.expires_at, now());
    update public.assinaturas set expires_at=greatest(now(),_base+make_interval(months=>_months)) where id=_subscription.id;
  end if;
  insert into public.affiliate_reward_events(afiliado_id,months_delta,event_type,reason,created_by)
    values(_afiliado_id,_months,'manual',trim(_reason),auth.uid());
end $$;
grant execute on function public.admin_adjust_affiliate_months(uuid,integer,text) to authenticated;

create function public.admin_reassign_pending_referral(
  _indicacao_id uuid,
  _new_affiliate_code text,
  _reason text
)
returns void language plpgsql security definer set search_path=public as $$
declare
  _new_affiliate_id uuid;
  _old_affiliate_id uuid;
  _converted_at timestamptz;
begin
  if not public.has_role(auth.uid(),'admin'::app_role) then raise exception 'forbidden'; end if;
  if length(trim(coalesce(_reason,''))) < 3 then raise exception 'Informe o motivo da correção'; end if;

  select afiliado_id, converted_at into _old_affiliate_id, _converted_at
  from public.indicacoes where id = _indicacao_id for update;
  if _old_affiliate_id is null then raise exception 'Indicação não encontrada'; end if;
  if _converted_at is not null then raise exception 'Indicação convertida não pode ser reatribuída'; end if;

  select id into _new_affiliate_id from public.afiliados
  where upper(code) = upper(trim(_new_affiliate_code)) and active = true;
  if _new_affiliate_id is null then raise exception 'Código de afiliado ativo não encontrado'; end if;
  if _new_affiliate_id = _old_affiliate_id then raise exception 'A indicação já pertence a este afiliado'; end if;

  update public.indicacoes set afiliado_id = _new_affiliate_id where id = _indicacao_id;
  insert into public.affiliate_reward_events(afiliado_id, indicacao_id, months_delta, event_type, reason, created_by)
  values(
    _new_affiliate_id,
    _indicacao_id,
    0,
    'manual',
    format('Indicação reatribuída de %s. Motivo: %s', _old_affiliate_id, trim(_reason)),
    auth.uid()
  );
end $$;
grant execute on function public.admin_reassign_pending_referral(uuid,text,text) to authenticated;
