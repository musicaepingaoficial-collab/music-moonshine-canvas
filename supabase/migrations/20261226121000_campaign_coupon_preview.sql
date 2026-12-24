CREATE FUNCTION public.get_campaign_coupon()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object('code', c.codigo, 'percent', c.desconto_percentual)
  FROM public.cupons AS c
  WHERE c.codigo = (
    SELECT upper(trim(s.landing_page_content->>'coupon'))
    FROM public.site_settings AS s
    ORDER BY s.updated_at DESC
    LIMIT 1
  )
    AND c.ativo
    AND c.desconto_percentual > 0 AND c.desconto_percentual < 100
    AND (c.data_expiracao IS NULL OR c.data_expiracao > now())
    AND (c.uso_limite IS NULL OR c.uso_limite = 0 OR coalesce(c.uso_atual, 0) < c.uso_limite)
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_campaign_coupon() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_campaign_coupon() TO anon, authenticated;
