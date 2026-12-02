-- Converte o antigo módulo de PDFs em catálogo de repertórios ZIP no Google Drive.
-- A exclusão dos dados antigos foi autorizada porque compras e PDFs não serão mantidos.
TRUNCATE TABLE public.pdf_purchases, public.pdfs;

ALTER TABLE public.pdfs
  ALTER COLUMN file_path DROP NOT NULL,
  ALTER COLUMN access_type SET DEFAULT 'paid'::public.pdf_access_type,
  ADD COLUMN drive_file_id TEXT NOT NULL;

ALTER TABLE public.pdfs
  ADD CONSTRAINT pdfs_drive_file_id_not_blank CHECK (btrim(drive_file_id) <> ''),
  ADD CONSTRAINT pdfs_paid_zip_price_positive CHECK (price > 0),
  ADD CONSTRAINT pdfs_paid_zip_only CHECK (access_type = 'paid'::public.pdf_access_type);

COMMENT ON TABLE public.pdfs IS
  'Catálogo de repertórios ZIP vendidos individualmente; nome mantido por compatibilidade.';
COMMENT ON COLUMN public.pdfs.drive_file_id IS
  'ID do arquivo ZIP compartilhado no Google Drive.';
COMMENT ON COLUMN public.pdfs.file_path IS
  'Coluna legada do antigo armazenamento de PDFs; não utilizada para repertórios ZIP.';

CREATE OR REPLACE FUNCTION public.has_pdf_access(_user_id UUID, _pdf_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    public.has_role(_user_id, 'admin'::app_role)
    OR EXISTS (
      SELECT 1
      FROM public.pdf_purchases purchase
      JOIN public.pdfs product ON product.id = purchase.pdf_id
      WHERE purchase.user_id = _user_id
        AND purchase.pdf_id = _pdf_id
        AND purchase.status = 'approved'
        AND product.active = true
    );
$$;

REVOKE ALL ON FUNCTION public.has_pdf_access(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_pdf_access(UUID, UUID) TO authenticated, service_role;
