ALTER TABLE public.repertorios
  ADD COLUMN ready_zip_enabled boolean NOT NULL DEFAULT false;

INSERT INTO storage.buckets (id, name, public)
VALUES ('repertorio-zips', 'repertorio-zips', false);

CREATE POLICY "Admins manage private repertoire ZIPs"
ON storage.objects FOR ALL TO authenticated
USING (bucket_id = 'repertorio-zips' AND public.has_role(auth.uid(), 'admin'::public.app_role))
WITH CHECK (bucket_id = 'repertorio-zips' AND public.has_role(auth.uid(), 'admin'::public.app_role));
