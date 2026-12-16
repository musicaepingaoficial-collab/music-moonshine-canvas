import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeadersFor } from "../_shared/cors.ts";
import {
  getMercadoPagoRange,
  getMetaInsightsSince,
  isMetaInsightsRangeAllowed,
} from "../_shared/meta-insights-date-range.ts";
import {
  aggregatePaymentSales,
  isPlatformPayment,
  type PaymentForSalesAudit,
} from "../_shared/payment-sales.ts";

type MetaAction = { action_type?: string; value?: string };
type MetaInsightSourceRow = {
  date_start?: string;
  campaign_id?: string;
  campaign_name?: string;
  spend?: string;
  actions?: MetaAction[];
  action_values?: MetaAction[];
};

function actionValue(actions: MetaAction[] | undefined, names: string[]) {
  return (actions ?? []).reduce((total, action) => {
    const type = action.action_type ?? "";
    return names.some((name) => type === name || type.endsWith(`_${name}`))
      ? total + Number(action.value ?? 0)
      : total;
  }, 0);
}

function preferredPurchaseValue(actions: MetaAction[] | undefined) {
  for (const type of ["offsite_conversion.fb_pixel_purchase", "omni_purchase", "purchase"]) {
    const action = (actions ?? []).find((candidate) => candidate.action_type === type);
    if (action) return Number(action.value ?? 0);
  }
  return 0;
}

