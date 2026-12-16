DROP POLICY IF EXISTS "Administradores podem ler visualizacoes da pagina de vendas"
ON public.sales_page_views;

CREATE POLICY "Administradores podem ler visualizacoes da pagina de vendas"
ON public.sales_page_views
FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role));
