import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useUpdateSiteSettings, type SiteSettings } from "@/hooks/useSiteSettings";
import { campaignImageUrl, campaignInstagramUrl, campaignVideoSource, readCampaignContent, readHiddenCampaignSections, type CampaignSection } from "@/lib/campaignLanding";
import { toast } from "sonner";

const fields = [
  { key: "announcement", label: "Texto da barra superior" },
  { key: "eyebrow", label: "Texto acima do título" },
  { key: "title", label: "Título principal" },
  { key: "subtitle", label: "Subtítulo", multiline: true },
  { key: "cta", label: "Texto do botão" },
  { key: "image", label: "URL da imagem principal (opcional)" },
  { key: "imageAlt", label: "Descrição acessível da imagem" },
  { key: "accent", label: "Cor dos botões e da barra superior" },
  { key: "videoTitle", label: "Título do bloco de vídeo" },
  { key: "videoCaption", label: "Legenda do vídeo" },
  { key: "videoPoster", label: "URL da capa do vídeo (opcional)" },
  { key: "catalogTitle", label: "Título dos repertórios recentes" },
  { key: "catalogRhythms", label: "Exemplos de ritmos disponíveis no catálogo" },
  { key: "finalTitle", label: "Título da chamada final" },
  { key: "finalDescription", label: "Texto da chamada final", multiline: true },
  { key: "video", label: "Vídeo da campanha (MP4, WebM, MOV, YouTube ou Vimeo)" },
  { key: "instagram", label: "Link do perfil oficial no Instagram (opcional)" },
  { key: "whatsapp", label: "WhatsApp da campanha (opcional)" },
  { key: "whatsappMessage", label: "Mensagem inicial do WhatsApp" },
  { key: "footerName", label: "Nome exibido no rodapé (opcional)" },
  { key: "coupon", label: "Código de cupom ativo para o pop-up (opcional)" },
  { key: "couponDelay", label: "Segundos até mostrar o desconto no checkout" },
  { key: "benefitsTitle", label: "Título dos benefícios" },
  { key: "benefits", label: "Benefícios (um por linha)", multiline: true },
  { key: "offerTitle", label: "Título da oferta" },
  { key: "offerDescription", label: "Descrição da oferta", multiline: true },
  { key: "planDescription", label: "Benefícios dos planos (um por linha)", multiline: true },
  { key: "annualDescription", label: "Texto adicional do plano anual" },
  { key: "planButton", label: "Texto inicial do botão de assinatura" },
  { key: "guarantee", label: "Texto de garantia antes do link dos Termos" },
  { key: "stepsTitle", label: "Título do bloco de instruções" },
  { key: "steps", label: "Instruções (uma por linha)", multiline: true },
  { key: "faqTitle", label: "Título das perguntas frequentes" },
  { key: "faq", label: "Perguntas frequentes (pergunta | resposta, uma por linha)", multiline: true },
] as const;

const sections: Record<CampaignSection, string> = {
  announcement: "Barra superior", heroImage: "Imagem principal", benefits: "Benefícios",
  catalog: "Repertórios recentes", video: "Vídeo", steps: "Como funciona", faq: "Perguntas frequentes",
  stickyOffer: "Botão fixo dos planos",
};

const groups = [
  { label: "Topo e aparência", fields: ["announcement", "eyebrow", "title", "subtitle", "cta", "image", "imageAlt", "accent"] },
  { label: "Vídeo e conteúdo", fields: ["videoTitle", "videoCaption", "videoPoster", "video", "catalogTitle", "catalogRhythms", "benefitsTitle", "benefits", "stepsTitle", "steps", "faqTitle", "faq"] },
  { label: "Oferta e desconto", fields: ["offerTitle", "offerDescription", "planDescription", "annualDescription", "planButton", "guarantee", "coupon", "couponDelay", "finalTitle", "finalDescription"] },
  { label: "Rodapé e contatos", fields: ["footerName", "whatsapp", "whatsappMessage", "instagram"] },
];

