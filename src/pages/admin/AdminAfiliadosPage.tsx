import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { toast } from "sonner";
import {
  Copy,
  Edit,
  Eye,
  Users,
  MousePointerClick,
  UserPlus,
  CheckCircle2,
  DollarSign,
  Wallet,
  Gift,
  Download,
  PauseCircle,
  PlayCircle,
  ExternalLink,
  MessageCircle,
  Settings2,
} from "lucide-react";

interface AffiliateStat {
  afiliado_id: string;
  user_id: string;
  name: string | null;
  email: string | null;
  whatsapp: string | null;
  code: string;
  active: boolean;
  commission_percent: number;
  reward_months_granted: number;
  created_at: string;
  last_conversion_at: string | null;
  clicks: number;
  signups: number;
  pending: number;
  conversions: number;
  revenue: number;
  commission_due: number;
}
interface ProgramSettings {
  id: number;
  enabled: boolean;
  referrals_per_reward: number;
  months_per_reward: number;
  bonus_interval: number;
  bonus_months: number;
  require_approved_payment: boolean;
  commission_enabled: boolean;
  default_commission_percent: number;
  offer_text: string;
}
interface ReferralDetail {
  indicacao_id: string;
  referred_user_id: string | null;
  referred_name: string | null;
  referred_email: string | null;
  status: string;
  converted_at: string | null;
  plan: string | null;
  price: number | null;
}
interface RewardEvent {
  id: string;
  months_delta: number;
  event_type: string;
  reason: string | null;
  created_at: string;
}
const fmtBRL = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const PAGE_SIZE = 10;

