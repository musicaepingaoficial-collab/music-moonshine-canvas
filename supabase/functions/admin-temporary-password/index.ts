import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

const json = (body: Record<string, unknown>, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, "Content-Type": "application/json" },
});

const escapeHtml = (value: string) => value
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&#039;");

const generatePassword = () => {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const alphabet = `${letters}${digits}`;
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  const chars = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]);
  chars[0] = letters[bytes[0] % letters.length];
  chars[1] = digits[bytes[1] % digits.length];
  return `Mp-${chars.slice(0, 4).join("")}-${chars.slice(4).join("")}`;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return json({ error: "Não autorizado" }, 401);

  const url = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const callerClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
  const token = authHeader.slice("Bearer ".length);
  const { data: claims, error: claimsError } = await callerClient.auth.getClaims(token);
  const callerId = claims?.claims?.sub as string | undefined;
  if (claimsError || !callerId) return json({ error: "Sessão inválida" }, 401);

  const admin = createClient(url, serviceKey);
  const { data: isAdmin, error: roleError } = await admin.rpc("has_role", {
    _user_id: callerId,
    _role: "admin",
  });
  if (roleError || !isAdmin) return json({ error: "Acesso restrito ao administrador" }, 403);

  let body: { target_user_id?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Requisição inválida" }, 400);
  }

  const targetUserId = body.target_user_id;
  if (!targetUserId || !/^[0-9a-f-]{36}$/i.test(targetUserId)) return json({ error: "Usuário inválido" }, 400);
  if (targetUserId === callerId) return json({ error: "Use a área Minha Conta para alterar sua própria senha" }, 400);

  const { data: targetData, error: targetError } = await admin.auth.admin.getUserById(targetUserId);
  const target = targetData?.user;
  if (targetError || !target?.email) return json({ error: "Cliente não encontrado ou sem e-mail" }, 404);

  const temporaryPassword = generatePassword();
  const createdAt = new Date().toISOString();
  const { error: updateError } = await admin.auth.admin.updateUserById(targetUserId, {
    password: temporaryPassword,
    user_metadata: {
      ...target.user_metadata,
      temporary_password_active: true,
      temporary_password_created_at: createdAt,
    },
  });
  if (updateError) return json({ error: "Não foi possível definir a senha temporária" }, 500);

  let emailSent = false;
  let emailWarning: string | null = null;
  try {
    const name = typeof target.user_metadata?.name === "string" ? target.user_metadata.name.split(" ")[0] : "";
    const emailResponse = await fetch(`${url}/functions/v1/send-email`, {
      method: "POST",
      headers: { Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        to: target.email,
        subject: "Sua senha temporária - Música e Pinga",
        html: `
          <h2>Nova senha de acesso</h2>
          <p>Olá${name ? ` ${escapeHtml(name)}` : ""}, uma senha temporária foi criada para sua conta.</p>
          <p style="font-size:20px"><strong>${escapeHtml(temporaryPassword)}</strong></p>
          <p>Acesse <a href="https://musicaepinga.com.br/login">musicaepinga.com.br/login</a> usando seu e-mail e essa senha.</p>
          <p>Ao entrar, você poderá criar outra senha ou continuar usando esta.</p>
          <p style="font-size:13px;color:#666">Se você não solicitou ajuda, entre em contato com nosso suporte.</p>
        `,
      }),
    });
    emailSent = emailResponse.ok;
    if (!emailResponse.ok) emailWarning = "A senha foi alterada, mas o e-mail não pôde ser enviado. Envie-a manualmente ao cliente.";
  } catch {
    emailWarning = "A senha foi alterada, mas o e-mail não pôde ser enviado. Envie-a manualmente ao cliente.";
  }

  await admin.from("admin_access_logs").insert({
    admin_id: callerId,
    target_user_id: targetUserId,
    action: "set_temporary_password",
    details: { email_sent: emailSent, created_at: createdAt },
  });

  return json({
    ok: true,
    temporary_password: temporaryPassword,
    email: target.email,
    email_sent: emailSent,
    warning: emailWarning,
  });
});
