import type { Json } from "@/integrations/supabase/types";

export const campaignSeo = {
  title: "Repertórios atualizados para pendrive, paredão e som automotivo | Música e Pinga",
  description: "Repertórios em MP3 organizados por ritmo. Ouça no player e baixe por faixa ou repertório completo, com pagamento único a partir de R$ 19,90.",
  url: "https://musicaepinga.com.br/landingpage",
  image: "https://musicaepinga.com.br/logo.jpeg",
};

export const campaignDefaults = {
  announcement: "Repertórios em MP3 para DJs e som automotivo",
  eyebrow: "Repertório atualizado",
  title: "Seu pendrive atualizado sem passar horas procurando música",
  subtitle: "Entre no Música e Pinga, escute as pastas no player, baixe o que quiser e deixe tudo pronto para o carro, paredão ou caixa de som. Durante o seu plano, você acessa os novos repertórios sem pagar mensalidade.",
  cta: "Quero atualizar meu repertório",
  image: "",
  imageAlt: "Apresentação do Música e Pinga",
  video: "",
  videoTitle: "Veja o painel em funcionamento",
  videoCaption: "Escolha o ritmo, ouça as faixas e baixe o que quiser tocar.",
  videoPoster: "",
  catalogTitle: "Veja o que você encontra lá dentro",
  catalogRhythms: "Forró, piseiro, arrocha, funk, sertanejo, pagode, axé, reggae e eletrônicas",
  finalTitle: "Pronto para atualizar seu repertório?",
  finalDescription: "Escolha o período de acesso, pague uma única vez e comece a ouvir e baixar após a confirmação.",
  instagram: "https://www.instagram.com/musicaepinga/",
  whatsapp: "",
  whatsappMessage: "Olá, quero tirar uma dúvida sobre o Música e Pinga.",
  footerName: "",
  coupon: "",
  couponDelay: "45",
  benefitsTitle: "Mais tempo tocando. Menos tempo procurando.",
  benefits: "Pastas organizadas por ritmo\nPlayer para ouvir antes de baixar\nDownload por faixa ou repertório completo\nAcesso pelo celular e computador",
  offerTitle: "Escolha por quanto tempo quer ficar atualizado",
  offerDescription: "Pagamento único pelo Mercado Pago. Sem mensalidade e sem renovação automática.",
  planDescription: "Player para ouvir antes de baixar\nDownloads de faixas e repertórios\nNovos repertórios durante o período contratado",
  annualDescription: "Discografias completas inclusas",
  planButton: "Quero o",
  guarantee: "Você paga uma única vez pelo período escolhido. Se precisar cancelar, consulte o prazo de 7 dias e as condições nos",
  stepsTitle: "Como funciona",
  steps: "Escolha seu plano e pague por Pix ou cartão.\nApós a confirmação, crie sua senha e acesse os repertórios.\nOuça no player e baixe para celular, computador ou pendrive.",
  faqTitle: "Perguntas frequentes",
  accent: "#bef264",
  faq: "Como recebo meu acesso?|Após a confirmação do pagamento, crie sua senha no checkout e use o mesmo e-mail para entrar.\nFunciona no celular?|Sim. Acesse pelo navegador do celular ou do computador.\nPosso usar um pendrive?|Sim. Depois de baixar os arquivos MP3, copie-os para o pendrive.\nO plano renova automaticamente?|Não. O pagamento é único para o período escolhido.\nQual é a diferença entre mensal, semestral e anual?|O mensal dá 30 dias de acesso, o semestral 180 dias e o anual 365 dias. As discografias completas estão incluídas no anual.\nO que são as discografias completas do plano anual?|São coleções completas de vários artistas, organizadas em arquivos ZIP para download.\nComo funciona o cancelamento em até 7 dias?|Solicite ao suporte em até 7 dias corridos da contratação, conforme os Termos de Uso.\nComo solicito ajuda com uma compra?|Use o botão de WhatsApp no rodapé e informe o e-mail usado na compra.",
};

export const campaignSections = ["announcement", "heroImage", "benefits", "catalog", "video", "steps", "faq", "stickyOffer"] as const;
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