export function CampaignLandingEditor({ settings }: { settings: SiteSettings }) {
  const [draft, setDraft] = useState(() => readCampaignContent(settings.landing_page_content));
  const [hiddenSections, setHiddenSections] = useState(() => readHiddenCampaignSections(settings.landing_page_content));
  const update = useUpdateSiteSettings();

  async function save() {
    const content = readCampaignContent(draft);
    if ([content.image, content.videoPoster].some(url => url && !campaignImageUrl(url))) {
      toast.error("Use um link HTTPS ou um caminho do próprio site para a imagem.");
      return;
    }
    if (content.video && !campaignVideoSource(content.video)) {
      toast.error("Informe um link de vídeo válido do YouTube, Vimeo ou um arquivo MP4, WebM ou MOV.");
      return;
    }
    if (content.instagram && !campaignInstagramUrl(content.instagram)) {
      toast.error("Informe o link HTTPS do perfil oficial no Instagram.");
      return;
    }
    if (content.whatsapp && !/^(?:55)?\d{10,11}$/.test(content.whatsapp.replace(/\D/g, ""))) {
      toast.error("Confira o DDD e o número do WhatsApp.");
      return;
    }
    if (!/^\d+$/.test(content.couponDelay) || Number(content.couponDelay) < 5 || Number(content.couponDelay) > 600) {
      toast.error("Informe um tempo de 5 a 600 segundos.");
      return;
    }
    if (content.faq.split("\n").some(line => {
      if (!line.trim()) return false;
      const parts = line.split("|");
      return parts.length !== 2 || parts.some(part => !part.trim());
    })) {
      toast.error("Escreva cada pergunta no formato pergunta | resposta.");
      return;
    }
    try {
      await update.mutateAsync({ id: settings.id, values: { landing_page_content: { ...content, hiddenSections } } });
      setDraft(content);
      toast.success("Página de campanha atualizada.");
    } catch {
      toast.error("Não foi possível salvar a página de campanha.");
    }
  }

  return (
    <form className="space-y-4 rounded-xl border p-5" onSubmit={event => { event.preventDefault(); void save(); }}>
      <h2 className="text-xl font-semibold">Página de campanha</h2>
      <p className="text-sm text-muted-foreground">As alterações aparecem em /landingpage ao salvar. Os preços vêm do cadastro de planos.</p>
      <fieldset className="rounded-lg border p-4">
        <legend className="px-2 font-semibold">Blocos visíveis</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {(Object.entries(sections) as [CampaignSection, string][]).map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={!hiddenSections.includes(key)} onChange={event => {
                const visible = event.target.checked;
                setHiddenSections(previous => visible ? previous.filter(section => section !== key) : [...previous, key]);
              }} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      {groups.map((group, index) => <details key={group.label} open={index === 0 || undefined} className="rounded-lg border p-4">
        <summary className="cursor-pointer font-semibold">{group.label}</summary>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">{group.fields.map(key => {
        const field = fields.find(item => item.key === key)!;
        const id = `campaign-${field.key}`;
        const props = {
          id,
          value: draft[field.key],
          maxLength: "multiline" in field ? 4000 : 500,
          required: !["image", "video", "coupon", "instagram", "whatsapp", "footerName"].includes(field.key),
          onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
            setDraft(previous => ({ ...previous, [field.key]: event.target.value })),
        };
        return <div key={field.key} className={`space-y-2 ${"multiline" in field ? "sm:col-span-2" : ""}`}>
          <Label htmlFor={id}>{field.label}</Label>
          {"multiline" in field ? <Textarea {...props} rows={field.key === "faq" ? 7 : 4} /> : <Input {...props} type={field.key === "accent" ? "color" : "text"} />}
        </div>;
      })}</div></details>)}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={update.isPending}>{update.isPending ? "Salvando…" : "Salvar página"}</Button>
        <Button asChild variant="outline"><a href="/landingpage" target="_blank" rel="noopener noreferrer">Abrir página</a></Button>
      </div>
    </form>
  );
}
