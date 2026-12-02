import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const jsonHeaders = { ...corsHeaders, "Content-Type": "application/json" };

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const auth = req.headers.get("Authorization");
    if (!auth) return new Response(JSON.stringify({ error: "Não autenticado" }), { status: 401, headers: jsonHeaders });
    const { data: { user }, error } = await supabase.auth.getUser(auth.replace("Bearer ", ""));
    if (error || !user) return new Response(JSON.stringify({ error: "Token inválido" }), { status: 401, headers: jsonHeaders });

    const { pdf_id } = await req.json();
    if (!pdf_id) return new Response(JSON.stringify({ error: "Identificador obrigatório" }), { status: 400, headers: jsonHeaders });

    const { data: hasAccess, error: accessError } = await supabase.rpc("has_pdf_access", { _user_id: user.id, _pdf_id: pdf_id });
    if (accessError) throw accessError;
    if (!hasAccess) return new Response(JSON.stringify({ error: "Compre este repertório para liberar o download" }), { status: 403, headers: jsonHeaders });

    const { data: product, error: productError } = await supabase
      .from("pdfs")
      .select("drive_file_id, title, active")
      .eq("id", pdf_id)
      .single();
    if (productError || !product?.drive_file_id || !product.active) {
      return new Response(JSON.stringify({ error: "Repertório indisponível" }), { status: 404, headers: jsonHeaders });
    }

    const fileId = encodeURIComponent(product.drive_file_id);
    const url = `https://drive.usercontent.google.com/download?id=${fileId}&export=download&confirm=t`;
    return new Response(JSON.stringify({ url, file_name: `${product.title}.zip` }), { status: 200, headers: jsonHeaders });
  } catch (error) {
    console.error("repertoire-download error", error);
    return new Response(JSON.stringify({ error: "Erro interno ao liberar o download" }), { status: 500, headers: jsonHeaders });
  }
});
