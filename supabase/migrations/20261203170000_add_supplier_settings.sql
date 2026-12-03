ALTER TABLE public.site_settings
  ADD COLUMN supplier_name text,
  ADD COLUMN supplier_cpf text,
  ADD COLUMN supplier_trade_name text,
  ADD COLUMN supplier_address text,
  ADD COLUMN supplier_email text,
  ADD COLUMN supplier_phone text;

COMMENT ON COLUMN public.site_settings.supplier_name IS 'Nome civil do fornecedor pessoa física exibido nos documentos legais';
COMMENT ON COLUMN public.site_settings.supplier_cpf IS 'CPF do fornecedor pessoa física exibido nos documentos legais';
COMMENT ON COLUMN public.site_settings.supplier_trade_name IS 'Marca ou nome comercial usado pela plataforma';
COMMENT ON COLUMN public.site_settings.supplier_address IS 'Endereço físico completo do fornecedor exibido nos documentos legais';
COMMENT ON COLUMN public.site_settings.supplier_email IS 'E-mail público de atendimento do fornecedor';
COMMENT ON COLUMN public.site_settings.supplier_phone IS 'Telefone público de atendimento do fornecedor';
