ALTER TABLE public.site_settings
  ADD COLUMN landing_page_content jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD CONSTRAINT site_settings_landing_content_object
    CHECK (jsonb_typeof(landing_page_content) = 'object');
