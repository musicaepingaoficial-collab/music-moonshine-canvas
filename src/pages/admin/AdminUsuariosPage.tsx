import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/ErrorState";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/skeleton";
import { Search, Users, Disc, Trash2, Eye, Phone, CreditCard, Calendar, User, MessageCircle, ChevronRight, KeyRound, Loader2, Download } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/hooks/useUser";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import { WhatsAppRecoveryDialog } from "@/components/admin/WhatsAppRecoveryDialog";
import { sendPasswordReset } from "@/components/auth/ForgotPasswordDialog";
import { TemporaryPasswordDialog } from "@/components/admin/TemporaryPasswordDialog";
import {
  buildClientsCsv,
  classifyClient,
  getCurrentSubscription,
  getClientCategoryLabel,
  type ClientCategory,
  type ClientExportRow,
  type ClientSubscriptionExport,
} from "@/lib/adminClientExport";

interface UserWithSub extends ClientExportRow {
  assinaturas: ClientSubscriptionExport[];
}

type PlanFilter = "all" | "free" | "mensal" | "semestral" | "trimestral" | "anual" | "vitalicio";

const PLAN_FILTERS: { value: PlanFilter; label: string }[] = [
  { value: "all", label: "Todos" },
  { value: "free", label: "Sem plano ativo" },
  { value: "mensal", label: "Mensal" },
  { value: "semestral", label: "Semestral" },
  { value: "trimestral", label: "Trimestral" },
  { value: "anual", label: "Anual" },
  { value: "vitalicio", label: "Vitalício" },
];

type RecoveryFilter = "all" | "contacted" | "not_contacted" | "stale";
type CustomerFilter = "all" | ClientCategory;

