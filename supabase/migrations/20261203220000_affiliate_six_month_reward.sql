alter table public.afiliados
  add column six_month_reward_granted_at timestamptz;

create unique index indicacoes_one_affiliate_per_referred_user_idx
  on public.indicacoes (referred_user_id)
  where referred_user_id is not null;

comment on column public.afiliados.six_month_reward_granted_at is
  'Data em que o benefício único de seis meses por dez conversões foi concedido.';
