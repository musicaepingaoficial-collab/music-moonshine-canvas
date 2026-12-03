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
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  const numbers = Array.from(bytes, (byte) => String(byte % 10)).join("");
  return `Music@${numbers}`;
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
        useTemplate: false,
        html: `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sua senha temporária</title></head>
<body style="margin:0;padding:0;background:#f1f5f4;font-family:Arial,Helvetica,sans-serif;color:#17201d">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f1f5f4;padding:24px 12px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border:1px solid #dce5e1;border-radius:16px;overflow:hidden">
        <tr><td align="center" style="background:#0ca678;padding:30px 20px">
          <div style="font-size:25px;line-height:32px;font-weight:800;letter-spacing:2px;color:#ffffff">MÚSICA E PINGA</div>
        </td></tr>
        <tr><td style="padding:32px 28px">
          <h1 style="margin:0 0 16px;font-size:24px;line-height:32px;color:#10231d">Sua senha temporária</h1>
          <p style="margin:0 0 20px;font-size:16px;line-height:25px;color:#44534e">Olá${name ? ` ${escapeHtml(name)}` : ""}! Criamos uma senha temporária para você acessar sua conta.</p>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 24px;background:#e9fbf4;border:2px solid #0ca678;border-radius:12px">
            <tr><td align="center" style="padding:22px 12px">
              <div style="font-size:12px;line-height:18px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#26705a">Sua senha</div>
              <div style="margin-top:6px;font-family:Courier New,monospace;font-size:30px;line-height:38px;font-weight:800;letter-spacing:1px;color:#071b15">${escapeHtml(temporaryPassword)}</div>
            </td></tr>
          </table>
          <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 auto 24px"><tr><td align="center" bgcolor="#0ca678" style="border-radius:9px">
            <a href="https://musicaepinga.com.br/login" style="display:inline-block;padding:15px 28px;font-size:16px;font-weight:700;color:#ffffff;text-decoration:none">Entrar no Música e Pinga</a>
          </td></tr></table>
          <p style="margin:0 0 12px;font-size:15px;line-height:24px;color:#44534e"><strong style="color:#17201d">E-mail de acesso:</strong> ${escapeHtml(target.email)}</p>
          <p style="margin:0 0 18px;font-size:15px;line-height:24px;color:#44534e">Ao entrar, você poderá criar uma nova senha ou continuar usando esta senha temporária.</p>
          <p style="margin:0;padding:14px 16px;background:#fff8e6;border-left:4px solid #f59f00;font-size:13px;line-height:20px;color:#684d08">Não compartilhe esta senha. Se você não solicitou ajuda, fale com nosso suporte.</p>
        </td></tr>
        <tr><td align="center" style="padding:20px;border-top:1px solid #e6ece9;font-size:12px;line-height:18px;color:#71807a">© ${new Date().getFullYear()} Música e Pinga · contato@musicaepinga.com.br</td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`,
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
