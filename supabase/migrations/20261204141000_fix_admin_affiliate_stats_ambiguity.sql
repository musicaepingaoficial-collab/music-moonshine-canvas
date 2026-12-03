create or replace function public.admin_afiliados_stats()
returns table(
  afiliado_id uuid, user_id uuid, name text, email text, whatsapp text, code text,
  active boolean, commission_percent numeric, reward_months_granted integer,
  created_at timestamptz, last_conversion_at timestamptz,
  clicks bigint, signups bigint, pending bigint, conversions bigint,
  revenue numeric, commission_due numeric
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(), 'admin'::app_role) then
    raise exception 'forbidden';
  end if;

  return query
  select
    a.id,
    a.user_id,
    p.name,
    p.email,
    p.whatsapp,
    a.code,
    a.active,
    a.commission_percent,
    a.reward_months_granted,
    a.created_at,
    i.last_conversion_at,
    coalesce(c.clicks, 0),
    coalesce(i.signups, 0),
    coalesce(i.pending, 0),
    coalesce(i.conversions, 0),
    coalesce(r.revenue, 0)::numeric,
    case
      when s.commission_enabled then round(coalesce(r.revenue, 0)::numeric * a.commission_percent / 100, 2)
      else 0
    end
  from public.afiliados as a
  left join public.profiles as p on p.id = a.user_id
  cross join public.affiliate_program_settings as s
  left join (
    select ac.afiliado_id as aid, count(*)::bigint as clicks
    from public.afiliado_clicks as ac
    group by ac.afiliado_id
  ) as c on c.aid = a.id
  left join (
    select
      ind.afiliado_id as aid,
      count(*)::bigint as signups,
      count(*) filter (where ind.status = 'pending')::bigint as pending,
      count(*) filter (where ind.converted_at is not null)::bigint as conversions,
      max(ind.converted_at) as last_conversion_at
    from public.indicacoes as ind
    group by ind.afiliado_id
  ) as i on i.aid = a.id
  left join (
    select ind.afiliado_id as aid, sum(ass.price) as revenue
    from public.indicacoes as ind
    join public.assinaturas as ass on ass.id = ind.assinatura_id
    where ind.converted_at is not null
    group by ind.afiliado_id
  ) as r on r.aid = a.id
  order by coalesce(r.revenue, 0) desc, coalesce(c.clicks, 0) desc;
end $$;

grant execute on function public.admin_afiliados_stats() to authenticated;
