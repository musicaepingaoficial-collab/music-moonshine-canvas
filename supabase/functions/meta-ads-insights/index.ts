import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeadersFor } from "../_shared/cors.ts";
import { getMetaInsightsSince } from "../_shared/meta-insights-date-range.ts";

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
    const { data: role } = await admin
      .from("user_roles")
      .select("id")
      .eq("user_id", user.id)
      .eq("role", "admin")
      .maybeSingle();
    if (!role) throw new Error("Acesso negado");

    const body = await req.json().catch(() => ({}));
    const customRange = typeof body.since === "string" && typeof body.until === "string";
    const allTime = !customRange && body.days === "all";
    const days = [7, 15, 30, 90].includes(Number(body.days)) ? Number(body.days) : 7;
    const until = customRange ? new Date(`${body.until}T23:59:59.999Z`) : new Date();
    const since = customRange ? new Date(`${body.since}T00:00:00.000Z`) : getMetaInsightsSince(until, allTime, days);
    if (Number.isNaN(since.getTime()) || Number.isNaN(until.getTime()) || since > until) {
      throw new Error("Período inválido");
    }
    if (since < getMetaInsightsSince(until, true, days)) {
      throw new Error("O período não pode ultrapassar 37 meses");
    }
    const iso = (date: Date) => date.toISOString().slice(0, 10);

    const { data: secrets } = await admin
      .from("pixel_settings_secrets")
      .select("meta_access_token, meta_ad_account_id")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const token = secrets?.meta_access_token?.trim();
    const rawAccount = secrets?.meta_ad_account_id?.trim();
    if (!token || !rawAccount) {
      return new Response(JSON.stringify({ configured: false, rows: [] }), {
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    const account = rawAccount.replace(/^act_/, "").replace(/\D/g, "");
    if (!account) throw new Error("ID da conta de anúncios inválido");

    const params = new URLSearchParams({
      fields: "date_start,date_stop,campaign_id,campaign_name,spend,actions,action_values",
      level: "campaign",
      time_increment: "1",
      time_range: JSON.stringify({ since: iso(since), until: iso(until) }),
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
      const purchases = actionValue(row.actions, ["purchase"]);
      const revenue = actionValue(row.action_values, ["purchase"]);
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

    const summary = rows.reduce((acc, row) => ({
      spend: acc.spend + row.spend,
      checkouts: acc.checkouts + row.checkouts,
      purchases: acc.purchases + row.purchases,
      revenue: acc.revenue + row.revenue,
    }), { spend: 0, checkouts: 0, purchases: 0, revenue: 0 });

    return new Response(JSON.stringify({
      configured: true,
      period: { since: iso(since), until: iso(until) },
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
