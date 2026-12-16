import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeadersFor } from "../_shared/cors.ts";
import { paymentEventTime } from "../_shared/meta-user-data.ts";

type ReplayBody = {
  payment_ids?: unknown;
  dry_run?: boolean;
  test_event_code?: string;
};

type MercadoPagoPayment = {
  id: number | string;
  status?: string;
  date_approved?: string;
  date_created?: string;
  external_reference?: string;
  transaction_amount?: number;
  currency_id?: string;
  metadata?: Record<string, unknown>;
  payer?: { email?: string };
  additional_info?: {
    payer?: { phone?: { area_code?: string; number?: string } };
  };
};

const SOURCE_URL = "https://musicaepinga.com.br/";

serve(async (req) => {
  const cors = corsHeadersFor(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405, cors);

  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const mpToken = Deno.env.get("MERCADO_PAGO_ACCESS_TOKEN");
    const auth = req.headers.get("Authorization") || "";
    if (!auth.startsWith("Bearer ")) return json({ error: "unauthorized" }, 401, cors);

    const authClient = createClient(url, anonKey, { global: { headers: { Authorization: auth } } });
    const { data: { user } } = await authClient.auth.getUser();
    if (!user) return json({ error: "unauthorized" }, 401, cors);

    const admin = createClient(url, serviceKey);
    const { data: role } = await admin.from("user_roles")
      .select("id").eq("user_id", user.id).eq("role", "admin").maybeSingle();
    if (!role) return json({ error: "forbidden" }, 403, cors);
    if (!mpToken) return json({ error: "mercado_pago_not_configured" }, 503, cors);

    const body = await req.json() as ReplayBody;
    const ids = Array.isArray(body.payment_ids)
      ? [...new Set(body.payment_ids.map(String).filter((id) => /^\d+$/.test(id)))].slice(0, 10)
      : [];
    if (!ids.length) return json({ error: "payment_ids_required" }, 400, cors);

    const dryRun = body.dry_run !== false;
    const testCode = typeof body.test_event_code === "string" ? body.test_event_code.trim() : "";
    const results = [];

    for (const paymentId of ids) {
      const mpResponse = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
        headers: { Authorization: `Bearer ${mpToken}` },
      });
      if (!mpResponse.ok) {
        results.push({ payment_id: paymentId, status: "payment_lookup_failed" });
        continue;
      }

      const payment = await mpResponse.json() as MercadoPagoPayment;
      if (payment.status !== "approved") {
        results.push({ payment_id: paymentId, status: "not_approved" });
        continue;
      }

      const approvedAt = payment.date_approved || payment.date_created;
      const eventTime = paymentEventTime(approvedAt);
      const now = Math.floor(Date.now() / 1000);
      if (eventTime < now - 7 * 86400) {
        results.push({ payment_id: paymentId, status: "outside_meta_window", approved_at: approvedAt });
        continue;
      }

      const ref = String(payment.external_reference || "");
      const buyer = await resolveBuyer(admin, payment, ref);
      const { data: existing } = await admin.from("meta_purchase_deliveries")
        .select("status,event_id,event_time").eq("payment_id", paymentId).maybeSingle();
      const { data: capiAudit } = await admin.from("meta_capi_logs")
        .select("event_id,status_code,events_received,fbtrace_id,error,created_at")
        .in("event_id", [`test_purchase_mp_${paymentId}`, `purchase_mp_${paymentId}`])
        .order("created_at", { ascending: false });

      const preview = {
        payment_id: paymentId,
        approved_at: approvedAt,
        amount: Number(payment.transaction_amount || 0),
        currency: payment.currency_id || "BRL",
        existing_status: existing?.status || null,
        has_email: Boolean(buyer.email),
        has_phone: Boolean(buyer.phone),
        has_fbp: typeof payment.metadata?.fbp === "string",
        has_fbc: typeof payment.metadata?.fbc === "string",
        capi_audit: capiAudit || [],
      };
      if (dryRun) {
        results.push({ ...preview, status: existing?.status === "sent" ? "already_sent" : "ready" });
        continue;
      }

      const isTest = Boolean(testCode);
      const eventId = isTest ? `test_purchase_mp_${paymentId}` : `purchase_mp_${paymentId}`;
      if (!isTest) {
        const { data: claimed, error } = await admin.rpc("claim_meta_purchase_delivery", {
          p_payment_id: paymentId,
          p_event_id: eventId,
          p_event_time: new Date(eventTime * 1000).toISOString(),
        });
        if (error) throw error;
        if (!claimed) {
          results.push({ ...preview, status: "already_sent" });
          continue;
        }
      }

      const capiResponse = await fetch(`${url}/functions/v1/meta-capi`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${serviceKey}` },
        body: JSON.stringify({
          event_name: "Purchase",
          event_time: eventTime,
          event_id: eventId,
          action_source: "website",
          event_source_url: SOURCE_URL,
          test_event_code: testCode || undefined,
          user_data: {
            email: buyer.email,
            phone: buyer.phone,
            external_id: buyer.externalId,
            fbp: typeof payment.metadata?.fbp === "string" ? payment.metadata.fbp : undefined,
            fbc: typeof payment.metadata?.fbc === "string" ? payment.metadata.fbc : undefined,
            client_user_agent: typeof payment.metadata?.client_user_agent === "string"
              ? payment.metadata.client_user_agent
              : undefined,
          },
          custom_data: {
            value: Number(payment.transaction_amount || 0),
            currency: payment.currency_id || "BRL",
            order_id: paymentId,
            content_ids: buyer.plan ? [buyer.plan] : undefined,
            content_name: buyer.productName || "Música e Pinga",
          },
        }),
      });
      const capiResult = await capiResponse.json().catch(() => ({}));
      if (!capiResponse.ok || capiResult?.ok !== true) {
        if (!isTest) {
          await admin.rpc("mark_meta_purchase_failed", {
            p_payment_id: paymentId,
            p_error: `Meta CAPI HTTP ${capiResponse.status}`,
          });
        }
        results.push({ ...preview, status: "meta_delivery_failed" });
        continue;
      }

      if (!isTest) {
        const { error: markError } = await admin.rpc("mark_meta_purchase_sent", {
          p_payment_id: paymentId,
        });
        if (markError) {
          await admin.rpc("mark_meta_purchase_failed", {
            p_payment_id: paymentId,
            p_error: "Meta sent but delivery acknowledgement failed",
          });
          results.push({ ...preview, status: "delivery_ack_failed" });
          continue;
        }
      }
      results.push({ ...preview, status: isTest ? "test_event_sent" : "sent" });
    }

    return json({ dry_run: dryRun, results }, 200, cors);
  } catch (error) {
    console.error("replay-meta-purchases failed", error instanceof Error ? error.message : "unknown");
    return json({ error: "internal" }, 500, cors);
  }
});

async function resolveBuyer(admin: SupabaseClient, payment: MercadoPagoPayment, ref: string) {
  const fallback = {
    email: payment.payer?.email || null,
    phone: payment.additional_info?.payer?.phone
      ? `${payment.additional_info.payer.phone.area_code || ""}${payment.additional_info.payer.phone.number || ""}`
      : null,
    externalId: undefined as string | undefined,
    plan: undefined as string | undefined,
    productName: undefined as string | undefined,
  };

  if (ref.startsWith("pending:")) {
    const id = ref.split(":")[1];
    const { data } = await admin.from("pending_subscriptions")
      .select("email,whatsapp,plan").eq("id", id).maybeSingle();
    return {
      email: data?.email || fallback.email,
      phone: data?.whatsapp || fallback.phone,
      externalId: id,
      plan: data?.plan,
      productName: data?.plan ? `Plano ${data.plan}` : undefined,
    };
  }

  const [userId, plan] = ref.split(":");
  if (userId) {
    const { data } = await admin.from("profiles")
      .select("email,whatsapp").eq("id", userId).maybeSingle();
    return {
      email: data?.email || fallback.email,
      phone: data?.whatsapp || fallback.phone,
      externalId: userId,
      plan,
      productName: plan ? `Plano ${plan}` : undefined,
    };
  }
  return fallback;
}

function json(payload: unknown, status: number, cors: Record<string, string>) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}
