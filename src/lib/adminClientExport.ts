export type ClientCategory = "active" | "registered_only" | "inactive";

export interface ClientSubscriptionExport {
  id?: string;
  plan: string;
  status: string;
  price?: number | null;
  starts_at?: string | null;
  expires_at?: string | null;
  created_at?: string | null;
}

export interface ClientExportRow {
  id: string;
  name: string;
  email: string;
  whatsapp: string | null;
  cpf: string | null;
  has_discografias: boolean | null;
  created_at: string;
  updated_at?: string | null;
  avatar_url?: string | null;
  anonymized_at?: string | null;
  referred_by?: string | null;
  recovery_sent_at?: string | null;
  recovery_template_id?: string | null;
  assinaturas: ClientSubscriptionExport[];
}

const CATEGORY_LABELS: Record<ClientCategory, string> = {
  active: "Ativo",
  registered_only: "Somente cadastrado",
  inactive: "Ex-cliente",
};

export function getClientCategoryLabel(category: ClientCategory) {
  return CATEGORY_LABELS[category];
}

export function isSubscriptionCurrent(subscription: ClientSubscriptionExport, now = new Date()): boolean {
  if (subscription.plan === "trial" || subscription.status !== "active") return false;
  return !subscription.expires_at || new Date(subscription.expires_at).getTime() > now.getTime();
}

export function getCurrentSubscription(client: ClientExportRow, now = new Date()) {
  return client.assinaturas.find((subscription) => isSubscriptionCurrent(subscription, now)) ?? null;
}

export function classifyClient(client: ClientExportRow, now = new Date()): ClientCategory {
  if (getCurrentSubscription(client, now)) return "active";
  return client.assinaturas.some((subscription) => subscription.plan !== "trial")
    ? "inactive"
    : "registered_only";
}

function dateTime(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("pt-BR", { timeZone: "America/Fortaleza" });
}

function dateOnly(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("pt-BR", { timeZone: "America/Fortaleza" });
}

function safeSpreadsheetValue(value: unknown) {
  const text = value == null ? "" : String(value);
  return /^[=+\-@]/.test(text) ? `'${text}` : text;
}

function csvCell(value: unknown) {
  return `"${safeSpreadsheetValue(value).replace(/"/g, '""')}"`;
}

export function buildClientsCsv(clients: ClientExportRow[], now = new Date()): string {
  const headers = [
    "Categoria do cliente", "ID", "Nome", "E-mail", "WhatsApp", "CPF",
    "Cadastrado em", "Atualizado em", "Plano atual", "Status atual",
    "Início do plano atual", "Vencimento do plano atual", "Dias restantes",
    "Discografias liberadas", "Indicado por", "Total de assinaturas",
    "Total registrado em planos", "Primeira assinatura", "Última assinatura",
    "Histórico de planos", "Histórico de status", "Histórico de valores",
    "Histórico de inícios", "Histórico de vencimentos", "Último contato de recuperação",
    "Modelo da recuperação", "Avatar", "Anonimizado em",
  ];

  const rows = clients.map((client) => {
    const category = classifyClient(client, now);
    const current = getCurrentSubscription(client, now);
    const paidSubscriptions = client.assinaturas.filter((subscription) => subscription.plan !== "trial");
    const chronological = [...paidSubscriptions].sort((a, b) =>
      new Date(a.created_at || a.starts_at || 0).getTime() - new Date(b.created_at || b.starts_at || 0).getTime());
    const daysRemaining = current?.expires_at
      ? Math.max(0, Math.ceil((new Date(current.expires_at).getTime() - now.getTime()) / 86_400_000))
      : current ? "Sem vencimento" : "";
    const total = paidSubscriptions.reduce((sum, subscription) => sum + Number(subscription.price || 0), 0);
    const hasDiscographies = Boolean(client.has_discografias)
      || current?.plan === "anual"
      || current?.plan === "vitalicio";

    return [
      CATEGORY_LABELS[category], client.id, client.name, client.email, client.whatsapp, client.cpf,
      dateTime(client.created_at), dateTime(client.updated_at), current?.plan || "", current?.status || "",
      dateOnly(current?.starts_at), dateOnly(current?.expires_at), daysRemaining,
      hasDiscographies ? "Sim" : "Não", client.referred_by || "", paidSubscriptions.length,
      total.toFixed(2).replace(".", ","), dateOnly(chronological[0]?.starts_at || chronological[0]?.created_at),
      dateOnly(chronological.at(-1)?.starts_at || chronological.at(-1)?.created_at),
      chronological.map((subscription) => subscription.plan).join(" | "),
      chronological.map((subscription) => subscription.status).join(" | "),
      chronological.map((subscription) => Number(subscription.price || 0).toFixed(2).replace(".", ",")).join(" | "),
      chronological.map((subscription) => dateOnly(subscription.starts_at)).join(" | "),
      chronological.map((subscription) => dateOnly(subscription.expires_at) || "Sem vencimento").join(" | "),
      dateTime(client.recovery_sent_at), client.recovery_template_id || "", client.avatar_url || "",
      dateTime(client.anonymized_at),
    ];
  });

  return `\ufeff${[headers, ...rows].map((row) => row.map(csvCell).join(";")).join("\r\n")}`;
}
