DO $$
DECLARE
  settings_id uuid;
BEGIN
  SELECT id
    INTO settings_id
    FROM public.pixel_settings_secrets
   ORDER BY updated_at DESC
   LIMIT 1;

  IF settings_id IS NULL THEN
    INSERT INTO public.pixel_settings_secrets (meta_ad_account_id, updated_at)
    VALUES ('act_960725696931571', now());
  ELSE
    UPDATE public.pixel_settings_secrets
       SET meta_ad_account_id = 'act_960725696931571',
           updated_at = now()
     WHERE id = settings_id;
  END IF;
END
$$;
