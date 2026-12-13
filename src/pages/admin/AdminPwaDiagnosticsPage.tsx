import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, AlertTriangle, RefreshCw, Smartphone } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type DiagnosticRow = {
  id: string;
  user_id: string;
  event_type: string;
  track_id: string | null;
  reason: string | null;
  attempts: number | null;
  details: Record<string, unknown> | null;
  user_agent: string | null;
  created_at: string;
  user_name?: string;
  user_email?: string;
};

const eventLabels: Record<string, string> = {
  recovery_attempt: "Tentativa de recuperação",
  recovery_failed: "Falha após tentativas",
  possible_unexpected_termination: "Possível fechamento inesperado",
  pwa_update_ready: "Atualização disponível",
};

function compactDevice(userAgent: string | null) {
  if (!userAgent) return "Não identificado";
  const os = /Android/i.test(userAgent) ? "Android" : /iPhone|iPad/i.test(userAgent) ? "iOS" : /Windows/i.test(userAgent) ? "Windows" : /Mac OS/i.test(userAgent) ? "macOS" : "Outro sistema";
  const browser = /Edg\//i.test(userAgent) ? "Edge" : /Chrome\//i.test(userAgent) ? "Chrome" : /Safari\//i.test(userAgent) ? "Safari" : /Firefox\//i.test(userAgent) ? "Firefox" : "Outro navegador";
  return `${os} · ${browser}`;
}

export default function AdminPwaDiagnosticsPage() {
  const [period, setPeriod] = useState("7");
  const [eventType, setEventType] = useState("all");

  const query = useQuery({
    queryKey: ["playback-diagnostics", period, eventType],
    queryFn: async () => {
      const since = new Date(Date.now() - Number(period) * 86_400_000).toISOString();
      let request = supabase.from("playback_diagnostics")
        .select("*")
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(500);
      if (eventType !== "all") request = request.eq("event_type", eventType);
      const { data, error } = await request;
      if (error) throw error;
      const rows = (data || []) as DiagnosticRow[];
      const userIds = [...new Set(rows.map((row) => row.user_id))];
      if (!userIds.length) return rows;
      const { data: profiles } = await supabase.from("profiles")
        .select("id, name, email")
        .in("id", userIds);
      const profileMap = new Map((profiles || []).map((profile) => [profile.id, profile]));
      return rows.map((row) => ({
        ...row,
        user_name: profileMap.get(row.user_id)?.name,
        user_email: profileMap.get(row.user_id)?.email,
      }));
    },
  });

  const totals = useMemo(() => {
    const rows = query.data || [];
    return {
      recoveries: rows.filter((row) => row.event_type === "recovery_attempt").length,
      failures: rows.filter((row) => row.event_type === "recovery_failed").length,
      closures: rows.filter((row) => row.event_type === "possible_unexpected_termination").length,
      users: new Set(rows.map((row) => row.user_id)).size,
    };
  }, [query.data]);

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Diagnóstico do PWA</h1>
          <p className="text-sm text-muted-foreground">Falhas de reprodução, recuperações e possíveis encerramentos inesperados.</p>
        </div>
        <div className="flex gap-2">
          <Select value={eventType} onValueChange={setEventType}>
            <SelectTrigger className="w-[210px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os eventos</SelectItem>
              {Object.entries(eventLabels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={period} onValueChange={setPeriod}>
            <SelectTrigger className="w-[120px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="1">24 horas</SelectItem>
              <SelectItem value="7">7 dias</SelectItem>
              <SelectItem value="30">30 dias</SelectItem>
              <SelectItem value="90">90 dias</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" size="icon" onClick={() => query.refetch()} aria-label="Atualizar"><RefreshCw className="h-4 w-4" /></Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card><CardContent className="flex items-center gap-3 p-5"><Activity className="text-amber-500" /><div><p className="text-2xl font-bold">{totals.recoveries}</p><p className="text-xs text-muted-foreground">Recuperações</p></div></CardContent></Card>
        <Card><CardContent className="flex items-center gap-3 p-5"><AlertTriangle className="text-destructive" /><div><p className="text-2xl font-bold">{totals.failures}</p><p className="text-xs text-muted-foreground">Falhas definitivas</p></div></CardContent></Card>
        <Card><CardContent className="flex items-center gap-3 p-5"><Smartphone className="text-blue-500" /><div><p className="text-2xl font-bold">{totals.closures}</p><p className="text-xs text-muted-foreground">Possíveis fechamentos</p></div></CardContent></Card>
        <Card><CardContent className="flex items-center gap-3 p-5"><Smartphone className="text-primary" /><div><p className="text-2xl font-bold">{totals.users}</p><p className="text-xs text-muted-foreground">Usuários afetados</p></div></CardContent></Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Eventos recentes</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          {query.isLoading ? <p className="py-8 text-center text-muted-foreground">Carregando…</p> : query.isError ? (
            <p className="py-8 text-center text-destructive">Não foi possível carregar. A migração de diagnóstico precisa estar aplicada.</p>
          ) : !query.data?.length ? <p className="py-8 text-center text-muted-foreground">Nenhum evento no período.</p> : (
            <table className="w-full min-w-[850px] text-sm">
              <thead><tr className="border-b text-left text-muted-foreground"><th className="p-3">Data</th><th className="p-3">Evento</th><th className="p-3">Usuário</th><th className="p-3">Motivo</th><th className="p-3">Dispositivo</th><th className="p-3">Tentativa</th></tr></thead>
              <tbody>{query.data.map((row) => (
                <tr key={row.id} className="border-b border-border/50">
                  <td className="p-3 whitespace-nowrap">{new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(row.created_at))}</td>
                  <td className="p-3 font-medium">{eventLabels[row.event_type] || row.event_type}</td>
                  <td className="p-3"><div>{row.user_name || "Usuário"}</div><div className="text-xs text-muted-foreground">{row.user_email || row.user_id.slice(0, 8)}</div></td>
                  <td className="p-3">{row.reason || "—"}</td>
                  <td className="p-3">{compactDevice(row.user_agent)}</td>
                  <td className="p-3">{row.attempts || "—"}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
