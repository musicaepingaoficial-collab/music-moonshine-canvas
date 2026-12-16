import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { 
  Eye, 
  ArrowLeft, 
  Globe, 
  Smartphone, 
  DollarSign,
  ShoppingCart,
  CreditCard,
  TrendingUp,
  CalendarIcon,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { 
  AreaChart, 
  Area, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  PieChart,
  Pie
} from "recharts";
import { useState } from "react";
import { differenceInCalendarDays, format, subDays, subMonths, startOfDay, endOfDay, isWithinInterval } from "date-fns";
import { ptBR } from "date-fns/locale";
import type { DateRange } from "react-day-picker";
import { averageTicket, resultAfterAds, returnOnAdSpend } from "@/lib/metaAdsMetrics";

const COLORS = ['#8884d8', '#82ca9d', '#ffc658', '#ff8042', '#0088FE', '#00C49F'];

type MetaInsightRow = {
  date: string;
  campaign_id: string;
  campaign_name: string;
  spend: number;
  checkouts: number;
  purchases: number;
  revenue: number;
};

type MetaInsights = {
  configured: boolean;
  period?: { since: string; until: string; timezone: string; meta_timezone?: string | null; meta_utc_offset?: number | null };
  paymentSales?: {
    configured: boolean;
    error?: string;
    period?: { since: string; until: string; limited: boolean };
    rawRecords?: number;
    distinctPayments?: number;
    duplicates?: number;
    duplicateOrders?: number;
    repeatedOrders?: number;
    missingPaymentId?: number;
    approvedSales?: number;
    approvedRevenue?: number;
    byStatus?: {
      approved: number;
      pending: number;
      expired: number;
      cancelled: number;
      refunded: number;
      test: number;
    };
  };
  summary?: {
    spend: number;
    checkouts: number;
    purchases: number;
    revenue: number;
    cost_per_checkout: number | null;
    cost_per_purchase: number | null;
    roas: number | null;
  };
  rows: MetaInsightRow[];
};

const money = (value: number | null | undefined) =>
  value == null
    ? "—"
    : new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);

