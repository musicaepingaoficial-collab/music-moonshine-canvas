import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { encode as base64url } from "https://deno.land/std@0.168.0/encoding/base64url.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

let cachedGoogleAccessToken: { token: string; expiresAt: number } | null = null;
let lastTokenCleanupAt = 0;

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return base64url(bytes);
}

async function importPrivateKey(pem: string): Promise<CryptoKey> {
  const pemContents = pem
    .replace(/-----BEGIN PRIVATE KEY-----/, "")
    .replace(/-----END PRIVATE KEY-----/, "")
    .replace(/\n/g, "");
  const binaryDer = Uint8Array.from(atob(pemContents), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey("pkcs8", binaryDer, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
}

async function createGoogleJWT(serviceAccount: { client_email: string; private_key: string }): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const encoder = new TextEncoder();
  const headerB64 = base64url(encoder.encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const payloadB64 = base64url(encoder.encode(JSON.stringify({
    iss: serviceAccount.client_email,
    scope: "https://www.googleapis.com/auth/drive.readonly",
    aud: "https://oauth2.googleapis.com/token",
    exp: now + 3600,
    iat: now,
  })));
  const signingInput = `${headerB64}.${payloadB64}`;
  const key = await importPrivateKey(serviceAccount.private_key);
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, encoder.encode(signingInput));
  return `${signingInput}.${base64url(new Uint8Array(signature))}`;
}

async function getAccessToken(serviceAccount: { client_email: string; private_key: string }): Promise<string> {
  if (cachedGoogleAccessToken && cachedGoogleAccessToken.expiresAt > Date.now() + 60_000) {
    return cachedGoogleAccessToken.token;
  }
  const jwt = await createGoogleJWT(serviceAccount);
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${jwt}`,
  });
  if (!res.ok) throw new Error(`Failed to get access token: ${await res.text()}`);
  const payload = await res.json();
  cachedGoogleAccessToken = {
    token: payload.access_token,
    expiresAt: Date.now() + Math.max(60, Number(payload.expires_in) || 3600) * 1000,
  };
  return cachedGoogleAccessToken.token;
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

    if (req.method === "GET" || req.method === "HEAD") {
      const rawToken = new URL(req.url).searchParams.get("token");
      if (!rawToken) {
        return new Response(JSON.stringify({ error: "Token de áudio ausente" }), {
          status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: streamToken } = await supabase
        .from("audio_stream_tokens")
        .select("user_id, file_id, expires_at")
        .eq("token_hash", await sha256(rawToken))
        .gt("expires_at", new Date().toISOString())
        .maybeSingle();
      if (!streamToken) {
        return new Response(JSON.stringify({ error: "Link de áudio inválido ou expirado" }), {
          status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: activeSub } = await supabase
        .from("assinaturas")
        .select("id")
        .eq("user_id", streamToken.user_id)
        .eq("status", "active")
        .neq("plan", "trial")
        .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
        .limit(1)
        .maybeSingle();
      if (!activeSub) {
        return new Response(JSON.stringify({ error: "Assinatura ativa necessária" }), {
          status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const serviceAccountKey = Deno.env.get("GOOGLE_SERVICE_ACCOUNT_KEY");
      if (!serviceAccountKey) throw new Error("Google Drive não configurado");
      const accessToken = await getAccessToken(JSON.parse(serviceAccountKey));
      const range = req.headers.get("range");
      const driveHeaders: Record<string, string> = { Authorization: `Bearer ${accessToken}` };
      if (range) driveHeaders.Range = range;
      const driveRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${streamToken.file_id}?alt=media`,
        { method: req.method, headers: driveHeaders },
      );
      if (!driveRes.ok && driveRes.status !== 206) {
        console.error("Drive range stream error:", driveRes.status);
        return new Response(JSON.stringify({ error: "Falha ao obter arquivo" }), {
          status: driveRes.status === 416 ? 416 : 502,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const headers: Record<string, string> = {
        ...corsHeaders,
        "Content-Type": driveRes.headers.get("content-type") || "audio/mpeg",
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, no-store",
      };
      const contentRange = driveRes.headers.get("content-range");
      const contentLength = driveRes.headers.get("content-length");
      if (contentRange) headers["Content-Range"] = contentRange;
      if (contentLength) headers["Content-Length"] = contentLength;
      return new Response(req.method === "HEAD" ? null : driveRes.body, {
        status: driveRes.status,
        headers,
      });
    }

    const body = await req.json();
    const { action } = body;

    // Authentication is required for every Drive operation.
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Não autenticado" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const token = authHeader.replace("Bearer ", "").trim();
    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: `Bearer ${token}` } } }
    );
    const { data: userData, error: authError } = await userClient.auth.getUser(token);
    const user = userData?.user;

    if (authError || !user) {
      console.error("[google-drive] Erro de autenticação:", authError?.message || "Usuário não encontrado");
      return new Response(JSON.stringify({
        error: "Token inválido ou sessão expirada",
      }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Check if user has an active paid subscription
    const { data: activeSub } = await supabase
      .from("assinaturas")
      .select("id")
      .eq("user_id", user.id)
      .eq("status", "active")
      .neq("plan", "trial")
      .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
      .limit(1)
      .maybeSingle();

    const isPaidUser = !!activeSub;
    if (!isPaidUser) {
      return new Response(JSON.stringify({ error: "Assinatura ativa necessária" }), {
        status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const GOOGLE_SERVICE_ACCOUNT_KEY = Deno.env.get("GOOGLE_SERVICE_ACCOUNT_KEY");
    if (!GOOGLE_SERVICE_ACCOUNT_KEY) {
      return new Response(JSON.stringify({ error: "Google Drive não configurado" }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const serviceAccount = JSON.parse(GOOGLE_SERVICE_ACCOUNT_KEY);

    if (action === "stream") {
      const { fileId } = body;
      if (!fileId) {
        return new Response(JSON.stringify({ error: "fileId obrigatório" }), {
          status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: catalogTrack } = await supabase
        .from("musicas")
        .select("id")
        .eq("file_url", fileId)
        .maybeSingle();
      if (!catalogTrack) {
        return new Response(JSON.stringify({ error: "Arquivo não encontrado no catálogo" }), {
          status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const accessToken = await getAccessToken(serviceAccount);

      // Fetch the file content from Google Drive
      const driveRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );

      if (!driveRes.ok) {
        const err = await driveRes.text();
        console.error("Drive stream error:", err);
        return new Response(JSON.stringify({ error: "Falha ao obter arquivo" }), {
          status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Get content type from Drive response
      const contentType = driveRes.headers.get("content-type") || "audio/mpeg";

      // Stream the audio back to client
      return new Response(driveRes.body, {
        status: 200,
        headers: {
          ...corsHeaders,
          "Content-Type": contentType,
          "Cache-Control": "public, max-age=3600",
        },
      });
    }

    if (action === "stream-url") {
      const { fileId } = body;
      if (!fileId) {
        return new Response(JSON.stringify({ error: "fileId obrigatório" }), {
          status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (Date.now() - lastTokenCleanupAt > 60 * 60 * 1000) {
        lastTokenCleanupAt = Date.now();
        const { error: cleanupError } = await supabase
          .from("audio_stream_tokens")
          .delete()
          .lt("expires_at", new Date().toISOString());
        if (cleanupError) console.warn("Falha ao limpar tokens de áudio expirados:", cleanupError.message);
      }
      const { data: catalogTrack } = await supabase
        .from("musicas")
        .select("id")
        .eq("file_url", fileId)
        .maybeSingle();
      if (!catalogTrack) {
        return new Response(JSON.stringify({ error: "Arquivo não encontrado no catálogo" }), {
          status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const streamToken = randomToken();
      const { error: insertError } = await supabase.from("audio_stream_tokens").insert({
        token_hash: await sha256(streamToken),
        user_id: user.id,
        file_id: fileId,
        expires_at: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
      });
      if (insertError) throw insertError;
      const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
      return new Response(JSON.stringify({
        url: `${supabaseUrl}/functions/v1/google-drive?token=${encodeURIComponent(streamToken)}`,
      }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "select-drive") {
      const { data: drives } = await supabase
        .from("google_drives")
        .select("*")
        .eq("status", "online")
        .order("usage_percent", { ascending: true })
        .limit(1);

      return new Response(JSON.stringify({ drive: drives?.[0] || null }), {
        status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ error: "Ação inválida" }), {
      status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Google Drive error:", error);
    return new Response(JSON.stringify({ error: "Erro interno" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
