INSERT INTO public.planos (slug, name, price, duration_days, active, description)
VALUES
  ('mensal', 'Mensal', 19.90, 30, true, 'Acesso completo por 30 dias'),
  ('semestral', 'Semestral', 79.90, 180, true, 'Acesso completo por 6 meses'),
  ('anual', 'Anual', 99.90, 365, true, 'Acesso completo por 1 ano com discografias')
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  price = EXCLUDED.price,
  duration_days = EXCLUDED.duration_days,
  active = EXCLUDED.active,
  description = EXCLUDED.description;

UPDATE public.planos
SET active = false
WHERE slug NOT IN ('mensal', 'semestral', 'anual', 'discografias');

DROP FUNCTION IF EXISTS public.get_public_sales_repertorios();

CREATE FUNCTION public.get_public_sales_repertorios()
RETURNS TABLE (
  id uuid,
  name text,
  cover_url text,
  created_at timestamptz,
  badge_text text,
  badge_bg_color text,
  badge_text_color text,
  track_count bigint,
  track_examples text[]
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    r.id,
    r.name,
    r.cover_url,
    r.created_at,
    r.badge_text,
    r.badge_bg_color,
    r.badge_text_color,
    count(rm.id) AS track_count,
    (array_agg(concat_ws(' — ', m.title, m.artist) ORDER BY rm.created_at)
      FILTER (WHERE m.id IS NOT NULL))[1:3] AS track_examples
  FROM public.repertorios r
  LEFT JOIN public.repertorio_musicas rm ON rm.repertorio_id = r.id
  LEFT JOIN public.musicas m ON m.id = rm.musica_id
  WHERE r.cover_url IS NOT NULL
    AND public.has_role(r.user_id, 'admin'::public.app_role)
  GROUP BY r.id
  ORDER BY r.featured DESC NULLS LAST, r.created_at DESC
  LIMIT 4;
$$;

REVOKE ALL ON FUNCTION public.get_public_sales_repertorios() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_sales_repertorios() TO anon, authenticated;
