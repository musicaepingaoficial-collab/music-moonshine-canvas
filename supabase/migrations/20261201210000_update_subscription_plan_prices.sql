-- Atualiza somente os preços de venda dos planos de assinatura.
-- Assinaturas e pagamentos já existentes preservam o valor registrado.
UPDATE public.planos
SET price = CASE slug
  WHEN 'mensal' THEN 19.90
  WHEN 'trimestral' THEN 47.00
  WHEN 'anual' THEN 97.00
  WHEN 'vitalicio' THEN 147.00
  ELSE price
END
WHERE slug IN ('mensal', 'trimestral', 'anual', 'vitalicio');
