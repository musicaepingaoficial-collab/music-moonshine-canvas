import { emailTemplate } from "./templates.ts";

interface SubscriptionPaymentConfirmationInput {
  customerName: string | null;
  planName: string;
  expiresAt: string | null;
  isLifetime: boolean;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export function buildSubscriptionPaymentConfirmation(
  input: SubscriptionPaymentConfirmationInput,
): { subject: string; html: string } {
  const greeting = input.customerName ? `Olá, ${escapeHtml(input.customerName)}!` : "Olá!";
  const planName = escapeHtml(input.planName);
  const validity = input.isLifetime
    ? "Seu acesso é vitalício e não expira."
    : `Seu acesso está liberado até <strong>${new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Fortaleza",
    }).format(new Date(input.expiresAt!))}</strong>.`;

  return {
    subject: "Pagamento confirmado! Seu acesso está ativo",
    html: emailTemplate(`
      <h2>${greeting}</h2>
      <p>Recebemos seu pagamento do plano <strong>${planName}</strong>.</p>
      <p>${validity}</p>
      <p>Seu acesso já está ativo e os downloads foram liberados.</p>
      <div style="text-align: center;">
        <a href="https://www.musicaepinga.com.br/dashboard" class="button">
          Acessar o painel
        </a>
      </div>
    `),
  };
}