export default function AdminSalesPageStats() {
  const navigate = useNavigate();
  const [dateRange, setDateRange] = useState<number | "all" | "custom">(7);
  const [customRange, setCustomRange] = useState<DateRange>();
  const now = new Date();
  const presetDays = typeof dateRange === "number" ? dateRange : 7;
  const periodStart = dateRange === "custom" && customRange?.from
    ? startOfDay(customRange.from)
    : dateRange === "all"
      ? startOfDay(subMonths(now, 37))
      : startOfDay(subDays(now, presetDays - 1));
  const periodEnd = dateRange === "custom" && customRange?.to
    ? endOfDay(customRange.to)
    : endOfDay(now);
  const sinceKey = format(periodStart, "yyyy-MM-dd");
  const untilKey = format(periodEnd, "yyyy-MM-dd");

  const { data: views, isLoading } = useQuery({
    queryKey: ["sales-page-views-full", sinceKey, untilKey],
    queryFn: async () => {
      const query = supabase
        .from("sales_page_views")
        .select("*")
        .gte("created_at", periodStart.toISOString())
        .lte("created_at", periodEnd.toISOString())
        .order("created_at", { ascending: true });

      const { data, error } = await query;
      if (error) throw error;
      return data || [];
    }
  });

  const { data: metaInsights, isLoading: loadingMeta, error: metaError } = useQuery<MetaInsights>({
    queryKey: ["meta-ads-insights", sinceKey, untilKey],
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("meta-ads-insights", {
        body: { since: sinceKey, until: untilKey },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      return data as MetaInsights;
    },
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  if (isLoading || loadingMeta) {
    return (
      <div className="flex h-[400px] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  // 1. Chart Data (Views by Day)
  const chartDays = Math.max(0, differenceInCalendarDays(periodEnd, periodStart));
  const chartData = Array.from({ length: chartDays + 1 }).map((_, i) => {
    const date = subDays(periodEnd, chartDays - i);
    const dateKey = format(date, "yyyy-MM-dd");
    const dateLabel = format(date, dateRange === "all" || dateRange === "custom" ? "dd/MM/yy" : "dd/MM");
    const count = views?.filter(v => 
      format(new Date(v.created_at), "yyyy-MM-dd") === dateKey
    ).length || 0;
    return { name: dateLabel, views: count };
  });

  // 2. Referrer Stats
  const referrers = views?.reduce<Record<string, number>>((acc, v) => {
    let ref = "Direto / Outros";
    if (v.referrer) {
      try {
        const url = new URL(v.referrer);
        ref = url.hostname.replace("www.", "");
        if (ref.includes("instagram.com")) ref = "Instagram";
        if (ref.includes("facebook.com")) ref = "Facebook";
        if (ref.includes("google.com")) ref = "Google";
      } catch {
        ref = v.referrer;
      }
    }
    acc[ref] = (acc[ref] || 0) + 1;
    return acc;
  }, {});

  const referrerData = Object.entries(referrers || {})
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 5);

  // 3. Device Stats
  const devices = views?.reduce<Record<string, number>>((acc, v) => {
    const ua = v.user_agent?.toLowerCase() || "";
    let device = "Desktop";
    if (ua.includes("mobi") || ua.includes("android") || ua.includes("iphone")) device = "Mobile";
    acc[device] = (acc[device] || 0) + 1;
    return acc;
  }, {});

  const deviceData = Object.entries(devices || {}).map(([name, value]) => ({ name, value }));

  const campaignData = Object.values((metaInsights?.rows ?? []).reduce<Record<string, MetaInsightRow>>((acc, row) => {
    const current = acc[row.campaign_id] ?? { ...row, date: "" };
    current.spend += acc[row.campaign_id] ? row.spend : 0;
    current.checkouts += acc[row.campaign_id] ? row.checkouts : 0;
    current.purchases += acc[row.campaign_id] ? row.purchases : 0;
    current.revenue += acc[row.campaign_id] ? row.revenue : 0;
    acc[row.campaign_id] = current;
    return acc;
  }, {})).sort((a, b) => b.spend - a.spend);
  const paymentSales = metaInsights?.paymentSales;
  const approvedSales = paymentSales?.configured ? paymentSales.approvedSales ?? 0 : null;
  const summaryRevenue = paymentSales?.configured ? paymentSales.approvedRevenue ?? 0 : null;
  const summarySpend = metaInsights?.summary?.spend ?? 0;
  const attributedPurchases = metaInsights?.summary?.purchases ?? 0;
  const summaryResult = summaryRevenue == null ? null : resultAfterAds(summaryRevenue, summarySpend);
  const summaryRoas = summaryRevenue == null ? null : returnOnAdSpend(summaryRevenue, summarySpend);
  const summaryTicket = summaryRevenue == null || approvedSales == null ? null : averageTicket(summaryRevenue, approvedSales);

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate("/admin")} className="rounded-full">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-3xl font-black text-foreground tracking-tight">Análise de Vendas</h1>
            <p className="text-sm text-muted-foreground">Métricas detalhadas da página de vendas</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 bg-muted/50 p-1 rounded-xl">
          <div className="flex items-center gap-1">
            {[
              { label: "7d", val: 7 },
              { label: "15d", val: 15 },
              { label: "30d", val: 30 },
              { label: "90d", val: 90 },
              { label: "Máx. 37m", val: "all" as const },
            ].map((r) => (
              <button
                key={r.val}
                onClick={() => setDateRange(r.val)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  dateRange === r.val ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant={dateRange === "custom" ? "secondary" : "ghost"} size="sm" className="h-8 text-xs font-bold">
                <CalendarIcon className="mr-2 h-4 w-4" />
                {dateRange === "custom" && customRange?.from && customRange?.to
                  ? `${format(customRange.from, "dd/MM/yy")} – ${format(customRange.to, "dd/MM/yy")}`
                  : "Período"}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="end">
              <Calendar
                mode="range"
                selected={customRange}
                onSelect={(range) => {
                  setCustomRange(range);
                  if (range?.from && range?.to) setDateRange("custom");
                }}
                disabled={{ before: subMonths(now, 37), after: now }}
                defaultMonth={customRange?.from ?? now}
                locale={ptBR}
                initialFocus
              />
              <p className="border-t px-3 py-2 text-xs text-muted-foreground">Intervalo máximo: 37 meses.</p>
            </PopoverContent>
          </Popover>
        </div>
      </div>

      <div className="space-y-4">
        <div>
          <h2 className="text-xl font-bold">Meta Ads</h2>
          <p className="text-sm text-muted-foreground">
            Investimento e atribuição informados pela Meta; vendas reais confirmadas pelo Mercado Pago
            {dateRange === "all" ? " no período máximo permitido de 37 meses." : dateRange === "custom" ? ` entre ${format(periodStart, "dd/MM/yyyy")} e ${format(periodEnd, "dd/MM/yyyy")}.` : "."}
          </p>
        </div>
        {metaError && (
          <Card className="border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
            Não foi possível consultar a Meta: {(metaError as Error).message}
          </Card>
        )}
        {!metaError && !metaInsights?.configured && (
          <Card className="border-amber-500/30 bg-amber-500/5 p-4 text-sm">
            Informe a conta de anúncios em <strong>Pixels → Meta Pixel</strong> para ativar estas métricas.
          </Card>
        )}
        {metaInsights?.configured && (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
              {[
                { label: "Investimento", value: money(metaInsights.summary?.spend), icon: DollarSign },
                { label: "Faturamento aprovado", value: money(summaryRevenue), icon: TrendingUp },
                { label: "Resultado após anúncios", value: money(summaryResult), icon: DollarSign, valueClass: summaryResult != null && summaryResult >= 0 ? "text-emerald-500" : "text-destructive" },
                { label: "ROAS", value: summaryRoas == null ? "—" : `${summaryRoas.toFixed(2)}x`, icon: TrendingUp },
                { label: "Ticket médio", value: money(summaryTicket), icon: CreditCard },
                { label: "Checkouts", value: String(metaInsights.summary?.checkouts ?? 0), icon: ShoppingCart },
                { label: "Custo por checkout", value: money(metaInsights.summary?.cost_per_checkout), icon: CreditCard },
                { label: "Vendas aprovadas", value: approvedSales == null ? "—" : String(paymentSales?.approvedSales ?? 0), icon: TrendingUp },
                { label: "Custo por venda", value: money(approvedSales ? summarySpend / approvedSales : null), icon: DollarSign },
                { label: "Compras atribuídas (Meta)", value: String(attributedPurchases), icon: TrendingUp },
              ].map((item) => (
                <Card key={item.label}>
                  <CardContent className="pt-5">
                    <item.icon className="mb-3 h-5 w-5 text-primary" />
                    <p className="text-xs text-muted-foreground">{item.label}</p>
                    <p className={`mt-1 text-2xl font-black ${item.valueClass ?? ""}`}>{item.value}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Resultado após anúncios = pagamentos aprovados no Mercado Pago menos investimento. Período em America/Fortaleza. Não desconta taxas, impostos ou outros custos.
            </p>
            {!paymentSales?.configured && (
              <Card className="border-amber-500/30 bg-amber-500/5 p-4 text-sm">
                Não foi possível confirmar as vendas no Mercado Pago: {paymentSales?.error ?? "consulta indisponível"}.
              </Card>
            )}
            {paymentSales?.configured && paymentSales.byStatus && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">Auditoria dos pagamentos</CardTitle>
                  <CardDescription>
                    {paymentSales.rawRecords} registros e {paymentSales.distinctPayments} pagamentos distintos. Duplicidade por ID: {paymentSales.duplicates}. Pedidos com nova tentativa: {paymentSales.repeatedOrders} ({paymentSales.duplicateOrders} pagamentos adicionais).
                    {paymentSales.period?.limited && (
                      <> Dados financeiros de {format(new Date(`${paymentSales.period.since}T12:00:00`), "dd/MM/yyyy")} a {format(new Date(`${paymentSales.period.until}T12:00:00`), "dd/MM/yyyy")}, limite permitido pelo Mercado Pago. Os dados da Meta permanecem no período completo selecionado.</>
                    )}
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 lg:grid-cols-6">
                  {[
                    ["Aprovados", paymentSales.byStatus.approved],
                    ["Pendentes", paymentSales.byStatus.pending],
                    ["Expirados", paymentSales.byStatus.expired],
                    ["Cancelados", paymentSales.byStatus.cancelled],
                    ["Reembolsados", paymentSales.byStatus.refunded],
                    ["Testes", paymentSales.byStatus.test],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-lg border p-3">
                      <p className="text-xs text-muted-foreground">{label}</p>
                      <p className="text-xl font-black">{value}</p>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Resultado por campanha</CardTitle>
                <CardDescription>Valores consolidados no período selecionado.</CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full min-w-[1180px] text-sm">
                  <thead><tr className="border-b text-left text-muted-foreground">
                    <th className="pb-3">Campanha</th><th className="pb-3">Investimento</th>
                    <th className="pb-3">Checkouts</th><th className="pb-3">Custo/checkout</th>
                    <th className="pb-3">Compras atribuídas (Meta)</th><th className="pb-3">Custo/atribuição</th>
                    <th className="pb-3">Valor atribuído</th><th className="pb-3">Resultado atribuído</th><th className="pb-3">ROAS Meta</th>
                  </tr></thead>
                  <tbody className="divide-y">
                    {campaignData.map((row) => (
                      <tr key={row.campaign_id}>
                        <td className="py-3 font-medium">{row.campaign_name}</td>
                        <td className="py-3">{money(row.spend)}</td>
                        <td className="py-3">{row.checkouts}</td>
                        <td className="py-3">{money(row.checkouts ? row.spend / row.checkouts : null)}</td>
                        <td className="py-3">{row.purchases}</td>
                        <td className="py-3">{money(row.purchases ? row.spend / row.purchases : null)}</td>
                        <td className="py-3">{money(row.revenue)}</td>
                        <td className={`py-3 font-medium ${resultAfterAds(row.revenue, row.spend) >= 0 ? "text-emerald-500" : "text-destructive"}`}>
                          {money(resultAfterAds(row.revenue, row.spend))}
                        </td>
                        <td className="py-3">
                          {row.spend > 0 ? `${returnOnAdSpend(row.revenue, row.spend)!.toFixed(2)}x` : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </>
        )}
      </div>

      {/* Main Stats Summary */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="bg-primary/5 border-primary/10">
          <CardContent className="pt-6">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-primary/10 rounded-2xl">
                <Eye className="h-6 w-6 text-primary" />
              </div>
              <div>
                <p className="text-sm font-medium text-muted-foreground">Total de Visitas</p>
                <h3 className="text-3xl font-black tracking-tight">{views?.length || 0}</h3>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-blue-500/10 rounded-2xl">
                <Smartphone className="h-6 w-6 text-blue-500" />
              </div>
              <div>
                <p className="text-sm font-medium text-muted-foreground">Acesso Mobile</p>
                <h3 className="text-3xl font-black tracking-tight">
                  {Math.round(((devices?.["Mobile"] || 0) / (views?.length || 1)) * 100)}%
                </h3>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-emerald-500/10 rounded-2xl">
                <Globe className="h-6 w-6 text-emerald-500" />
              </div>
              <div>
                <p className="text-sm font-medium text-muted-foreground">Principal Origem</p>
                <h3 className="text-xl font-black tracking-tight truncate max-w-[150px]">
                  {referrerData[0]?.name || "N/A"}
                </h3>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Main Chart */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-lg font-bold">Fluxo de Visitas</CardTitle>
            <CardDescription>
              {dateRange === "all"
                ? "Visualizações diárias dos últimos 37 meses"
                : dateRange === "custom"
                  ? `Visualizações diárias entre ${format(periodStart, "dd/MM/yyyy")} e ${format(periodEnd, "dd/MM/yyyy")}`
                  : `Visualizações diárias nos últimos ${dateRange} dias`}
            </CardDescription>
          </CardHeader>
          <CardContent className="h-[350px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="colorViews" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--muted-foreground)/0.1)" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }} />
                <Tooltip 
                  contentStyle={{ backgroundColor: 'hsl(var(--card))', borderRadius: '12px', border: '1px solid hsl(var(--border))' }}
                  itemStyle={{ color: 'hsl(var(--primary))', fontWeight: 'bold' }}
                />
                <Area type="monotone" dataKey="views" stroke="hsl(var(--primary))" strokeWidth={3} fillOpacity={1} fill="url(#colorViews)" />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Origins Chart */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg font-bold">Origem do Tráfego</CardTitle>
            <CardDescription>De onde vêm os seus potenciais clientes</CardDescription>
          </CardHeader>
          <CardContent className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={referrerData} layout="vertical" margin={{ left: 20 }}>
                <XAxis type="number" hide />
                <YAxis dataKey="name" type="category" axisLine={false} tickLine={false} width={100} tick={{ fontSize: 12 }} />
                <Tooltip cursor={{ fill: 'transparent' }} />
                <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                  {referrerData.map((_, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Device Distribution */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg font-bold">Dispositivos</CardTitle>
            <CardDescription>Distribuição por tipo de aparelho</CardDescription>
          </CardHeader>
          <CardContent className="h-[300px] flex items-center justify-center">
             <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={deviceData}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={80}
                    paddingAngle={5}
                    dataKey="value"
                    label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                  >
                    {deviceData.map((_, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
             </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Recent Visits Table */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-lg font-bold">Últimos Acessos</CardTitle>
            <CardDescription>Log detalhado de acessos recentes</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-muted-foreground text-left">
                    <th className="pb-3 font-medium">Data/Hora</th>
                    <th className="pb-3 font-medium">Origem</th>
                    <th className="pb-3 font-medium">Dispositivo</th>
                    <th className="pb-3 font-medium">Usuário</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {views?.slice(-10).reverse().map((v) => (
                    <tr key={v.id} className="hover:bg-muted/50 transition-colors">
                      <td className="py-3 text-xs font-medium">
                        {format(new Date(v.created_at), "dd/MM HH:mm", { locale: ptBR })}
                      </td>
                      <td className="py-3">
                        <Badge variant="outline" className="text-[10px] truncate max-w-[150px]">
                          {v.referrer || "Direto"}
                        </Badge>
                      </td>
                      <td className="py-3 text-xs text-muted-foreground max-w-[200px] truncate">
                        {v.user_agent}
                      </td>
                      <td className="py-3 text-xs">
                        {v.user_id ? <Badge className="bg-emerald-500/10 text-emerald-500 border-none">Logado</Badge> : <span className="text-muted-foreground">Visitante</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
