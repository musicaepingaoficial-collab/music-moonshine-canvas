import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { emailTemplate } from "../_shared/templates.ts";
import { verifyMercadoPagoSignature } from "../_shared/mercado-pago-signature.ts";
import { buildSubscriptionPaymentConfirmation } from "../_shared/payment-confirmation-email.ts";
import { paymentEventTime } from "../_shared/meta-user-data.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-signature, x-request-id",
};


function fmtBRL(n: number) {
  return Number(n || 0).toFixed(2).replace(".", ",");
}

function fmtMethod(p: any): string {
  if (!p) return "—";
  if (p.payment_method_id === "pix") return "PIX";
  const t = p.payment_type_id;
  const inst = Number(p.installments || 1);
  if (t === "credit_card") return inst > 1 ? `Cartão ${inst}x` : "Cartão";
  if (t === "debit_card") return "Débito";
  if (t === "ticket") return "Boleto";
  if (t === "account_money") return "Saldo MP";
  return t || "—";
}


async function verifyMpSignature(req: Request, paymentId: string): Promise<boolean> {
  const secret = Deno.env.get("MP_WEBHOOK_SECRET");
  if (!secret) {
    console.warn("[payment-webhook] MP_WEBHOOK_SECRET not set — rejecting");
    return false;
  }
  const sigHeader = req.headers.get("x-signature") || "";
  const requestId = req.headers.get("x-request-id") || "";
  return verifyMercadoPagoSignature({
    secret,
    paymentId,
    requestId,
    signatureHeader: sigHeader,
  });
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const url = new URL(req.url);
    const topic = url.searchParams.get("topic") || url.searchParams.get("type");
    if (topic !== "payment") {
      return new Response(JSON.stringify({ received: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const paymentId = url.searchParams.get("id") || url.searchParams.get("data.id");
    if (!paymentId) {
      console.error("Webhook payment without id");
      return new Response(JSON.stringify({ error: "paymentId ausente" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Verify Mercado Pago signature before doing any work
    const sigOk = await verifyMpSignature(req, paymentId);
    if (!sigOk) {
      console.warn("[payment-webhook] invalid MP signature for paymentId", paymentId);
      return new Response(JSON.stringify({ error: "invalid signature" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }





    const mercadoPagoAccessToken = Deno.env.get("MERCADO_PAGO_ACCESS_TOKEN");
    if (!mercadoPagoAccessToken) {
      return new Response("MP not configured", { status: 500 });
    }

    const mpResponse = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
      headers: { Authorization: `Bearer ${mercadoPagoAccessToken}` },
    });

    const payment: any = await mpResponse.json();
    if (!mpResponse.ok) {
      console.error("Error fetching payment from Mercado Pago:", payment);
      return new Response(JSON.stringify({ error: "Falha ao consultar pagamento" }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ==== Resolver dados do comprador a partir do external_reference ====
    async function resolveBuyer(ref: string) {
      const out: {
        name: string | null;
        email: string | null;
        whatsapp: string | null;
        cpf: string | null;
        user_id: string | null;
        pending_id: string | null;
        plan_slug: string | null;
        plan_name: string | null;
        product_type: "subscription" | "pdf" | "repertoire_zip" | "discografias" | "unknown";
        product_title: string | null;
      } = {
        name: null, email: null, whatsapp: null, cpf: null,
        user_id: null, pending_id: null,
        plan_slug: null, plan_name: null,
        product_type: "unknown", product_title: null,
      };

      try {
        if (ref.startsWith("pending:")) {
          const pendingId = ref.split(":")[1];
          out.pending_id = pendingId || null;
          out.product_type = "subscription";
          if (pendingId) {
            const { data: p } = await supabase
              .from("pending_subscriptions")
              .select("email, full_name, whatsapp, cpf, plan")
              .eq("id", pendingId)
              .maybeSingle();
            if (p) {
              out.email = p.email || null;
              out.name = p.full_name || null;
              out.whatsapp = p.whatsapp || null;
              out.cpf = p.cpf || null;
              out.plan_slug = p.plan || null;
              if (p.plan) {
                const { data: plano } = await supabase
                  .from("planos").select("name").eq("slug", p.plan).maybeSingle();
                out.plan_name = plano?.name || p.plan;
                out.product_title = out.plan_name;
              }
            }
          }
        } else if (ref.startsWith("pdf:")) {
          out.product_type = "repertoire_zip";
          const [, userId, pdfId] = ref.split(":");
          out.user_id = userId || null;
          if (userId) {
            const { data: prof } = await supabase
              .from("profiles").select("name, email, whatsapp, cpf").eq("id", userId).maybeSingle();
            if (prof) {
              out.name = prof.name || null;
              out.email = prof.email || null;
              out.whatsapp = prof.whatsapp || null;
              out.cpf = prof.cpf || null;
            }
          }
          if (pdfId) {
            const { data: pdf } = await supabase
              .from("pdfs").select("title").eq("id", pdfId).maybeSingle();
            out.product_title = pdf?.title || null;
          }
        } else if (ref.includes(":")) {
          const [userId, planSlug] = ref.split(":");
          out.user_id = userId || null;
          out.plan_slug = planSlug || null;
          out.product_type = planSlug === "discografias" ? "discografias" : "subscription";
          if (userId) {
            const { data: prof } = await supabase
              .from("profiles").select("name, email, whatsapp, cpf").eq("id", userId).maybeSingle();
            if (prof) {
              out.name = prof.name || null;
              out.email = prof.email || null;
              out.whatsapp = prof.whatsapp || null;
              out.cpf = prof.cpf || null;
            }
          }
          if (planSlug) {
            const { data: plano } = await supabase
              .from("planos").select("name").eq("slug", planSlug).maybeSingle();
            out.plan_name = plano?.name || planSlug;
            out.product_title = out.plan_name;
          }
        }
      } catch (e) {
        console.error("[resolveBuyer] erro:", e);
      }

      // Fallback para dados do payer MP
      if (!out.email) out.email = payment.payer?.email || null;
      if (!out.name) {
        const fn = payment.payer?.first_name || payment.additional_info?.payer?.first_name || "";
        const ln = payment.payer?.last_name || payment.additional_info?.payer?.last_name || "";
        const composed = `${fn} ${ln}`.trim();
        out.name = composed || null;
      }
      if (!out.cpf) out.cpf = payment.payer?.identification?.number || null;
      if (!out.whatsapp) {
        const ph = payment.additional_info?.payer?.phone;
        if (ph) out.whatsapp = `${ph.area_code || ""}${ph.number || ""}` || null;
      }
      return out;
    }

    async function deliverMetaPurchase(ref: string): Promise<"sent" | "duplicate"> {
      const eventId = `purchase_mp_${payment.id}`;
      const eventTime = paymentEventTime(payment.date_approved || payment.date_created);
      const paymentKey = String(payment.id);
      const { data: claimed, error: claimError } = await supabase.rpc("claim_meta_purchase_delivery", {
        p_payment_id: paymentKey,
        p_event_id: eventId,
        p_event_time: new Date(eventTime * 1000).toISOString(),
      });
      if (claimError) throw new Error(`meta delivery claim failed: ${claimError.message}`);
      if (!claimed) return "duplicate";

      const buyer = await resolveBuyer(ref);
      const metadata = payment.metadata || {};
      const capiResponse = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/meta-capi`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
        },
        body: JSON.stringify({
          event_name: "Purchase",
          event_time: eventTime,
          event_id: eventId,
          action_source: "website",
          event_source_url: "https://musicaepinga.com.br/",
          user_data: {
            email: buyer.email,
            phone: buyer.whatsapp,
            external_id: buyer.user_id || buyer.pending_id || undefined,
            fbp: typeof metadata.fbp === "string" ? metadata.fbp : undefined,
            fbc: typeof metadata.fbc === "string" ? metadata.fbc : undefined,
            client_user_agent: typeof metadata.client_user_agent === "string"
              ? metadata.client_user_agent
              : undefined,
          },
          custom_data: {
            value: Number(payment.transaction_amount || 0),
            currency: payment.currency_id || "BRL",
            order_id: paymentKey,
            content_ids: buyer.plan_slug ? [buyer.plan_slug] : undefined,
            content_name: buyer.product_title || buyer.plan_name || "Música e Pinga",
          },
        }),
      });

      const capiResult = await capiResponse.json().catch(() => ({}));
      if (!capiResponse.ok || capiResult?.ok !== true) {
        const reason = `Meta CAPI HTTP ${capiResponse.status}`;
        await supabase.rpc("mark_meta_purchase_failed", { p_payment_id: paymentKey, p_error: reason });
        throw new Error(reason);
      }

      const { error: sentError } = await supabase.rpc("mark_meta_purchase_sent", {
        p_payment_id: paymentKey,
      });
      if (sentError) {
        await supabase.rpc("mark_meta_purchase_failed", {
          p_payment_id: paymentKey,
          p_error: "Meta sent but delivery acknowledgement failed",
        });
        throw new Error("Meta delivery acknowledgement failed");
      }
      return "sent";
    }

    let approvedMetaDeliveryError: Error | null = null;
    const webhookAck = (note?: string) => new Response(JSON.stringify({
      received: !approvedMetaDeliveryError,
      ...(note ? { note } : {}),
      ...(approvedMetaDeliveryError ? { retry: "meta_purchase" } : {}),
    }), {
      status: approvedMetaDeliveryError ? 502 : 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

    // ==== Notificar admin sobre status não-aprovados ====
    // Ignora PIX/boleto que apenas expiraram (não é "recusa" real do banco/cartão)
    const isExpiredOrCancelledByUser =
      payment.status === "cancelled" ||
      ["expired", "by_collector", "by_payer"].includes(String(payment.status_detail || ""));
    if ((payment.status === "rejected" || payment.status === "cancelled") && !isExpiredOrCancelledByUser) {
      try {
        const amount = fmtBRL(payment.transaction_amount);
        const method = fmtMethod(payment);
        const ref = String(payment.external_reference || "");
        const buyer = await resolveBuyer(ref);
        const who = buyer.name || buyer.email || "Cliente";
        const product = buyer.product_title ? ` — ${buyer.product_title}` : "";
        await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/send-admin-push`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
          },
          body: JSON.stringify({
            type: "purchase_rejected",
            title: `❌ Pagamento recusado · R$ ${amount}`,
            body: `${who}${product} — ${method} — ${payment.status_detail || payment.status}`,
            url: "/admin/notificacoes",
            data: {
              kind: "purchase_rejected",
              amount: Number(payment.transaction_amount || 0),
              payment_method: method,
              status_detail: payment.status_detail || payment.status,
              mp_payment_id: payment.id,
              external_reference: ref || null,
              product_type: buyer.product_type,
              plan_slug: buyer.plan_slug,
              plan_name: buyer.plan_name,
              product_title: buyer.product_title,
              buyer_name: buyer.name,
              buyer_email: buyer.email,
              buyer_whatsapp: buyer.whatsapp,
              buyer_cpf: buyer.cpf,
              user_id: buyer.user_id,
              pending_id: buyer.pending_id,
            },
          }),
        });

      } catch (err) {
        console.error("[push rejected] erro:", err);
      }
    }

    if (payment.status === "refunded" || payment.status === "charged_back") {
      try {
        const amount = fmtBRL(payment.transaction_amount);
        const refunded = payment.status === "refunded";
        const ref = String(payment.external_reference || "");
        const buyer = await resolveBuyer(ref);
        const who = buyer.name || buyer.email || "Cliente";
        const product = buyer.product_title ? ` — ${buyer.product_title}` : "";
        await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/send-admin-push`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
          },
          body: JSON.stringify({
            type: "purchase_refunded",
            title: refunded ? `↩️ Reembolso · R$ ${amount}` : `⚠️ Chargeback · R$ ${amount}`,
            body: `${who}${product}`,
            url: "/admin/notificacoes",
            data: {
              kind: refunded ? "purchase_refunded" : "chargeback",
              amount: Number(payment.transaction_amount || 0),
              mp_payment_id: payment.id,
              external_reference: ref || null,
              product_type: buyer.product_type,
              plan_slug: buyer.plan_slug,
              plan_name: buyer.plan_name,
              product_title: buyer.product_title,
              buyer_name: buyer.name,
              buyer_email: buyer.email,
              buyer_whatsapp: buyer.whatsapp,
              buyer_cpf: buyer.cpf,
              user_id: buyer.user_id,
              pending_id: buyer.pending_id,
            },
          }),
        });

      } catch (err) {
        console.error("[push refunded] erro:", err);
      }
    }

    if (payment.status === "approved" || payment.status === "pending" || payment.status === "rejected" || payment.status === "refunded") {
      const ref = String(payment.external_reference || "");
      
      // Trigger UTMfy postback in background
      (async () => {
        try {
          const buyer = await resolveBuyer(ref);
          const statusMap: Record<string, string> = {
            approved: "approved",
            pending: "pending",
            rejected: "rejected",
            refunded: "refunded",
            charged_back: "refunded"
          };
          
          await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/utmify-postback`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
            },
            body: JSON.stringify({
              email: buyer.email,
              phone: buyer.whatsapp,
              first_name: buyer.name?.split(" ")[0],
              last_name: buyer.name?.split(" ").slice(1).join(" "),
              cpf: buyer.cpf,
              order_id: payment.id.toString(),
              total_price: Number(payment.transaction_amount),
              product_name: buyer.product_title || "Assinatura",
              status: statusMap[payment.status] || "pending",
              payment_method: fmtMethod(payment)
            })
          });
        } catch (e) {
          console.error("[utmify postback trigger] err:", e);
        }
      })();

      if (payment.status === "approved") {
      try {
        await deliverMetaPurchase(ref);
      } catch (error) {
        approvedMetaDeliveryError = error instanceof Error ? error : new Error("Meta delivery failed");
        console.error("[meta-capi] Purchase delivery failed", approvedMetaDeliveryError.message);
      }

      // ==== Pagamento anônimo (pré-cadastro) ====
      if (ref.startsWith("pending:")) {
        const pendingId = ref.split(":")[1];
        if (!pendingId) {
          return new Response("Invalid pending ref", { status: 400 });
        }

        // Update only if not already approved/claimed to avoid duplicate notifications
        const { data: currentPending } = await supabase
          .from("pending_subscriptions")
          .select("status")
          .eq("id", pendingId)
          .maybeSingle();

        if (currentPending?.status === "approved" || currentPending?.status === "claimed") {
          return webhookAck("Already processed");
        }

        const { error: updErr } = await supabase
          .from("pending_subscriptions")
          .update({
            status: "approved",
            approved_at: new Date().toISOString(),
            mp_payment_id: payment.id,
          })
          .eq("id", pendingId);

        if (updErr) console.error("update pending err:", updErr);

        try {
          const { data: pending } = await supabase
            .from("pending_subscriptions")
            .select("full_name, email, plan, price, claim_token, whatsapp")
            .eq("id", pendingId)
            .maybeSingle();

          const siteUrl = "https://www.musicaepinga.com.br".replace(/\\/g, "/");
          const claimLink = pending ? `${siteUrl}/finalizar-cadastro?token=${pending.claim_token}` : null;

          if (pending) {
            const amount = fmtBRL(pending.price);
            const method = fmtMethod(payment);
            const { data: planRow } = await supabase
              .from("planos").select("name").eq("slug", pending.plan).maybeSingle();
            const planName = planRow?.name || pending.plan;
            const who = pending.full_name || pending.email || "Cliente";
            await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/send-admin-push`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
              },
              body: JSON.stringify({
                type: "purchase",
                title: `💰 Venda aprovada · R$ ${amount}`,
                body: `${who} — ${planName} — ${method} (novo usuário)`,
                url: "/admin/notificacoes",
                data: {
                  kind: "purchase_new_user",
                  product_type: "subscription",
                  plan_slug: pending.plan,
                  plan_name: planName,
                  payment_method: method,
                  amount: Number(pending.price),
                  buyer_name: pending.full_name,
                  buyer_email: pending.email,
                  buyer_whatsapp: pending.whatsapp,
                  mp_payment_id: payment.id,
                  pending_id: pendingId,
                  claim_link: claimLink,
                },
              }),
            });


            
            await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/send-email`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
              },
              body: JSON.stringify({
                to: pending.email,
                subject: "Pagamento confirmado! Finalize seu cadastro",
                html: emailTemplate(`
                  <h2>Olá, ${pending.full_name}!</h2>
                  <p>Seu pagamento para o plano <strong>${pending.plan}</strong> foi confirmado com sucesso.</p>
                  <p>Agora falta apenas um passo: criar sua senha de acesso para começar a aproveitar nossa plataforma.</p>
                  <div style="text-align: center;">
                    <a href="${claimLink}" class="button">
                      Criar minha senha agora
                    </a>
                  </div>
                  <p style="color: #888; font-size: 14px; margin-top: 30px;">Se o botão não funcionar, copie e cole o link abaixo no seu navegador:</p>
                  <p class="link-alt">${claimLink}</p>
                `),
              }),
            });
          }

        } catch (err) {
          console.error("[push pending approved]", err);
        }

        return webhookAck();
      }

      // ==== Compra avulsa de repertório ZIP (prefixo legado pdf:) ====
      if (ref.startsWith("pdf:")) {
        const [, userId, pdfId] = ref.split(":");
        if (!userId || !pdfId) {
          console.error("Invalid pdf reference:", ref);
          return new Response("Invalid reference", { status: 400 });
        }

        const { data: pdf } = await supabase
          .from("pdfs")
          .select("title, price")
          .eq("id", pdfId)
          .maybeSingle();

        const { error: updErr } = await supabase
          .from("pdf_purchases")
          .update({ status: "approved" })
          .eq("user_id", userId)
          .eq("pdf_id", pdfId)
          .eq("payment_id", String(payment.id));

        if (updErr) console.error("update pdf_purchase err:", updErr);

        try {
          const { data: profile } = await supabase
            .from("profiles")
            .select("name, email, whatsapp")
            .eq("id", userId)
            .maybeSingle();
          const who = profile?.name || profile?.email || "Cliente";
          const amount = fmtBRL(pdf?.price || 0);
          const method = fmtMethod(payment);
          await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/send-admin-push`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
            },
            body: JSON.stringify({
              type: "purchase",
              title: `📕 Venda aprovada · R$ ${amount}`,
              body: `${who} — Repertório ZIP "${pdf?.title || "Repertório"}" — ${method}`,
              url: "/admin/notificacoes",
              data: {
                kind: "purchase_repertoire_zip",
                product_type: "repertoire_zip",
                pdf_id: pdfId,
                pdf_title: pdf?.title || null,
                payment_method: method,
                amount: Number(pdf?.price || 0),
                buyer_name: profile?.name || null,
                buyer_email: profile?.email || null,
                buyer_whatsapp: profile?.whatsapp || null,
                user_id: userId,
                mp_payment_id: payment.id,
              },
            }),
          });

        } catch (err) {
          console.error("[push pdf purchase]", err);
        }

        return webhookAck();
      }

      // ==== Assinatura (fluxo original) ====
      const [userId, planSlug] = ref.split(":");
      if (!userId || !planSlug) {
        console.error("Invalid external_reference:", payment.external_reference);
        return new Response("Invalid reference", { status: 400 });
      }

      // Handle discografias module purchase
      if (planSlug === "discografias") {
        const { error: updErr } = await supabase
          .from("profiles")
          .update({ has_discografias: true })
          .eq("id", userId);

        if (updErr) {
          console.error("Error updating profile has_discografias:", updErr);
          return new Response("DB Error", { status: 500 });
        }

        // Send push notification to admin
        try {
          const { data: profile } = await supabase
            .from("profiles")
            .select("name, email, whatsapp")
            .eq("id", userId)
            .maybeSingle();
          const who = profile?.name || profile?.email || "Cliente";
          const amount = fmtBRL(payment.transaction_amount);
          const method = fmtMethod(payment);
          await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/send-admin-push`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
            },
            body: JSON.stringify({
              type: "purchase",
              title: `📀 Venda aprovada · R$ ${amount}`,
              body: `${who} — Módulo Discografias — ${method}`,
              url: "/admin/notificacoes",
              data: {
                kind: "purchase_module",
                product_type: "module",
                module: "discografias",
                payment_method: method,
                amount: Number(payment.transaction_amount || 0),
                buyer_name: profile?.name || null,
                buyer_email: profile?.email || null,
                buyer_whatsapp: profile?.whatsapp || null,
                user_id: userId,
                mp_payment_id: payment.id,
              },
            }),
          });

        } catch (err) {
          console.error("[push disc purchase]", err);
        }


        return webhookAck();
      }

      if (!userId || !planSlug) {
        console.error("Invalid external_reference:", payment.external_reference);
        return new Response("Invalid reference", { status: 400 });
      }

      const { data: plan } = await supabase
        .from("planos")
        .select("price, duration_days, slug, name")
        .eq("slug", planSlug)
        .neq("slug", "trial")
        .single();

      if (!plan) {
        console.error("Plan not found for slug:", planSlug);
        return new Response("Plan not found", { status: 400 });
      }

      const durationDays = plan.duration_days;
      const expiresAt = durationDays === null || durationDays === undefined
        ? new Date("2099-12-31T23:59:59Z")
        : new Date(Date.now() + durationDays * 86400000);

      const { data: activationRows, error: insertError } = await supabase.rpc("activate_paid_subscription_once", {
        p_user_id: userId,
        p_plan: planSlug,
        p_price: Number(plan.price),
        p_starts_at: new Date().toISOString(),
        p_expires_at: expiresAt.toISOString(),
        p_payment_id: String(payment.id),
      });
      const activation = Array.isArray(activationRows) ? activationRows[0] : null;
      const newSub = activation ? { id: activation.subscription_id } : null;

      if (insertError) {
        console.error("Insert subscription error:", insertError);
        return new Response("DB error", { status: 500 });
      }
      if (!activation?.activated) {
        return webhookAck("Already processed");
      }

      // ---------- Programa de indicações ----------
      const { data: referral } = await supabase
        .from("indicacoes")
        .select("*, afiliados(*)")
        .eq("referred_user_id", userId)
        .eq("status", "pending")
        .maybeSingle();

      if (referral) {
        const afiliadoId = referral.afiliado_id;
        const indicadorId = (referral as any).afiliados?.user_id;

        // marca a indicação como recompensada + registra conversão
        await supabase
          .from("indicacoes")
          .update({
            status: "rewarded",
            converted_at: new Date().toISOString(),
            assinatura_id: newSub?.id || null,
          })
          .eq("id", referral.id);

        // recontagem
        const { count: rewardedCount } = await supabase
          .from("indicacoes")
          .select("*", { count: "exact", head: true })
          .eq("afiliado_id", afiliadoId)
          .eq("status", "rewarded");

        const total = rewardedCount ?? 0;

        if (indicadorId) {
          const { data: programSettings } = await supabase
            .from("affiliate_program_settings")
            .select("enabled, referrals_per_reward, months_per_reward, bonus_interval, bonus_months")
            .eq("id", 1)
            .maybeSingle();
          if (!programSettings?.enabled) {
            console.log("[affiliate] programa pausado; conversão registrada sem recompensa");
          }
          const entitledMonths = programSettings?.enabled
            ? Math.floor(total / programSettings.referrals_per_reward) * programSettings.months_per_reward
              + Math.floor(total / programSettings.bonus_interval) * programSettings.bonus_months
            : 0;
          const alreadyGranted = Number((referral as any).afiliados?.reward_months_granted || 0);
          const monthsToGrant = Math.max(0, entitledMonths - alreadyGranted);

          if (monthsToGrant > 0) {
            // A comparação com o valor anterior funciona como trava contra
            // webhooks concorrentes concedendo os mesmos meses duas vezes.
            const { data: claimedReward } = await supabase
              .from("afiliados")
              .update({ reward_months_granted: entitledMonths })
              .eq("id", afiliadoId)
              .eq("reward_months_granted", alreadyGranted)
              .select("id")
              .maybeSingle();

            if (claimedReward) {
              const { data: ativa } = await supabase
                .from("assinaturas")
                .select("*")
                .eq("user_id", indicadorId)
                .eq("status", "active")
                .order("created_at", { ascending: false })
                .limit(1)
                .maybeSingle();

              let accessExtended = false;
              // Vitalícios antigos permanecem vitalícios; apenas sincronizamos
              // o contador para não tentar conceder os mesmos meses novamente.
              if (!ativa || ativa.expires_at !== null) {
                const base = ativa?.expires_at && new Date(ativa.expires_at) > new Date()
                  ? new Date(ativa.expires_at)
                  : new Date();
                base.setMonth(base.getMonth() + monthsToGrant);

                let extensionError = null;
                if (ativa) {
                  const { error } = await supabase.from("assinaturas").update({ expires_at: base.toISOString() }).eq("id", ativa.id);
                  extensionError = error;
                } else {
                  const { error } = await supabase.from("assinaturas").insert({
                    user_id: indicadorId,
                    plan: "mensal",
                    status: "active",
                    price: 0,
                    starts_at: new Date().toISOString(),
                    expires_at: base.toISOString(),
                  });
                  extensionError = error;
                }
                if (extensionError) {
                  // Libera a trava para que a retentativa do webhook possa
                  // conceder o benefício, em vez de perder a recompensa.
                  await supabase
                    .from("afiliados")
                    .update({ reward_months_granted: alreadyGranted })
                    .eq("id", afiliadoId)
                    .eq("reward_months_granted", entitledMonths);
                  throw extensionError;
                }
                accessExtended = true;
              }

              await supabase.from("notificacoes").insert({
                user_id: indicadorId,
                type: "success",
                title: accessExtended
                  ? `🎁 Você ganhou ${monthsToGrant} ${monthsToGrant === 1 ? "mês" : "meses"} grátis!`
                  : "🎉 Nova meta de indicações alcançada!",
                message: accessExtended
                  ? `Total acumulado pelo programa: ${entitledMonths} meses em ${total} indicações premiadas.`
                  : "Seu acesso vitalício anterior continua ativo.",
              });
              await supabase.from("affiliate_reward_events").insert({
                afiliado_id: afiliadoId,
                indicacao_id: referral.id,
                months_delta: accessExtended ? monthsToGrant : 0,
                referral_count: total,
                event_type: "automatic",
                reason: accessExtended ? "Recompensa cumulativa automática" : "Meta registrada; vitalício preservado",
              });
            }
          } else {
            const referralsPerReward = programSettings?.referrals_per_reward ?? 2;
            const bonusInterval = programSettings?.bonus_interval ?? 10;
            const bonusMonths = programSettings?.bonus_months ?? 6;
            const nextPair = (Math.floor(total / referralsPerReward) + 1) * referralsPerReward;
            const nextBonus = (Math.floor(total / bonusInterval) + 1) * bonusInterval;
            await supabase.from("notificacoes").insert({
              user_id: indicadorId,
              type: "success",
              title: "🎯 Nova indicação confirmada!",
              message: `Você tem ${total} indicações. Próxima recompensa em ${nextPair}; próximo bônus de ${bonusMonths} meses em ${nextBonus}.`,
            });
          }
        }
      }

      console.log(`Subscription activated for user ${userId}, plan: ${planSlug}`);

      const { data: profile } = await supabase
        .from("profiles")
        .select("name, email, whatsapp")
        .eq("id", userId)
        .maybeSingle();

      if (profile?.email) {
        try {
          const confirmation = buildSubscriptionPaymentConfirmation({
            customerName: profile.name,
            planName: (plan as any).name || planSlug,
            expiresAt: durationDays === null || durationDays === undefined ? null : expiresAt.toISOString(),
            isLifetime: durationDays === null || durationDays === undefined,
          });
          const emailResponse = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/send-email`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
            },
            body: JSON.stringify({
              to: profile.email,
              subject: confirmation.subject,
              html: confirmation.html,
              useTemplate: false,
            }),
          });
          if (!emailResponse.ok) console.error("[payment confirmation email] send failed", emailResponse.status);
        } catch (err) {
          console.error("[payment confirmation email] error", err);
        }
      }

      try {
        const who = profile?.name || profile?.email || "Cliente";
        const amount = fmtBRL(plan.price);
        const method = fmtMethod(payment);
        const planName = (plan as any).name || planSlug;
        await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/send-admin-push`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
          },
          body: JSON.stringify({
            type: "purchase",
            title: `💰 Venda aprovada · R$ ${amount}`,
            body: `${who} — ${planName} — ${method}`,
            url: "/admin/notificacoes",
            data: {
              kind: "purchase_subscription",
              product_type: "subscription",
              plan_slug: planSlug,
              plan_name: planName,
              payment_method: method,
              amount: Number(plan.price),
              buyer_name: profile?.name || null,
              buyer_email: profile?.email || null,
              buyer_whatsapp: profile?.whatsapp || null,
              user_id: userId,
              mp_payment_id: payment.id,
            },
          }),
        });

      } catch (err) {
        console.error("[push purchase] erro:", err);
      }
      }
    }



    return webhookAck();
  } catch (error) {
    console.error("Webhook error:", error);
    return new Response(JSON.stringify({ error: "Webhook error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
