import type { Json } from "@/integrations/supabase/types";

export const campaignDefaults = {
  announcement: "Repertórios em MP3 para DJs e som automotivo",
  eyebrow: "Repertórios em MP3",
  title: "Seu próximo set começa aqui.",
  subtitle: "Repertórios atualizados para DJs, paredões e som automotivo. Ouça no player e baixe as faixas ou o repertório completo em MP3.",
  cta: "Ver planos de acesso",
  image: "",
  imageAlt: "Apresentação do Música e Pinga",
  video: "",
  videoTitle: "Veja o painel em funcionamento",
  instagram: "",
  whatsapp: "",
  whatsappMessage: "Olá, quero tirar uma dúvida sobre o Música e Pinga.",
  footerName: "",
  coupon: "",
  couponDelay: "45",
  benefitsTitle: "Mais tempo tocando. Menos tempo procurando.",
  benefits: "Repertórios organizados por estilo\nPlayer para ouvir antes de baixar\nDownloads por faixa ou repertório completo\nAcesso pelo celular e computador",
  offerTitle: "Escolha seu plano",
  offerDescription: "PIX ou cartão pelo Mercado Pago. Sem renovação automática.",
  planDescription: "Player e downloads de repertórios.",
  annualDescription: "Inclui discografias completas.",
  planButton: "Assinar",
  guarantee: "Consulte o prazo de 7 dias e como solicitar cancelamento nos",
  stepsTitle: "Como funciona",
  steps: "Escolha um plano e pague por PIX ou cartão.\nCrie sua senha após a confirmação e explore os repertórios.\nOuça as faixas e baixe o que quiser tocar.",
  faqTitle: "Perguntas frequentes",
  notice: "Ouça no player e escolha entre baixar uma faixa ou o repertório completo.",
  accent: "#bef264",
  faq: "Como recebo meu acesso?|Após a confirmação do pagamento, crie sua senha no checkout e use o mesmo e-mail para entrar.\nFunciona no celular?|Sim. Você pode acessar pelo navegador do celular ou do computador.\nPosso usar um pendrive?|Você pode copiar os arquivos MP3 baixados para um pendrive.\nO plano renova automaticamente?|Os planos desta página não têm renovação automática.\nComo solicito ajuda com uma compra?|Fale com o suporte pelo contato no rodapé.",
};

export const campaignSections = ["announcement", "heroImage", "benefits", "video", "steps", "faq", "notice", "stickyOffer"] as const;
export type CampaignSection = typeof campaignSections[number];

export function readHiddenCampaignSections(value?: Json): CampaignSection[] {
  if (!value || typeof value !== "object" || Array.isArray(value) || !Array.isArray(value.hiddenSections)) return [];
  const hidden = value.hiddenSections;
  return campaignSections.filter(section => hidden.includes(section));
}

export function readCampaignContent(value?: Json) {
  const content = { ...campaignDefaults };
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const key of Object.keys(content) as (keyof typeof content)[]) {
      const field = value[key];
      if (typeof field === "string") content[key] = field.trim() || campaignDefaults[key];
    }
  }
  return content;
}

export function campaignInstagramUrl(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && ["instagram.com", "www.instagram.com"].includes(url.hostname)
      && !url.port && !url.username && !url.password && /^\/[\w.]{1,30}\/?$/.test(url.pathname)) {
      return `https://www.instagram.com${url.pathname}`;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function campaignVideoSource(value: string) {
  const safeUrl = campaignImageUrl(value);
  if (!safeUrl) return null;
  const url = new URL(safeUrl, "https://musicaepinga.com.br");
  if (/\.(mp4|webm|mov)$/i.test(url.pathname)) return { kind: "file", url: safeUrl } as const;
  const youtube = ["youtube.com", "www.youtube.com", "www.youtube-nocookie.com", "m.youtube.com"].includes(url.hostname)
    ? url.searchParams.get("v") || url.pathname.match(/^\/(?:embed|shorts)\/([^/]+)$/)?.[1]
    : url.hostname === "youtu.be" ? url.pathname.slice(1) : null;
  if (youtube && /^[\w-]{11}$/.test(youtube)) {
    return { kind: "youtube", url: `https://www.youtube-nocookie.com/embed/${youtube}?controls=0&enablejsapi=1&playsinline=1&autoplay=1&fs=0&rel=0` } as const;
  }
  const vimeo = ["vimeo.com", "www.vimeo.com", "player.vimeo.com"].includes(url.hostname)
    ? url.pathname.match(/^\/(?:video\/)?(\d+)(?:\/([a-z0-9]+))?\/?$/i)
    : null;
  if (!vimeo) return null;
  const token = url.searchParams.get("h") || vimeo[2];
  const params = new URLSearchParams({ controls: "0", title: "0", byline: "0", portrait: "0", autoplay: "1", playsinline: "1", dnt: "1" });
  if (token) params.set("h", token);
  return { kind: "vimeo", url: `https://player.vimeo.com/video/${vimeo[1]}?${params}` } as const;
}

export function campaignImageUrl(value: string) {
  if (/^\/(?![/\\])/.test(value)) return value;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}
