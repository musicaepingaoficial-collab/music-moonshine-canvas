import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const downloadRequestCounts = new Map<string, { count: number; resetAt: number }>();
// Proteção contra rajadas automatizadas, não uma cota de downloads do assinante.
// 300 lotes permitem preparar até 6.000 músicas por minuto por usuário.
const DOWNLOAD_REQUEST_LIMIT_PER_MINUTE = 300;
const MAX_FILES_PER_REQUEST = 20;

function checkDownloadRequestRateLimit(userId: string): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const entry = downloadRequestCounts.get(userId);

  if (!entry || now > entry.resetAt) {
    downloadRequestCounts.set(userId, { count: 1, resetAt: now + 60_000 });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (entry.count >= DOWNLOAD_REQUEST_LIMIT_PER_MINUTE) {
    console.log("[Download:rateLimited]", { userId, count: entry.count });
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  entry.count++;
  return { allowed: true, retryAfterSeconds: 0 };
}

async function isAdminUser(supabase: any, userId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });

  if (error) {
    console.error("[Download:roleCheckError]", error);
    return false;
  }

  return Boolean(data);
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Não autenticado" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const token = authHeader.replace("Bearer ", "");
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Token inválido" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const isAdmin = await isAdminUser(supabase, user.id);
    const body = await req.json().catch(() => ({}));

    if (body.action === "report-error") {
      const allowedStages = new Set(["preparing", "downloading", "saving"]);
      const stage = allowedStages.has(body.stage) ? body.stage : "unknown";
      const safeText = (value: unknown, maxLength: number) => String(value ?? "")
        .replace(/(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, "$1 <REDACTED>")
        .replace(/https?:\/\/\S+/gi, "<url>")
        .slice(0, maxLength);
      console.error("[Download:clientError]", {
        stage,
        code: safeText(body.code, 80),
        message: safeText(body.technicalMessage, 300),
        totalFiles: Math.max(0, Math.min(1000, Number(body.totalFiles) || 0)),
        totalBytes: Math.max(0, Number(body.totalBytes) || 0),
        directToDisk: Boolean(body.directToDisk),
        browser: safeText(body.browser, 30),
        platform: safeText(body.platform, 60),
      });
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!isAdmin) {
      const { data: subscription } = await supabase
        .from("assinaturas")
        .select("*")
        .eq("user_id", user.id)
        .eq("status", "active")
        .neq("plan", "trial")
        .limit(1)
        .maybeSingle();

      if (!subscription) {
        return new Response(JSON.stringify({ error: "Assinatura ativa necessária para download" }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      if (subscription.expires_at && new Date(subscription.expires_at) < new Date()) {
        console.log("[Download:subscriptionExpired]", { userId: user.id, expiresAt: subscription.expires_at });
        await supabase
          .from("assinaturas")
          .update({ status: "expired" })
          .eq("id", subscription.id);

        return new Response(JSON.stringify({ error: "Sua assinatura expirou. Renove para continuar baixando." }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    if (body.action === "ready-zip") {
      const json = (value: object, status: number) => new Response(JSON.stringify(value), {
        status, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
      const id = String(body.repertoireId ?? "");
      if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
        return json({ error: "Repertório inválido." }, 400);
      }
      if (!checkDownloadRequestRateLimit(user.id).allowed) {
        return json({ error: "Aguarde um momento antes de solicitar outro ZIP." }, 429);
      }
      const { data: repertoire, error } = await supabase.from("repertorios")
        .select("id,name,user_id,ready_zip_enabled").eq("id", id).maybeSingle();
      if (error || !repertoire?.ready_zip_enabled || !repertoire.user_id || !await isAdminUser(supabase, repertoire.user_id)) {
        return json({ error: "Este repertório não tem um ZIP pronto disponível." }, 404);
      }
      const fileName = String(repertoire.name || "repertorio").replace(/[^\p{L}\p{N} ._-]/gu, "_").trim().slice(0, 120);
      const { data: signed, error: signError } = await supabase.storage.from("repertorio-zips")
        .createSignedUrl(`${repertoire.id}.zip`, 3600, { download: `${fileName || "repertorio"}.zip` });
      if (signError || !signed?.signedUrl) {
        return json({ error: "ZIP pronto indisponível. Use as outras opções de download." }, 404);
      }
      return json({ url: signed.signedUrl }, 200);
    }

    const { musicaIds } = body;

    if (!musicaIds || !Array.isArray(musicaIds) || musicaIds.length === 0) {
      return new Response(JSON.stringify({ error: "IDs de músicas necessários" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (musicaIds.length > MAX_FILES_PER_REQUEST && !isAdmin) {
      return new Response(JSON.stringify({ error: "Máximo 20 músicas por download" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!isAdmin) {
      const rateLimit = checkDownloadRequestRateLimit(user.id);
      if (!rateLimit.allowed) {
        return new Response(JSON.stringify({
          error: `Muitas solicitações em pouco tempo. Aguarde ${rateLimit.retryAfterSeconds} segundos e tente novamente.`,
          retry_after_seconds: rateLimit.retryAfterSeconds,
        }), {
          status: 429,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json",
            "Retry-After": String(rateLimit.retryAfterSeconds),
          },
        });
      }
    }

    console.log("[Download:processing]", { userId: user.id, count: musicaIds.length, isAdmin });

    const { data: musicas, error: fetchError } = await supabase
      .from("musicas")
      .select("id, title, artist, file_url, subfolder")
      .in("id", musicaIds);

    if (fetchError || !musicas || musicas.length === 0) {
      return new Response(JSON.stringify({ error: "Músicas não encontradas" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const downloadRecords = musicas.map((musica: any) => ({
      user_id: user.id,
      musica_id: musica.id,
    }));
    await supabase.from("downloads").insert(downloadRecords);

    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    const urls = musicas.map((m: any) => ({
      id: m.id,
      title: m.title,
      artist: m.artist,
      url: m.file_url || null,
      subfolder: m.subfolder || null,
      expires_at: expiresAt,
    }));

    console.log("[Download:success]", { userId: user.id, files: urls.length, isAdmin });

    return new Response(JSON.stringify({ files: urls }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("[Download:error]", error);
    return new Response(JSON.stringify({ error: "Erro interno" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
