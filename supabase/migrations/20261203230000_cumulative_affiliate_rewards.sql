alter table public.afiliados
  add column reward_months_granted integer not null default 0
  check (reward_months_granted >= 0);

-- Benefícios concedidos pela regra anterior não podem ser pagos novamente.
-- A regra antiga entregava um mês em cada conversão antes do vitalício.
update public.afiliados affiliate
set reward_months_granted = least(9, rewards.rewarded_count)
from (
  select afiliado_id, count(*)::integer as rewarded_count
  from public.indicacoes
  where status = 'rewarded'
  group by afiliado_id
) rewards
where rewards.afiliado_id = affiliate.id;

comment on column public.afiliados.reward_months_granted is
  'Total de meses cumulativos já adicionados à assinatura pelo programa de indicações.';