const AdminUsuariosPage = () => {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [planFilter, setPlanFilter] = useState<PlanFilter>("all");
  const [customerFilter, setCustomerFilter] = useState<CustomerFilter>("all");
  const [recoveryFilter, setRecoveryFilter] = useState<RecoveryFilter>("all");
  const [deleteTarget, setDeleteTarget] = useState<UserWithSub | null>(null);
  const [viewTarget, setViewTarget] = useState<UserWithSub | null>(null);
  const [waTarget, setWaTarget] = useState<UserWithSub | null>(null);
  const [confirmText, setConfirmText] = useState("");
  const [resetTarget, setResetTarget] = useState<UserWithSub | null>(null);
  const [temporaryPasswordTarget, setTemporaryPasswordTarget] = useState<UserWithSub | null>(null);
  const [sendingReset, setSendingReset] = useState(false);

  const handleSendReset = async (email: string) => {
    setSendingReset(true);
    try {
      await sendPasswordReset(email);
      toast.success(`Email de redefinição de senha enviado para ${email}.`);
      setResetTarget(null);
    } catch (err: any) {
      toast.error(err.message || "Erro ao enviar email de redefinição.");
    } finally {
      setSendingReset(false);
    }
  };
  const queryClient = useQueryClient();
  const { user: currentUser } = useAuth();

  const { data: users, isLoading, error, refetch } = useQuery({
    queryKey: ["admin-users"],
    queryFn: async () => {
      console.log("[AdminUsuarios:fetch] Starting fetch...");
      const pageSize = 1000;
      const profiles: Omit<UserWithSub, "assinaturas" | "referred_by">[] = [];
      for (let from = 0; ; from += pageSize) {
        const { data, error } = await supabase
          .from("profiles")
          .select("id, name, email, whatsapp, cpf, has_discografias, created_at, updated_at, avatar_url, anonymized_at")
          .neq("email", "")
          .order("created_at", { ascending: false })
          .range(from, from + pageSize - 1);
        if (error) {
          console.error("[AdminUsuarios:fetch] Error fetching profiles:", error);
          throw error;
        }
        profiles.push(...((data ?? []) as Omit<UserWithSub, "assinaturas" | "referred_by">[]));
        if (!data || data.length < pageSize) break;
      }

      console.log(`[AdminUsuarios:fetch] Fetched ${profiles.length} profiles`);

      // Fetch subscriptions for all users
      const subscriptions: (ClientSubscriptionExport & { user_id: string })[] = [];
      for (let from = 0; ; from += pageSize) {
        const { data, error } = await supabase
          .from("assinaturas")
          .select("id, user_id, plan, status, price, starts_at, expires_at, created_at")
          .order("created_at", { ascending: false })
          .range(from, from + pageSize - 1);
        if (error) {
          console.error("[AdminUsuarios:fetch] Error fetching subscriptions:", error);
          throw error;
        }
        subscriptions.push(...((data ?? []) as (ClientSubscriptionExport & { user_id: string })[]));
        if (!data || data.length < pageSize) break;
      }

      // Fetch referral info
      const { data: refs, error: refsError } = await supabase
        .from("indicacoes")
        .select(`
          referred_user_id,
          afiliados (
            profiles (
              email
            )
          )
        `);

      if (refsError) {
        console.error("[AdminUsuarios:fetch] Error fetching referrals:", refsError);
      }

      const subscriptionsByUser = new Map<string, ClientSubscriptionExport[]>();
      for (const subscription of subscriptions) {
        const list = subscriptionsByUser.get(subscription.user_id) ?? [];
        list.push(subscription);
        subscriptionsByUser.set(subscription.user_id, list);
      }

      const mappedData = profiles.map((u) => {
        const userRef = (refs ?? []).find(r => r.referred_user_id === u.id);
        const referrerEmail = (userRef?.afiliados as any)?.profiles?.email;

        return {
          ...u,
          assinaturas: subscriptionsByUser.get(u.id) ?? [],
          referred_by: referrerEmail
        };
      }) as UserWithSub[];

      console.log("[AdminUsuarios:fetch] Fetch complete and data mapped");
      return mappedData;
    },
  });

  const { data: recoveryMap } = useQuery({
    queryKey: ["admin-users-recovery-log"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("whatsapp_recovery_log")
        .select("user_id, sent_at, template_id")
        .order("sent_at", { ascending: false });
      if (error) throw error;
      const map = new Map<string, { sent_at: string; template_id: string | null }>();
      for (const row of data ?? []) {
        if (!map.has(row.user_id)) {
          map.set(row.user_id, { sent_at: row.sent_at, template_id: row.template_id });
        }
      }
      return map;
    },
  });

  const toggleDiscografiasMutation = useMutation({
    mutationFn: async ({ userId, enabled }: { userId: string; enabled: boolean }) => {
      console.log(`[AdminUsuarios] Toggling discografias for ${userId} to ${enabled}`);
      const { error } = await supabase
        .from("profiles")
        .update({ has_discografias: enabled })
        .eq("id", userId);
      if (error) throw error;
      return { enabled, userId };
    },
    onSuccess: (data) => {
      console.log(`[AdminUsuarios] Successfully toggled discografias for ${data.userId}`);
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      toast.success(data.enabled ? "Módulo Discografia ativado!" : "Módulo Discografia desativado!");
    },
    onError: (error: any) => {
      console.error("[AdminUsuarios] Error toggling discografias:", error);
      toast.error(error.message || "Erro ao atualizar acesso.");
    },
  });

  const deleteUserMutation = useMutation({
    mutationFn: async (userId: string) => {
      const { data, error } = await supabase.functions.invoke("admin-delete-user", {
        body: { target_user_id: userId },
      });
      if (error) throw error;
      if ((data as any)?.error) throw new Error((data as any).error);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      toast.success("Usuário excluído com sucesso.");
      setDeleteTarget(null);
      setConfirmText("");
    },
    onError: (e: any) => {
      toast.error(e?.message || "Erro ao excluir usuário.");
    },
  });

  const getActivePlan = (u: UserWithSub) =>
    getCurrentSubscription(u)?.plan ?? "free";
  const hasIncludedDiscographies = (u: UserWithSub) => {
    const plan = getCurrentSubscription(u)?.plan;
    return plan === "vitalicio" || plan === "anual";
  };

  const planCounts = (users ?? []).reduce<Record<string, number>>((acc, u) => {
    const p = getActivePlan(u);
    acc[p] = (acc[p] ?? 0) + 1;
    return acc;
  }, {});

  const customerCounts = (users ?? []).reduce<Record<CustomerFilter, number>>((acc, user) => {
    acc.all += 1;
    acc[classifyClient(user)] += 1;
    return acc;
  }, { all: 0, active: 0, registered_only: 0, inactive: 0 });

  const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;
  const filtered = (users ?? []).filter((u) => {
    const matchesSearch =
      u.name.toLowerCase().includes(search.toLowerCase()) ||
      u.email.toLowerCase().includes(search.toLowerCase()) ||
      (u.whatsapp || "").includes(search) ||
      (u.cpf || "").includes(search);
    if (!matchesSearch) return false;
    if (customerFilter !== "all" && classifyClient(u) !== customerFilter) return false;
    if (planFilter !== "all" && getActivePlan(u) !== planFilter) return false;
    if (recoveryFilter !== "all") {
      const rec = recoveryMap?.get(u.id);
      if (recoveryFilter === "contacted" && !rec) return false;
      if (recoveryFilter === "not_contacted" && rec) return false;
      if (recoveryFilter === "stale") {
        if (!rec) return false;
        if (Date.now() - new Date(rec.sent_at).getTime() < SEVEN_DAYS) return false;
      }
    }
    return true;
  });

  const exportClients = () => {
    const rows = filtered.map((client) => {
      const recovery = recoveryMap?.get(client.id);
      return {
        ...client,
        recovery_sent_at: recovery?.sent_at ?? null,
        recovery_template_id: recovery?.template_id ?? null,
      };
    });
    const csv = buildClientsCsv(rows);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `clientes-${customerFilter}-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`${rows.length} cliente${rows.length === 1 ? "" : "s"} exportado${rows.length === 1 ? "" : "s"}.`);
  };

  console.log("[AdminUsuarios:render]", { total: users?.length, filtered: filtered.length });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Usuários</h1>
        <p className="text-sm text-muted-foreground">Gerencie os usuários da plataforma</p>
      </div>

      {error && <ErrorState message="Erro ao carregar usuários." onRetry={() => refetch()} />}

      <Card className="border-0">
        <CardHeader className="pb-3 px-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Buscar..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-10"
                aria-label="Buscar usuários"
              />
            </div>
            <Badge variant="secondary" className="whitespace-nowrap w-fit">
              {filtered.length} usuário{filtered.length !== 1 ? "s" : ""}
            </Badge>
            <Button variant="outline" onClick={exportClients} disabled={!filtered.length || isLoading} className="gap-2 whitespace-nowrap">
              <Download className="h-4 w-4" /> Exportar CSV
            </Button>
          </div>
          <div className="mt-3">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Situação do cliente</p>
            <div className="flex flex-wrap gap-2">
              {([
                { value: "all", label: "Todos os clientes" },
                { value: "active", label: "Ativos" },
                { value: "registered_only", label: "Só se cadastraram" },
                { value: "inactive", label: "Já tiveram plano" },
              ] as { value: CustomerFilter; label: string }[]).map((filter) => (
                <Button
                  key={filter.value}
                  size="sm"
                  variant={customerFilter === filter.value ? "default" : "outline"}
                  onClick={() => setCustomerFilter(filter.value)}
                  className="h-9 text-xs"
                >
                  {filter.label}
                  <Badge variant="secondary" className="ml-2 h-5 px-1.5 text-[10px]">
                    {customerCounts[filter.value]}
                  </Badge>
                </Button>
              ))}
            </div>
          </div>
          <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Plano atual</p>
          <div className="flex flex-wrap gap-2 mt-3">
            {PLAN_FILTERS.map((f) => {
              const count =
                f.value === "all"
                  ? users?.length ?? 0
                  : planCounts[f.value] ?? 0;
              const active = planFilter === f.value;
              return (
                <Button
                  key={f.value}
                  size="sm"
                  variant={active ? "default" : "outline"}
                  onClick={() => setPlanFilter(f.value)}
                  className="h-8 text-xs"
                >
                  {f.label}
                  <Badge
                    variant="secondary"
                    className="ml-2 h-5 px-1.5 text-[10px]"
                  >
                    {count}
                  </Badge>
                </Button>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-2 mt-2">
            {([
              { v: "all", l: "Recuperação: todos" },
              { v: "not_contacted", l: "Não contactados" },
              { v: "contacted", l: "Já contactados" },
              { v: "stale", l: "Contactados há +7d" },
            ] as { v: RecoveryFilter; l: string }[]).map((f) => (
              <Button
                key={f.v}
                size="sm"
                variant={recoveryFilter === f.v ? "default" : "outline"}
                onClick={() => setRecoveryFilter(f.v)}
                className="h-8 text-xs"
              >
                {f.l}
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState icon={Users} title="Nenhum usuário encontrado" description="Tente alterar os termos da busca." />
          ) : (
              <div className="overflow-hidden">
                <Table className="w-full hidden md:table">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Nome</TableHead>
                      <TableHead className="hidden md:table-cell">Email / WhatsApp</TableHead>
                      <TableHead className="hidden lg:table-cell">Situação</TableHead>
                      <TableHead className="hidden lg:table-cell">Plano</TableHead>
                      <TableHead className="hidden xl:table-cell">Discografias</TableHead>
                      <TableHead className="hidden lg:table-cell">Cadastro</TableHead>
                      <TableHead className="hidden md:table-cell">Indicação de</TableHead>
                      <TableHead className="text-right hidden sm:table-cell">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.map((user) => (
                    <TableRow 
                      key={user.id} 
                      className="cursor-pointer hover:bg-muted/50 transition-colors"
                      onClick={() => navigate(`/admin/usuarios/${user.id}`)}
                    >
                        <TableCell className="font-black text-foreground uppercase tracking-tight">
                          <div className="flex flex-col">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate">{user.name || "SEM NOME"}</span>
                              <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0 md:hidden" />
                            </div>
                            <span className="text-[10px] font-bold text-primary lowercase md:hidden">
                              {getActivePlan(user)}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="text-muted-foreground hidden md:table-cell">
                          <div className="flex flex-col max-w-[200px]">
                            <span className="truncate">{user.email}</span>
                            <span className="text-xs text-primary/70">{user.whatsapp || "Sem WhatsApp"}</span>
                          </div>
                        </TableCell>
                        <TableCell className="hidden lg:table-cell">
                          <Badge variant={classifyClient(user) === "active" ? "default" : "secondary"}>
                            {getClientCategoryLabel(classifyClient(user))}
                          </Badge>
                        </TableCell>
                        <TableCell className="hidden lg:table-cell">
                          {getCurrentSubscription(user) ? (
                            <Badge className="bg-primary/20 text-primary border-0">
                              {getActivePlan(user)}
                            </Badge>
                          ) : (
                            <Badge variant="secondary">Free</Badge>
                          )}
                        </TableCell>
                        <TableCell className="hidden xl:table-cell">
                          <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                            <Switch 
                              checked={Boolean(user.has_discografias) || hasIncludedDiscographies(user)}
                              disabled={hasIncludedDiscographies(user) || toggleDiscografiasMutation.isPending}
                              onCheckedChange={(checked) => toggleDiscografiasMutation.mutate({ userId: user.id, enabled: checked })}
                            />
                          </div>
                        </TableCell>
                        <TableCell className="text-muted-foreground whitespace-nowrap hidden lg:table-cell">
                          {new Date(user.created_at).toLocaleDateString("pt-BR")}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground italic max-w-[150px] truncate hidden md:table-cell">
                          {user.referred_by || "—"}
                        </TableCell>
                        <TableCell className="text-right hidden sm:table-cell">
                          <div className="flex justify-end items-center gap-1" onClick={(e) => e.stopPropagation()}>
                            {(() => {
                              const rec = recoveryMap?.get(user.id);
                              return rec ? (
                                <Badge className="bg-emerald-500/15 text-emerald-600 border-0 text-[10px] mr-1" title={`Enviado em ${new Date(rec.sent_at).toLocaleString("pt-BR")}`}>
                                  Contactado
                                </Badge>
                              ) : null;
                            })()}
                             <Button size="icon" variant="ghost" className="text-primary hover:text-primary" onClick={() => {
                               if (!user.whatsapp) return toast.error("Usuário sem WhatsApp");
                               setWaTarget(user);
                             }}>
                               <MessageCircle className="h-4 w-4" />
                             </Button>
                             <Button
                               size="icon"
                               variant="ghost"
                               title="Enviar redefinição de senha"
                               aria-label={`Enviar redefinição de senha para ${user.email}`}
                               className="text-muted-foreground hover:text-foreground"
                               onClick={() => setResetTarget(user)}
                             >
                               <KeyRound className="h-4 w-4" />
                             </Button>
                             <Button size="icon" variant="ghost" className="text-destructive hover:text-destructive" disabled={currentUser?.id === user.id} onClick={() => { setDeleteTarget(user); setConfirmText(""); }}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                
                <div className="md:hidden space-y-2 pt-2">
                {filtered.map((user) => (
                  <div 
                    key={user.id} 
                    className="rounded-xl border bg-card p-4 shadow-sm space-y-3 cursor-pointer active:bg-muted transition-colors" 
                    onClick={() => navigate(`/admin/usuarios/${user.id}`)}
                  >
                      <div className="flex justify-between items-center gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="font-black text-foreground uppercase tracking-tight truncate leading-tight">
                            {user.name || "SEM NOME"}
                          </p>
                          <p className="text-xs font-bold text-primary uppercase mt-0.5">
                            {getActivePlan(user)}
                          </p>
                          <p className="mt-1 text-[10px] font-semibold uppercase text-muted-foreground">
                            {getClientCategoryLabel(classifyClient(user))}
                          </p>
                        </div>
                         <div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
                           <Button
                             size="icon"
                             variant="ghost"
                             title="Enviar redefinição de senha"
                             aria-label={`Enviar redefinição de senha para ${user.email}`}
                             className="text-muted-foreground hover:text-foreground"
                             onClick={() => setResetTarget(user)}
                           >
                             <KeyRound className="h-4 w-4" />
                           </Button>
                           <div className="flex flex-col items-end gap-1">
                            <span className="text-[10px] font-bold text-muted-foreground uppercase">Discografia</span>
                            <Switch 
                              checked={Boolean(user.has_discografias) || hasIncludedDiscographies(user)}
                              disabled={hasIncludedDiscographies(user) || toggleDiscografiasMutation.isPending}
                              onCheckedChange={(checked) => toggleDiscografiasMutation.mutate({ userId: user.id, enabled: checked })}
                            />
                          </div>
                          <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={!!deleteTarget} onOpenChange={(v) => { if (!v) { setDeleteTarget(null); setConfirmText(""); } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir usuário?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação é <strong>irreversível</strong>. Todos os dados de{" "}
              <strong>{deleteTarget?.name || deleteTarget?.email}</strong> ({deleteTarget?.email}) serão removidos: assinaturas, repertórios, favoritos, downloads, indicações e a conta de autenticação.
              <br /><br />
              Digite <strong>EXCLUIR</strong> para confirmar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Input
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="EXCLUIR"
            autoFocus
          />
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={confirmText !== "EXCLUIR" || deleteUserMutation.isPending}
              onClick={() => deleteTarget && deleteUserMutation.mutate(deleteTarget.id)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteUserMutation.isPending ? "Excluindo..." : "Excluir definitivamente"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!resetTarget} onOpenChange={(v) => { if (!v) setResetTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Recuperar acesso do cliente</AlertDialogTitle>
            <AlertDialogDescription>
              Envie um link para o cliente criar a própria senha ou gere uma senha temporária pronta para acesso.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={sendingReset}>Cancelar</AlertDialogCancel>
            <Button
              variant="outline"
              disabled={sendingReset}
              onClick={() => {
                setTemporaryPasswordTarget(resetTarget);
                setResetTarget(null);
              }}
            >
              Criar senha temporária
            </Button>
            <AlertDialogAction disabled={sendingReset} onClick={() => resetTarget && handleSendReset(resetTarget.email)}>
              {sendingReset ? <Loader2 className="h-4 w-4 animate-spin" /> : "Enviar link por e-mail"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <TemporaryPasswordDialog
        open={!!temporaryPasswordTarget}
        onOpenChange={(open) => { if (!open) setTemporaryPasswordTarget(null); }}
        user={temporaryPasswordTarget}
      />

      <Dialog open={!!viewTarget} onOpenChange={(v) => !v && setViewTarget(null)}>
        <DialogContent className="max-w-md w-[95vw] sm:w-full max-h-[90vh] overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>Detalhes do Usuário</DialogTitle>
            <DialogDescription className="text-xs">
              Informações detalhadas sobre o cadastro.
            </DialogDescription>
          </DialogHeader>

          {viewTarget && (
            <div className="space-y-6 pt-4">
              <div className="flex items-center gap-4">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <User className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="font-bold text-lg leading-tight">{viewTarget.name || "Sem Nome"}</h3>
                  <p className="text-sm text-muted-foreground">{viewTarget.email}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1">
                    <Phone className="h-3 w-3" /> WhatsApp
                  </span>
                  <p className="text-sm">{viewTarget.whatsapp || "—"}</p>
                </div>
                <div className="space-y-1">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1">
                    <CreditCard className="h-3 w-3" /> CPF
                  </span>
                  <p className="text-sm">{viewTarget.cpf || "—"}</p>
                </div>
                <div className="space-y-1">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1">
                    <Calendar className="h-3 w-3" /> Cadastro (Brasília)
                  </span>
                  <p className="text-sm">
                    {new Date(viewTarget.created_at).toLocaleString("pt-BR", { 
                      timeZone: "America/Sao_Paulo",
                      day: "2-digit",
                      month: "2-digit",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit"
                    })}
                  </p>
                </div>
                <div className="space-y-1">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1">
                    <Disc className="h-3 w-3" /> Discografias
                  </span>
                  <p className="text-sm">{viewTarget.has_discografias ? "Liberado" : "Bloqueado"}</p>
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1">
                  <CreditCard className="h-3 w-3" /> Histórico de Assinaturas
                </span>
                <div className="rounded-md border border-border divide-y divide-border overflow-hidden">
                  {viewTarget.assinaturas.length > 0 ? (
                    viewTarget.assinaturas.map((sub, i) => (
                      <div key={i} className="flex items-center justify-between p-3 text-sm">
                        <div className="flex flex-col">
                          <span className="font-medium">{sub.plan.toUpperCase()}</span>
                          <span className="text-xs text-muted-foreground">
                            Início: {sub.created_at ? new Date(sub.created_at).toLocaleDateString("pt-BR") : "—"}
                          </span>
                        </div>
                        <div className="text-right">
                          <Badge className={`text-[10px] uppercase border-0 ${
                            sub.status === "active" ? "bg-primary/20 text-primary" : "bg-muted text-muted-foreground"
                          }`}>
                            {sub.status === "active" ? "Ativa" : sub.status}
                          </Badge>
                          {sub.expires_at && sub.status === "active" && (
                            <p className="text-[10px] text-muted-foreground mt-1">
                              Expira: {new Date(sub.expires_at).toLocaleDateString("pt-BR")}
                            </p>
                          )}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="p-3 text-sm text-center text-muted-foreground italic">
                      Nenhuma assinatura encontrada
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <WhatsAppRecoveryDialog
        open={!!waTarget}
        onOpenChange={(v) => !v && setWaTarget(null)}
        user={waTarget ? { id: waTarget.id, name: waTarget.name, whatsapp: waTarget.whatsapp } : null}
      />
    </div>
  );
};

export default AdminUsuariosPage;
