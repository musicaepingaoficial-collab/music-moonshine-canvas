ALTER TABLE public.pixel_settings_secrets
  ADD COLUMN meta_ad_account_id text;

COMMENT ON COLUMN public.pixel_settings_secrets.meta_ad_account_id IS
  'ID da conta de anúncios Meta usada apenas no servidor para consultar Insights.';
