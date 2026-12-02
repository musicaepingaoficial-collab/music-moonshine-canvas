import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { rateLimit } from "../_shared/rate-limit.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  // Accept either service-role (cron) or a signed-in user JWT — blocks anonymous internet callers.
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  let authenticatedUserId: string | null = null;
  if (token !== serviceRoleKey) {
    const authClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
    );
    const { data, error } = await authClient.auth.getUser(token);
    if (error || !data?.user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    authenticatedUserId = data.user.id;
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      serviceRoleKey
    );

    // Usuários alimentam a série por amostragem. Uma janela global impede que
    // uma conta autenticada crie milhares de métricas ou alertas em sequência.
    if (authenticatedUserId) {
      const sampleLimit = await rateLimit(supabase, "usage-metrics:global", 60, 1);
      if (!sampleLimit.allowed) {
        return new Response(JSON.stringify({ success: true, sampled: false }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }



    // Call the database function to record metric
    await supabase.rpc("record_usage_metric");

    // Also check if we need to send an alert
    const { data: onlineCount } = await supabase
      .from("online_users")
      .select("count", { count: "exact", head: true });
    
    const count = onlineCount || 0;

    if (count >= 40) {
      // Send push notification to admins
      await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/send-admin-push`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
        },
        body: JSON.stringify({
          type: "test", // Using test type to bypass normal filters if needed
          title: "⚠️ Alerta de Tráfego Alto",
          body: `O sistema atingiu ${count} usuários simultâneos. Próximo do limite de segurança (50).`,
          url: "/admin",
        }),
      });
    }

    return new Response(JSON.stringify({ success: true, count }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
