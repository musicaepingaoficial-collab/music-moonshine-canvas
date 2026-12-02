CREATE OR REPLACE FUNCTION public.get_public_sales_repertorios()
RETURNS TABLE (
  id uuid,
  name text,
  cover_url text,
  created_at timestamptz,
  badge_text text,
  badge_bg_color text,
  badge_text_color text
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
    r.badge_text_color
  FROM public.repertorios r
  WHERE r.cover_url IS NOT NULL
    AND public.has_role(r.user_id, 'admin'::public.app_role)
  ORDER BY r.featured DESC NULLS LAST, r.created_at DESC
  LIMIT 4;
$$;

REVOKE ALL ON FUNCTION public.get_public_sales_repertorios() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_sales_repertorios() TO anon, authenticated;