export default function AdminAfiliadosPage() {
  const qc = useQueryClient(),
    navigate = useNavigate();
  const [search, setSearch] = useState(""),
    [status, setStatus] = useState("all"),
    [page, setPage] = useState(0);
  const [editing, setEditing] = useState<AffiliateStat | null>(null),
    [editValue, setEditValue] = useState("");
  const [detailId, setDetailId] = useState<string | null>(null),
    [adjusting, setAdjusting] = useState<AffiliateStat | null>(null);
  const [adjustMonths, setAdjustMonths] = useState("1"),
    [adjustReason, setAdjustReason] = useState("");
  const [reassigning, setReassigning] = useState<ReferralDetail | null>(null),
    [newAffiliateCode, setNewAffiliateCode] = useState(""),
    [reassignReason, setReassignReason] = useState("");
  const [settingsDraft, setSettingsDraft] = useState<ProgramSettings | null>(
    null,
  );

  const statsQ = useQuery<AffiliateStat[]>({
    queryKey: ["admin", "afiliados", "stats"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc(
        "admin_afiliados_stats",
      );
      if (error) throw error;
      return (data || []).map((r: any) => ({
        ...r,
        commission_percent: Number(r.commission_percent),
        reward_months_granted: Number(r.reward_months_granted),
        clicks: Number(r.clicks),
        signups: Number(r.signups),
        pending: Number(r.pending),
        conversions: Number(r.conversions),
        revenue: Number(r.revenue),
        commission_due: Number(r.commission_due),
      }));
    },
    retry: false,
  });
  const settingsQ = useQuery<ProgramSettings>({
    queryKey: ["affiliate-program-settings"],
    queryFn: async () => {
      const { data, error } = await (
        supabase.from("affiliate_program_settings" as any) as any
      )
        .select("*")
        .eq("id", 1)
        .single();
      if (error) throw error;
      return data;
    },
  });
  const settings = settingsDraft || settingsQ.data;
  const saveSettings = useMutation({
    mutationFn: async () => {
      if (!settings) throw new Error("Configuração não carregada");
      const { error } = await (
        supabase.from("affiliate_program_settings" as any) as any
      )
        .update({ ...settings, updated_at: new Date().toISOString() })
        .eq("id", 1);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Programa atualizado");
      setSettingsDraft(null);
      qc.invalidateQueries({ queryKey: ["affiliate-program-settings"] });
      qc.invalidateQueries({ queryKey: ["admin", "afiliados"] });
    },
    onError: (e: any) => toast.error(e.message),
  });
  const updateAffiliate = useMutation({
    mutationFn: async ({
      id,
      patch,
    }: {
      id: string;
      patch: Record<string, unknown>;
    }) => {
      const { error } = await (supabase.from("afiliados" as any) as any)
        .update(patch)
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Afiliado atualizado");
      setEditing(null);
      qc.invalidateQueries({ queryKey: ["admin", "afiliados"] });
    },
    onError: (e: any) => toast.error(e.message),
  });
  const adjustReward = useMutation({
    mutationFn: async () => {
      if (!adjusting) return;
      const { error } = await (supabase as any).rpc(
        "admin_adjust_affiliate_months",
        {
          _afiliado_id: adjusting.afiliado_id,
          _months: Number(adjustMonths),
          _reason: adjustReason,
        },
      );
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Assinatura ajustada e auditada");
      setAdjusting(null);
      setAdjustReason("");
      qc.invalidateQueries({ queryKey: ["admin", "afiliado"] });
    },
    onError: (e: any) => toast.error(e.message),
  });
  const reassignReferral = useMutation({
    mutationFn: async () => {
      if (!reassigning) return;
      const { error } = await (supabase as any).rpc(
        "admin_reassign_pending_referral",
        {
          _indicacao_id: reassigning.indicacao_id,
          _new_affiliate_code: newAffiliateCode,
          _reason: reassignReason,
        },
      );
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Indicação reatribuída e auditada");
      setReassigning(null);
      setNewAffiliateCode("");
      setReassignReason("");
      qc.invalidateQueries({ queryKey: ["admin", "afiliado"] });
      qc.invalidateQueries({ queryKey: ["admin", "afiliados"] });
    },
    onError: (e: any) => toast.error(e.message),
  });
  const detailQ = useQuery<ReferralDetail[]>({
    queryKey: ["admin", "afiliado", "detail", detailId],
    enabled: !!detailId,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc(
        "admin_afiliado_detail",
        { _afiliado_id: detailId },
      );
      if (error) throw error;
      return data || [];
    },
  });
  const rewardsQ = useQuery<RewardEvent[]>({
    queryKey: ["admin", "afiliado", "rewards", detailId],
    enabled: !!detailId,
    queryFn: async () => {
      const { data, error } = await (
        supabase.from("affiliate_reward_events" as any) as any
      )
        .select("*")
        .eq("afiliado_id", detailId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });
  const filtered = useMemo(
    () =>
      (statsQ.data || []).filter((s) => {
        const q = search.toLowerCase();
        return (
          (!q ||
            [s.name, s.email, s.code].some((v) =>
              v?.toLowerCase().includes(q),
            )) &&
          (status === "all" || (status === "active" ? s.active : !s.active))
        );
      }),
    [statsQ.data, search, status],
  );
  const paged = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE),
    detailRow = statsQ.data?.find((s) => s.afiliado_id === detailId);
  const totals = (statsQ.data || []).reduce(
    (a, s) => ({
      affiliates: a.affiliates + 1,
      clicks: a.clicks + s.clicks,
      pending: a.pending + s.pending,
      conversions: a.conversions + s.conversions,
      revenue: a.revenue + s.revenue,
      commission: a.commission + s.commission_due,
      months: a.months + s.reward_months_granted,
    }),
    {
      affiliates: 0,
      clicks: 0,
      pending: 0,
      conversions: 0,
      revenue: 0,
      commission: 0,
      months: 0,
    },
  );
  const copyLink = (code: string) => {
    navigator.clipboard.writeText(`${window.location.origin}/?ref=${code}`);
    toast.success("Link copiado");
  };
  const exportCsv = () => {
    const rows = [
      [
        "Nome",
        "E-mail",
        "Código",
        "Status",
        "Cliques",
        "Cadastros",
        "Conversões",
        "Meses",
        "Receita",
        "Comissão",
      ],
      ...filtered.map((s) => [
        s.name || "",
        s.email || "",
        s.code,
        s.active ? "Ativo" : "Suspenso",
        s.clicks,
        s.signups,
        s.conversions,
        s.reward_months_granted,
        s.revenue,
        s.commission_due,
      ]),
    ];
    const csv = rows
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(";"))
      .join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }),
    );
    a.download = `afiliados-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const setSetting = <K extends keyof ProgramSettings>(
    key: K,
    value: ProgramSettings[K],
  ) => settings && setSettingsDraft({ ...settings, [key]: value });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Afiliados</h1>
          <p className="text-sm text-muted-foreground">
            Gestão do programa, recompensas, conversões e comissões.
          </p>
        </div>
        <Button variant="outline" onClick={exportCsv}>
          <Download className="mr-2 h-4 w-4" />
          Exportar CSV
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-7">
        <Stat icon={Users} label="Afiliados" value={totals.affiliates} />
        <Stat icon={MousePointerClick} label="Cliques" value={totals.clicks} />
        <Stat icon={UserPlus} label="Pendentes" value={totals.pending} />
        <Stat
          icon={CheckCircle2}
          label="Conversões"
          value={totals.conversions}
        />
        <Stat icon={Gift} label="Meses concedidos" value={totals.months} />
        <Stat
          icon={DollarSign}
          label="Receita"
          value={fmtBRL(totals.revenue)}
        />
        <Stat
          icon={Wallet}
          label="Comissão"
          value={fmtBRL(totals.commission)}
        />
      </div>
      {settings && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Settings2 className="h-5 w-5" />
              Configuração do programa
            </CardTitle>
            <CardDescription>
              Alterações valem para as próximas conversões.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Toggle
                label="Programa ativo"
                checked={settings.enabled}
                onChange={(v) => setSetting("enabled", v)}
              />
              <Toggle
                label="Exigir pagamento aprovado"
                checked={settings.require_approved_payment}
                onChange={(v) => setSetting("require_approved_payment", v)}
              />
              <Toggle
                label="Comissão financeira"
                checked={settings.commission_enabled}
                onChange={(v) => setSetting("commission_enabled", v)}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <NumberField
                label="Indicações por prêmio"
                value={settings.referrals_per_reward}
                onChange={(v) => setSetting("referrals_per_reward", v)}
              />
              <NumberField
                label="Meses por prêmio"
                value={settings.months_per_reward}
                onChange={(v) => setSetting("months_per_reward", v)}
              />
              <NumberField
                label="Intervalo do bônus"
                value={settings.bonus_interval}
                onChange={(v) => setSetting("bonus_interval", v)}
              />
              <NumberField
                label="Meses extras"
                value={settings.bonus_months}
                onChange={(v) => setSetting("bonus_months", v)}
              />
              <NumberField
                label="Comissão padrão (%)"
                value={settings.default_commission_percent}
                onChange={(v) => setSetting("default_commission_percent", v)}
              />
            </div>
            <div>
              <Label>Texto da oferta</Label>
              <Textarea
                className="mt-2"
                value={settings.offer_text}
                onChange={(e) => setSetting("offer_text", e.target.value)}
              />
            </div>
            <Button
              onClick={() => saveSettings.mutate()}
              disabled={saveSettings.isPending || !settingsDraft}
            >
              Salvar configurações
            </Button>
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Lista de afiliados</CardTitle>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              placeholder="Buscar nome, e-mail ou código"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              className="sm:max-w-sm"
            />
            <Select
              value={status}
              onValueChange={(v) => {
                setStatus(v);
                setPage(0);
              }}
            >
              <SelectTrigger className="sm:w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                <SelectItem value="active">Ativos</SelectItem>
                <SelectItem value="paused">Suspensos</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {statsQ.error ? (
            <p className="text-sm text-destructive">
              {(statsQ.error as Error).message}
            </p>
          ) : statsQ.isLoading ? (
            <p>Carregando...</p>
          ) : (
            <>
              <div className="hidden overflow-x-auto lg:block">
                <AffiliateTable
                  rows={paged}
                  copy={copyLink}
                  edit={(s) => {
                    setEditing(s);
                    setEditValue(String(s.commission_percent));
                  }}
                  detail={setDetailId}
                  toggle={(s) =>
                    updateAffiliate.mutate({
                      id: s.afiliado_id,
                      patch: { active: !s.active },
                    })
                  }
                  adjust={setAdjusting}
                />
              </div>
              <div className="grid gap-3 lg:hidden">
                {paged.map((s) => (
                  <AffiliateCard
                    key={s.afiliado_id}
                    stat={s}
                    detail={() => setDetailId(s.afiliado_id)}
                    toggle={() =>
                      updateAffiliate.mutate({
                        id: s.afiliado_id,
                        patch: { active: !s.active },
                      })
                    }
                    copy={() => copyLink(s.code)}
                  />
                ))}
              </div>
              <div className="mt-4 flex items-center justify-between">
                <span className="text-xs text-muted-foreground">
                  {filtered.length} registro(s)
                </span>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page === 0}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    Anterior
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={(page + 1) * PAGE_SIZE >= filtered.length}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Próxima
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar comissão</DialogTitle>
          </DialogHeader>
          <Label>Percentual de {editing?.name || editing?.email}</Label>
          <Input
            type="number"
            min="0"
            max="100"
            value={editValue}
            onChange={(e) => setEditValue(e.target.value)}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>
              Cancelar
            </Button>
            <Button
              onClick={() =>
                editing &&
                updateAffiliate.mutate({
                  id: editing.afiliado_id,
                  patch: { commission_percent: Number(editValue) },
                })
              }
            >
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!adjusting} onOpenChange={(o) => !o && setAdjusting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ajustar meses de acesso</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Use valor negativo para remover meses. A ação ficará registrada.
          </p>
          <Label>Meses</Label>
          <Input
            type="number"
            value={adjustMonths}
            onChange={(e) => setAdjustMonths(e.target.value)}
          />
          <Label>Motivo</Label>
          <Textarea
            value={adjustReason}
            onChange={(e) => setAdjustReason(e.target.value)}
            placeholder="Explique o motivo"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setAdjusting(null)}>
              Cancelar
            </Button>
            <Button
              disabled={!adjustReason.trim() || Number(adjustMonths) === 0}
              onClick={() => adjustReward.mutate()}
            >
              Aplicar ajuste
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!reassigning}
        onOpenChange={(o) => !o && setReassigning(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Corrigir indicação pendente</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Informe o código do afiliado correto. Conversões já pagas não podem
            ser reatribuídas.
          </p>
          <Label>Novo código de afiliado</Label>
          <Input
            value={newAffiliateCode}
            onChange={(e) => setNewAffiliateCode(e.target.value)}
            placeholder="Ex.: ROBSON123"
          />
          <Label>Motivo</Label>
          <Textarea
            value={reassignReason}
            onChange={(e) => setReassignReason(e.target.value)}
            placeholder="Explique a correção"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setReassigning(null)}>
              Cancelar
            </Button>
            <Button
              disabled={
                !newAffiliateCode.trim() ||
                reassignReason.trim().length < 3 ||
                reassignReferral.isPending
              }
              onClick={() => reassignReferral.mutate()}
            >
              Reatribuir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Sheet open={!!detailId} onOpenChange={(o) => !o && setDetailId(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-3xl">
          <SheetHeader>
            <SheetTitle>
              {detailRow?.name || detailRow?.email || "Afiliado"}
            </SheetTitle>
          </SheetHeader>
          {detailRow && (
            <div className="mt-4 space-y-5">
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    navigate(`/admin/usuarios/${detailRow.user_id}`)
                  }
                >
                  <ExternalLink className="mr-2 h-4 w-4" />
                  Abrir usuário
                </Button>
                {detailRow.whatsapp && (
                  <Button size="sm" variant="outline" asChild>
                    <a
                      target="_blank"
                      rel="noreferrer"
                      href={`https://wa.me/${detailRow.whatsapp.replace(/\D/g, "")}`}
                    >
                      <MessageCircle className="mr-2 h-4 w-4" />
                      WhatsApp
                    </a>
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setAdjusting(detailRow)}
                >
                  <Gift className="mr-2 h-4 w-4" />
                  Ajustar meses
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Mini label="Conversões" value={detailRow.conversions} />
                <Mini label="Pendentes" value={detailRow.pending} />
                <Mini label="Meses" value={detailRow.reward_months_granted} />
                <Mini label="Receita" value={fmtBRL(detailRow.revenue)} />
              </div>
              <section>
                <h3 className="mb-2 font-semibold">Indicados</h3>
                <div className="space-y-2">
                  {(detailQ.data || []).map((d) => (
                    <div
                      key={d.indicacao_id}
                      className="rounded-md border p-3 text-sm"
                    >
                      <div className="flex justify-between gap-2">
                        <span>
                          {d.referred_name ||
                            d.referred_email ||
                            "Usuário removido"}
                        </span>
                        <div className="flex items-center gap-2">
                          <Badge
                            variant={d.converted_at ? "default" : "secondary"}
                          >
                            {d.converted_at ? "Convertido" : "Pendente"}
                          </Badge>
                          {!d.converted_at && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setReassigning(d)}
                            >
                              Corrigir
                            </Button>
                          )}
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {d.plan || "Sem plano"} ·{" "}
                        {d.price ? fmtBRL(Number(d.price)) : "—"}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
              <section>
                <h3 className="mb-2 font-semibold">
                  Histórico de recompensas e ajustes
                </h3>
                <div className="space-y-2">
                  {(rewardsQ.data || []).length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Nenhum evento registrado ainda.
                    </p>
                  ) : (
                    (rewardsQ.data || []).map((e) => (
                      <div
                        key={e.id}
                        className="flex justify-between rounded-md border p-3 text-sm"
                      >
                        <div>
                          <p className="font-medium">
                            {e.months_delta > 0 ? "+" : ""}
                            {e.months_delta} mês(es)
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {e.reason || e.event_type}
                          </p>
                        </div>
                        <span className="text-xs text-muted-foreground">
                          {new Date(e.created_at).toLocaleDateString("pt-BR")}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
function Stat({
  icon: Icon,
  label,
  value,
}: {
  icon: any;
  label: string;
  value: string | number;
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-4">
        <Icon className="h-5 w-5 text-primary" />
        <div>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="text-lg font-semibold">{value}</p>
        </div>
      </CardContent>
    </Card>
  );
}
function Mini({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-md bg-muted p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-semibold">{value}</p>
    </div>
  );
}
function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between rounded-md border p-3">
      <Label>{label}</Label>
      <Switch checked={checked} onCheckedChange={onChange} />
    </div>
  );
}
function NumberField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <Label>{label}</Label>
      <Input
        className="mt-2"
        type="number"
        min="0"
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}
function AffiliateTable({
  rows,
  copy,
  edit,
  detail,
  toggle,
  adjust,
}: {
  rows: AffiliateStat[];
  copy: (c: string) => void;
  edit: (s: AffiliateStat) => void;
  detail: (id: string) => void;
  toggle: (s: AffiliateStat) => void;
  adjust: (s: AffiliateStat) => void;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Afiliado</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Cliques</TableHead>
          <TableHead>Cadastros</TableHead>
          <TableHead>Conversões</TableHead>
          <TableHead>Meses</TableHead>
          <TableHead>Receita</TableHead>
          <TableHead>Comissão</TableHead>
          <TableHead>Ações</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((s) => (
          <TableRow key={s.afiliado_id}>
            <TableCell>
              <p className="font-medium">{s.name || "—"}</p>
              <p className="text-xs text-muted-foreground">
                {s.email}
                <br />
                {s.code}
              </p>
            </TableCell>
            <TableCell>
              <Badge variant={s.active ? "default" : "secondary"}>
                {s.active ? "Ativo" : "Suspenso"}
              </Badge>
            </TableCell>
            <TableCell>{s.clicks}</TableCell>
            <TableCell>{s.signups}</TableCell>
            <TableCell>{s.conversions}</TableCell>
            <TableCell>{s.reward_months_granted}</TableCell>
            <TableCell>{fmtBRL(s.revenue)}</TableCell>
            <TableCell>
              {fmtBRL(s.commission_due)}
              <br />
              <span className="text-xs text-muted-foreground">
                {s.commission_percent}%
              </span>
            </TableCell>
            <TableCell>
              <div className="flex">
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => copy(s.code)}
                >
                  <Copy className="h-4 w-4" />
                </Button>
                <Button size="icon" variant="ghost" onClick={() => edit(s)}>
                  <Edit className="h-4 w-4" />
                </Button>
                <Button size="icon" variant="ghost" onClick={() => adjust(s)}>
                  <Gift className="h-4 w-4" />
                </Button>
                <Button size="icon" variant="ghost" onClick={() => toggle(s)}>
                  {s.active ? (
                    <PauseCircle className="h-4 w-4" />
                  ) : (
                    <PlayCircle className="h-4 w-4" />
                  )}
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => detail(s.afiliado_id)}
                >
                  <Eye className="h-4 w-4" />
                </Button>
              </div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
function AffiliateCard({
  stat,
  detail,
  toggle,
  copy,
}: {
  stat: AffiliateStat;
  detail: () => void;
  toggle: () => void;
  copy: () => void;
}) {
  return (
    <div className="rounded-lg border p-4">
      <div className="flex justify-between">
        <div>
          <p className="font-semibold">{stat.name || stat.email}</p>
          <p className="text-xs text-muted-foreground">{stat.code}</p>
        </div>
        <Badge variant={stat.active ? "default" : "secondary"}>
          {stat.active ? "Ativo" : "Suspenso"}
        </Badge>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <Mini label="Conversões" value={stat.conversions} />
        <Mini label="Meses" value={stat.reward_months_granted} />
        <Mini label="Receita" value={fmtBRL(stat.revenue)} />
      </div>
      <div className="mt-3 flex gap-2">
        <Button size="sm" variant="outline" onClick={copy}>
          Copiar
        </Button>
        <Button size="sm" variant="outline" onClick={toggle}>
          {stat.active ? "Suspender" : "Ativar"}
        </Button>
        <Button size="sm" onClick={detail}>
          Detalhes
        </Button>
      </div>
    </div>
  );
}