async function getMercadoPagoSales(since: string, until: string) {
  const token = Deno.env.get("MERCADO_PAGO_ACCESS_TOKEN");
  if (!token) return { configured: false, error: "Mercado Pago não configurado" };

  const start = new Date(`${since}T00:00:00-03:00`);
  const end = new Date(`${until}T23:59:59.999-03:00`);

  const payments: PaymentForSalesAudit[] = [];
  const limit = 100;
  for (let offset = 0; offset < 1000; offset += limit) {
    const params = new URLSearchParams({
      sort: "date_created",
      criteria: "asc",
      range: "date_created",
      begin_date: start.toISOString(),
      end_date: end.toISOString(),
      limit: String(limit),
      offset: String(offset),
    });
    const response = await fetch(`https://api.mercadopago.com/v1/payments/search?${params}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`Falha ao consultar pagamentos (${response.status})`);
    const page = (payload.results ?? []) as PaymentForSalesAudit[];
    payments.push(...page.filter(isPlatformPayment));
    if (offset + page.length >= Number(payload.paging?.total ?? 0) || page.length < limit) break;
  }

  return { configured: true, ...aggregatePaymentSales(payments) };
}

serve(async (req) => {
  const cors = corsHeadersFor(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });

  try {
    const auth = req.headers.get("Authorization");
    if (!auth) throw new Error("Não autenticado");

    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const userClient = createClient(url, anon, { global: { headers: { Authorization: auth } } });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) throw new Error("Não autenticado");

    const admin = createClient(url, serviceKey);
    const { data: role } = await admin.from("user_roles").select("id")
      .eq("user_id", user.id).eq("role", "admin").maybeSingle();
    if (!role) throw new Error("Acesso negado");

    const body = await req.json().catch(() => ({}));
    const customRange = typeof body.since === "string" && typeof body.until === "string";
    const allTime = !customRange && body.days === "all";
    const days = [7, 15, 30, 90].includes(Number(body.days)) ? Number(body.days) : 7;
    const until = customRange ? new Date(`${body.until}T23:59:59.999-03:00`) : new Date();
    const since = customRange ? new Date(`${body.since}T00:00:00.000-03:00`) : getMetaInsightsSince(until, allTime, days);
    if (Number.isNaN(since.getTime()) || Number.isNaN(until.getTime()) || since > until) {
      throw new Error("Período inválido");
    }
    if (!isMetaInsightsRangeAllowed(since, until)) {
      throw new Error("O período não pode ultrapassar 37 meses");
    }
    const iso = (date: Date) => date.toISOString().slice(0, 10);

    const periodSince = customRange ? body.since : iso(since);
    const periodUntil = customRange ? body.until : iso(until);
    const paymentPeriod = getMercadoPagoRange(periodSince, periodUntil);
    const [paymentSales, secretsResult] = await Promise.all([
      getMercadoPagoSales(paymentPeriod.since, paymentPeriod.until)
        .then((sales) => ({ ...sales, period: paymentPeriod })),
      admin
      .from("pixel_settings_secrets")
      .select("meta_access_token, meta_ad_account_id")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    ]);
    const { data: secrets } = secretsResult;

    const token = secrets?.meta_access_token?.trim();
    const rawAccount = secrets?.meta_ad_account_id?.trim();
    if (!token || !rawAccount) {
      return new Response(JSON.stringify({ configured: false, paymentSales, rows: [] }), {
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    const account = rawAccount.replace(/^act_/, "").replace(/\D/g, "");
    if (!account) throw new Error("ID da conta de anúncios inválido");

    const accountInfoResponse = await fetch(
      `https://graph.facebook.com/v26.0/act_${account}?fields=timezone_name,timezone_offset_hours_utc&access_token=${token}`,
    );
    const accountInfo = accountInfoResponse.ok
      ? await accountInfoResponse.json().catch(() => ({}))
      : {};

    const params = new URLSearchParams({
      fields: "date_start,date_stop,campaign_id,campaign_name,spend,actions,action_values",
      level: "campaign",
      time_increment: "1",
      time_range: JSON.stringify({ since: periodSince, until: periodUntil }),
      limit: "500",
      access_token: token,
    });

    let next: string | null = `https://graph.facebook.com/v26.0/act_${account}/insights?${params}`;
    const sourceRows: MetaInsightSourceRow[] = [];
    for (let page = 0; next && page < 10; page += 1) {
      const response = await fetch(next);
      const payload = await response.json();
      if (!response.ok) {
        console.error("Meta Insights", response.status, JSON.stringify(payload));
        return new Response(JSON.stringify({ error: payload?.error?.message ?? "Falha na API da Meta" }), {
          status: 502,
          headers: { ...cors, "Content-Type": "application/json" },
        });
      }
      sourceRows.push(...((payload.data ?? []) as MetaInsightSourceRow[]));
      next = payload.paging?.next ?? null;
    }

    const rows = sourceRows.map((row) => {
      const checkouts = actionValue(row.actions, ["initiate_checkout", "initiated_checkout"]);
      const purchases = preferredPurchaseValue(row.actions);
      const revenue = preferredPurchaseValue(row.action_values);
      const spend = Number(row.spend ?? 0);
      return {
        date: row.date_start,
        campaign_id: row.campaign_id,
        campaign_name: row.campaign_name || "Sem nome",
        spend,
        checkouts,
        purchases,
        revenue,
        cost_per_checkout: checkouts > 0 ? spend / checkouts : null,
        cost_per_purchase: purchases > 0 ? spend / purchases : null,
      };
    });

    const metaPurchaseActions = sourceRows.reduce<Record<string, number>>((acc, row) => {
      for (const action of row.actions ?? []) {
        const type = action.action_type ?? "";
        if (type === "purchase" || type.endsWith("_purchase")) {
          acc[type] = (acc[type] ?? 0) + Number(action.value ?? 0);
        }
      }
      return acc;
    }, {});

    const summary = rows.reduce((acc, row) => ({
      spend: acc.spend + row.spend,
      checkouts: acc.checkouts + row.checkouts,
      purchases: acc.purchases + row.purchases,
      revenue: acc.revenue + row.revenue,
    }), { spend: 0, checkouts: 0, purchases: 0, revenue: 0 });

    return new Response(JSON.stringify({
      configured: true,
      period: {
        since: periodSince,
        until: periodUntil,
        timezone: "America/Fortaleza",
        meta_timezone: accountInfo.timezone_name ?? null,
        meta_utc_offset: accountInfo.timezone_offset_hours_utc ?? null,
      },
      paymentSales,
      diagnostics: { meta_purchase_actions: metaPurchaseActions },
      summary: {
        ...summary,
        cost_per_checkout: summary.checkouts > 0 ? summary.spend / summary.checkouts : null,
        cost_per_purchase: summary.purchases > 0 ? summary.spend / summary.purchases : null,
        roas: summary.spend > 0 ? summary.revenue / summary.spend : null,
      },
      rows,
    }), { headers: { ...cors, "Content-Type": "application/json" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro interno";
    const status = message === "Acesso negado" ? 403 : message === "Não autenticado" ? 401 : 500;
    return new Response(JSON.stringify({ error: message }), {
      status,
      headers: { ...cors, "Content-Type": "application/json" },
    });
  }
});
