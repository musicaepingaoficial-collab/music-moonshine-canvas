import { repertoireCoverImage } from "@/lib/repertoireCovers";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  Check,
  Music2,
  Search,
  Download,
  Headphones,
  Smartphone,
  RefreshCw,
  Shield,
  Zap,
  Crown,
  MessageCircle,
  Play,
  Sparkles,
  Clock,
  XCircle,
  Library,
  ArrowRight,
  
  Award,
  CreditCard,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { useAuth } from "@/hooks/useUser";
import { formatCpf } from "@/lib/validators";
import logo from "@/assets/logo.webp";
import heroMockup from "@/assets/hero-mockup.webp";
const PublicCheckoutDialog = lazy(() =>
  import("@/components/subscription/PublicCheckoutDialog").then((m) => ({
    default: m.PublicCheckoutDialog,
  }))
);

import { useSiteSettings } from "@/hooks/useSiteSettings";
import { trackEvent } from "@/lib/pixels";

const GENRES = [
  "Sertanejo", "Funk", "Forró", "Piseiro", "Arrocha", "Flash Back",
  "Dance", "Eletrônicas", "Rock", "Pop", "Reggae", "Samba",
  "Pagode", "Hip Hop", "MPB", "Reggaeton", "Moda de Viola", "Gospel",
  "Axé", "Rap e Trap", "Românticas", "Brega", "Country", "Eurodance",
];

const PROBLEMS = [
  { icon: Clock, title: "Horas perdidas procurando", desc: "Você gasta seu tempo precioso garimpando músicas em sites duvidosos." },
  { icon: XCircle, title: "Links quebrados o tempo todo", desc: "Acha a música, clica para baixar e o link não funciona. De novo." },
  { icon: Music2, title: "Arquivos difíceis de usar", desc: "Faixas com vinheta, cortes, links quebrados ou nomes desorganizados atrapalham na hora de tocar." },
  { icon: Library, title: "Tudo desorganizado", desc: "Pastas confusas, sem capa, sem ordem. Um caos para tocar no evento." },
  { icon: RefreshCw, title: "Nunca atualizado", desc: "Quando você acha o site bom, ele para de receber músicas novas." },
  { icon: Smartphone, title: "Não funciona no celular", desc: "Sites travam no mobile, anúncios pop-up por todo lado, baixar é um inferno." },
];

const FEATURES = [
  { icon: Headphones, title: "Ouça antes de baixar", desc: "Player integrado: dê o play e escute cada faixa antes do download." },
  { icon: Download, title: "Download em 1 clique", desc: "Baixe faixa a faixa ou o pack completo com apenas um toque." },
  { icon: Search, title: "Pesquisa inteligente", desc: "Encontre qualquer música, artista ou estilo em segundos." },
  { icon: RefreshCw, title: "Atualizações mensais", desc: "Receba os hits novos direto no seu painel todos os meses." },
  { icon: Smartphone, title: "Funciona no celular", desc: "Sem instalar app. Acesse de qualquer lugar, no celular ou PC." },
  { icon: Music2, title: "MP3 sem vinhetas", desc: "Arquivos em qualidade mista, entre 128 kbps e 320 kbps." },
];

const FAQ = [
  { q: "Renova automaticamente?", a: "Não. Os planos são pagamentos únicos e não geram renovação automática." },
  { q: "Tem limite de downloads?", a: "Não. Durante a vigência do plano, não há limite de downloads." },
  { q: "Os arquivos baixados continuam comigo depois que o plano vence?", a: "Sim. Os arquivos que você já baixou permanecem no seu aparelho depois do vencimento do plano." },
  { q: "Qual é a qualidade dos MP3?", a: "A qualidade é mista: o acervo possui arquivos em 128 kbps e 320 kbps." },
  { q: "Em quantos aparelhos posso usar?", a: "A conta pode ser usada em um aparelho por vez." },
  { q: "O PIX libera o acesso em quanto tempo?", a: "A liberação é automática assim que o Mercado Pago confirma o PIX, normalmente de forma instantânea." },
  { q: "O cartão parcela em quantas vezes?", a: "O pagamento no cartão pode ser feito em até 3 vezes. Pode haver juros, e o Mercado Pago mostra as parcelas e o valor total antes da confirmação." },
  { q: "O que são as discografias?", a: "São discografias completas de vários artistas, organizadas em arquivos ZIP prontos para baixar. Estão inclusas no plano anual." },
  { q: "Qual é o horário do suporte?", a: "O suporte pelo WhatsApp funciona de segunda a sábado, das 8h às 18h." },
  { q: "Posso passar as músicas para um pendrive?", a: "Sim. Depois de baixar os arquivos para seu aparelho, você pode copiá-los para um pendrive." },
  { q: "Como recebo o acesso e crio minha senha?", a: "Após a confirmação do pagamento, você cria sua senha no próprio checkout e entra no painel com o e-mail informado na compra." },
  { q: "Funciona no celular?", a: "Sim. O painel funciona pelo navegador do celular, sem precisar instalar aplicativo." },
  { q: "Como funciona a garantia de 7 dias?", a: "Você pode solicitar o cancelamento em até 7 dias corridos após a compra pelo e-mail ou WhatsApp de suporte. O estorno é solicitado no mesmo meio de pagamento." },
];

type SalesRepertorio = {
  id: string;
  name: string;
  cover_url: string;
  created_at: string;
  badge_text: string | null;
  badge_bg_color: string | null;
  badge_text_color: string | null;
  track_count: number;
  track_examples: string[] | null;
};

type SalesPlan = Tables<"planos">;

const formatTrackCount = (count: number) => new Intl.NumberFormat("pt-BR").format(count);
const cleanTrackExample = (value: string) => value.replace(/^\s*\d+[.)-]?\s*/, "").replace(/\s+/g, " ").trim();
const isUsefulTrackExample = (value: string) => value.includes(" — ") && !/desconhecid[oa]/i.test(value);

const fadeUp = {
  initial: { opacity: 0, y: 24 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-60px" },
  transition: { duration: 0.55, ease: "easeOut" as const },
};

export default function LandingPage() {
  const { user } = useAuth();
  const [videoDuration, setVideoDuration] = useState<string | null>(null);
  const checkoutFromUrlHandled = useRef(false);
  const [scrolled, setScrolled] = useState(false);
  const [checkoutPlan, setCheckoutPlan] = useState<{ slug: string; name: string; price: number } | null>(null);
  const { data: siteSettings } = useSiteSettings();
  const officialWhatsApp = siteSettings?.whatsapp_number || siteSettings?.supplier_phone || "";
  const waNumber = officialWhatsApp.replace(/\D/g, "");
  const waLink = waNumber
    ? `https://wa.me/${waNumber}?text=${encodeURIComponent("Olá, quero saber mais sobre o painel")}`
    : null;

  const getEmbedUrl = (url: string) => {
    if (!url) return null;
    if (url.includes("vimeo.com/")) {
      const vimeoIdMatch = url.match(/vimeo\.com\/(\d+)/);
      if (vimeoIdMatch && vimeoIdMatch[1]) {
        return `https://player.vimeo.com/video/${vimeoIdMatch[1]}`;
      }
    }
    if (url.includes("youtube.com/watch?v=")) {
      return `https://www.youtube.com/embed/${url.split("v=")[1].split("&")[0]}`;
    }
    if (url.includes("youtu.be/")) {
      return `https://www.youtube.com/embed/${url.split("be/")[1].split("?")[0]}`;
    }
    return url;
  };

  const embedUrl = siteSettings?.sales_video_url ? getEmbedUrl(siteSettings.sales_video_url) : null;
  const isDirectVideo = embedUrl && (embedUrl.endsWith(".mp4") || embedUrl.endsWith(".webm") || embedUrl.includes("supabase"));

  useEffect(() => {
    const sourceUrl = siteSettings?.sales_video_url;
    if (!sourceUrl || !sourceUrl.includes("vimeo.com")) return;
    let cancelled = false;
    fetch(`https://vimeo.com/api/oembed.json?url=${encodeURIComponent(sourceUrl)}`)
      .then((response) => response.ok ? response.json() : null)
      .then((data: { duration?: number } | null) => {
        const seconds = Math.round(Number(data?.duration) || 0);
        if (!cancelled && seconds > 0) setVideoDuration(`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`);
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [siteSettings?.sales_video_url]);


  const { data: planos, isLoading: loadingPlanos, isError: plansError, refetch: refetchPlanos } = useQuery<SalesPlan[]>({
    queryKey: ["public-planos"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("planos")
        .select("*")
        .eq("active", true)
        .in("slug", ["mensal", "semestral", "anual"])
        .order("price", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: salesRepertorios = [], isLoading: loadingSalesRepertorios } = useQuery<SalesRepertorio[]>({
    queryKey: ["public-sales-repertorios"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_public_sales_repertorios");
      if (error) throw error;
      return (data ?? []) as SalesRepertorio[];
    },
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Scroll to hash target (e.g. /#planos) once content is mounted
  useEffect(() => {
    if (!window.location.hash) return;
    const id = window.location.hash.slice(1);
    let attempts = 0;
    const tryScroll = () => {
      const el = document.getElementById(id);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      } else if (attempts++ < 20) {
        setTimeout(tryScroll, 100);
      }
    };
    tryScroll();
  }, []);

  // Auto-abre checkout quando a URL traz ?checkout=<slug> (ex: /?checkout=mensal)
  useEffect(() => {
    if (!planos || planos.length === 0) return;
    if (checkoutPlan || checkoutFromUrlHandled.current) return;
    const params = new URLSearchParams(window.location.search);
    const slug = params.get("checkout");
    if (!slug) return;
    const found = planos.find((p) => p.slug === slug);
    if (found) {
      checkoutFromUrlHandled.current = true;
      setCheckoutPlan({ slug: found.slug, name: found.name, price: Number(found.price) });
    }
  }, [planos, checkoutPlan]);

  // Mitiga loop do "Voltar" e problemas de cache/redirect da Hostinger
  useEffect(() => {
    try {
      const ref = document.referrer;
      // Se estamos na landing e viemos de um erro ou redirect conhecido, limpamos o estado
      if (ref && (ref.includes("hostinger") || ref.includes("hstgr"))) {
        window.history.replaceState(null, "", "/" + window.location.hash);
      }

      // Se o usuário tenta voltar e cai num loop, forçamos a limpeza do histórico para esta sessão
      const sessionEntry = sessionStorage.getItem("landing_entry");
      if (!sessionEntry) {
        sessionStorage.setItem("landing_entry", Date.now().toString());
      } else if (window.history.length <= 2 && user) {
        // Se logado e com pouco histórico, evitamos o loop de redirect
        // mas permitimos se ele estiver ativamente no checkout
        if (!checkoutPlan) {
           // Silenciosamente garantir que ele não fique preso
           console.log("Back loop mitigation active");
        }
      }
    } catch (error) {
      console.warn("Não foi possível ajustar o histórico da página", error);
    }
  }, [user, checkoutPlan]);

  useEffect(() => {
    trackEvent("view_content", {
      content_ids: ["planos"],
      content_type: "product",
      content_category: "landing",
      content_name: "Página de vendas",
      value: 19.9,
      currency: "BRL",
    });
    
    // Track page view in the database for admin stats
    const recordPageView = async () => {
      console.log("Attempting to record page view...");
      try {
        const { error, data } = await supabase.from("sales_page_views").insert({
          user_id: user?.id,
          user_agent: navigator.userAgent,
          referrer: document.referrer
        }).select();
        
        if (error) {
          console.error("Supabase error tracking view:", error);
        } else {
          console.log("Page view recorded successfully:", data);
        }
      } catch (err) {
        console.error("Erro ao registrar visualização da página:", err);
      }
    };
    
    recordPageView();
  }, [user]);

  const handleStartVideo = () => {
    const video = document.querySelector('video');
    const overlay = document.getElementById('video-overlay');
    
    if (video) {
      video.play().catch(err => console.error("Erro ao dar play no vídeo:", err));
    }
    
    if (overlay) {
      overlay.classList.add('opacity-0', 'pointer-events-none');
      setTimeout(() => {
        overlay.style.display = 'none';
      }, 500);
    }
    
    // Se for iframe (YouTube/Vimeo), tentamos enviar comando de play via postMessage
    const iframe = document.querySelector('iframe');
    if (iframe && iframe.contentWindow) {
      if (embedUrl?.includes('vimeo')) {
        iframe.contentWindow.postMessage('{"method":"play"}', '*');
      } else if (embedUrl?.includes('youtube')) {
        iframe.contentWindow.postMessage('{"event":"command","func":"playVideo","args":""}', '*');
      }
    }
  };

  if (user && !checkoutPlan) return <Navigate to="/dashboard" replace />;

  const scrollToPrices = () => {
    document.getElementById("planos")?.scrollIntoView({ behavior: "smooth" });
  };

  const visiblePlanos = (planos ?? [])
    .filter((p) => ["mensal", "semestral", "anual"].includes(p.slug))
    .sort((a, b) => ["mensal", "semestral", "anual"].indexOf(a.slug) - ["mensal", "semestral", "anual"].indexOf(b.slug));

  return (
    <div className="min-h-screen bg-background text-foreground overflow-x-hidden selection:bg-primary/30">
      {/* NAV */}
      <header
        className={`fixed top-0 inset-x-0 z-50 transition-all duration-300 ${
          scrolled ? "bg-background/85 backdrop-blur-xl border-b border-border/60" : "bg-transparent"
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3">
            <img src={logo} alt="Repertório Música e Pinga" className="h-10 w-10 rounded-lg object-cover ring-1 ring-primary/40" />
            <span className="font-bold text-sm sm:text-base hidden sm:block">
              Repertório <span className="text-primary">Música e Pinga</span>
            </span>
          </Link>
          <div className="flex items-center gap-2 sm:gap-3">
            <Link to="/login">
              <Button variant="ghost" size="sm" className="text-foreground/80 hover:text-primary">
                Entrar
              </Button>
            </Link>
            <Button
              size="sm"
              onClick={scrollToPrices}
              className="bg-gradient-cta hover:opacity-90 text-primary-foreground shadow-glow font-semibold"
            >
              Ver planos
            </Button>
          </div>
        </div>
      </header>

      {/* HERO */}
      <section className="relative pt-28 sm:pt-36 pb-16 sm:pb-28 overflow-hidden">
        <div className="absolute inset-0 -z-10">
          <div className="absolute inset-0 bg-gradient-hero" />
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[900px] h-[900px] bg-primary/20 rounded-full blur-[160px]" />
          <div className="absolute bottom-0 right-0 w-[500px] h-[500px] bg-primary/10 rounded-full blur-[120px]" />
          <div
            className="absolute inset-0 opacity-[0.05]"
            style={{
              backgroundImage: "radial-gradient(circle at 1px 1px, hsl(var(--primary)) 1px, transparent 0)",
              backgroundSize: "32px 32px",
            }}
          />
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-[1.1fr_1fr] gap-10 lg:gap-12 items-center">
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
              className="text-center lg:text-left"
            >
              <div className="inline-flex items-center gap-2 rounded-full border border-primary/40 bg-primary/10 px-4 py-1.5 text-[11px] sm:text-xs font-semibold tracking-wider uppercase text-primary mb-6 backdrop-blur">
                <Sparkles className="h-3.5 w-3.5" />
                Para DJs, paredões e som automotivo
              </div>

              <h1 className="text-[2.25rem] leading-[1.05] sm:text-5xl lg:text-[4rem] lg:leading-[1.02] font-black tracking-tight">
                Repertórios atualizados para{" "}
                <span className="text-gradient-brand">ouvir e baixar em MP3</span>
              </h1>

              <p className="mt-5 sm:mt-6 text-base sm:text-lg text-muted-foreground max-w-xl lg:max-w-[560px] mx-auto lg:mx-0 leading-relaxed">
                Escute cada faixa no player e baixe música por música ou o pack completo. Funciona no celular,
                sem instalar app.
              </p>

              <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center lg:justify-start">
                <Button
                  size="lg"
                  onClick={scrollToPrices}
                  className="bg-gradient-cta hover:opacity-95 text-primary-foreground text-base h-14 px-8 font-bold shadow-glow animate-glow-pulse rounded-xl"
                >
                  <Play className="mr-2 h-5 w-5 fill-current" />
                  Ver planos — a partir de R$ 19,90
                </Button>
                {embedUrl && (
                  <Button size="lg" variant="outline" onClick={() => document.getElementById("demonstracao")?.scrollIntoView({ behavior: "smooth" })}
                    className="h-14 px-6 text-base font-semibold border-primary/40">
                    Ver o painel por dentro
                  </Button>
                )}
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-center lg:justify-start gap-x-5 gap-y-2 text-xs sm:text-sm text-muted-foreground">
                <div className="flex items-center gap-1.5"><Check className="h-4 w-4 text-primary" />Acesso após confirmação</div>
                <div className="flex items-center gap-1.5"><Check className="h-4 w-4 text-primary" />7 dias de garantia</div>
                <div className="flex items-center gap-1.5"><Check className="h-4 w-4 text-primary" />PIX ou cartão</div>
                <div className="flex items-center gap-1.5"><Check className="h-4 w-4 text-primary" />Download 1 clique</div>
                <div className="flex items-center gap-1.5"><Check className="h-4 w-4 text-primary" />Sem renovação automática</div>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.7, delay: 0.15 }}
              className="relative"
            >
              <div className="absolute -inset-6 bg-primary/25 blur-3xl rounded-full -z-10" />
              <div className="relative rounded-2xl overflow-hidden border border-primary/30 shadow-premium animate-float">
                <img
                  src={heroMockup}
                  alt="Painel Música e Pinga com repertórios organizados"
                  className="w-full h-auto"
                  width={1536}
                  height={1024}
                  fetchPriority="high"
                  decoding="async"
                />

              </div>

              {/* floating chips */}
              <div className="hidden sm:flex absolute -left-4 -bottom-4 lg:-left-8 lg:bottom-8 bg-card/90 backdrop-blur-xl border border-primary/30 rounded-2xl px-4 py-3 shadow-glow items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-primary/20 flex items-center justify-center">
                  <Music2 className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Conteúdo</div>
                  <div className="text-sm font-bold">Repertórios atualizados</div>
                </div>
              </div>
              <div className="hidden sm:flex absolute -right-4 -top-4 lg:-right-6 lg:top-12 bg-card/90 backdrop-blur-xl border border-primary/30 rounded-2xl px-4 py-3 shadow-glow items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-primary/20 flex items-center justify-center">
                  <Download className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Download em</div>
                  <div className="text-sm font-bold">1 clique • MP3</div>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* VSL VIDEO SECTION */}
      {embedUrl && (
        <section id="demonstracao" className="scroll-mt-20 py-12 bg-muted/20 border-y border-border/40">
          <div className="max-w-md mx-auto px-4">
            <div className="mb-5 text-center">
              <h2 className="text-2xl font-black">Veja o painel por dentro: buscar, ouvir e baixar</h2>
              <p className="mt-1 text-sm text-muted-foreground">{videoDuration ? `Duração: ${videoDuration}` : "A duração aparece no player"}</p>
            </div>
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              whileInView={{ opacity: 1, scale: 1 }}
              viewport={{ once: true }}
              className="relative aspect-[9/16] w-full overflow-hidden rounded-3xl border border-primary/20 bg-card shadow-premium group"
            >
              <img src={heroMockup} alt="Capa da demonstração do painel Música e Pinga" className="absolute inset-0 h-full w-full object-cover object-top" />
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-black/45 transition-opacity duration-500 group-hover:bg-black/35" id="video-overlay">
                <div className="mb-6 text-center px-6">
                  <h3 className="text-xl font-black text-white uppercase tracking-tighter mb-2 shadow-sm">
                    Demonstração do painel
                  </h3>
                  <p className="text-sm text-white/80 font-medium">Aperte para iniciar</p>
                </div>
                <Button
                  size="lg"
                  className="rounded-full w-20 h-20 bg-primary hover:bg-primary/90 text-primary-foreground shadow-glow animate-glow-pulse border-4 border-white/20"
                  onClick={handleStartVideo}
                >
                  <Play className="h-8 w-8 fill-current" />
                </Button>
              </div>

              {isDirectVideo ? (
                <video
                  src={embedUrl}
                  controls
                  playsInline
                  controlsList="nodownload nofullscreen noremoteplayback"
                  disablePictureInPicture
                  poster={heroMockup}
                  className="h-full w-full object-cover"
                  onLoadedMetadata={(event) => {
                    const seconds = Math.round(event.currentTarget.duration || 0);
                    if (seconds > 0) setVideoDuration(`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`);
                  }}
                />
              ) : (
                <iframe
                  src={`${embedUrl}${embedUrl.includes('?') ? '&' : '?'}controls=1&background=0&autoplay=0&muted=0&title=0&byline=0&portrait=0&badge=0&enablejsapi=1`}
                  className="h-full w-full"
                  title="Demonstração do painel Música e Pinga"
                  sandbox="allow-scripts allow-same-origin allow-presentation"
                  allow="autoplay; encrypted-media"
                  allowFullScreen
                />
              )}
            </motion.div>
            <Button onClick={scrollToPrices} className="mt-5 h-12 w-full bg-gradient-cta font-bold">Ver planos e preços</Button>
          </div>
        </section>
      )}


      {/* PROBLEM */}
      <section className="py-20 sm:py-28">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div {...fadeUp} className="text-center max-w-3xl mx-auto mb-14">
            <span className="inline-block text-xs uppercase tracking-[0.2em] text-destructive/80 font-semibold mb-3">
              Você reconhece isso?
            </span>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight">
              Cansado de perder tempo com{" "}
              <span className="text-destructive">sites quebrados</span> e músicas em baixa qualidade?
            </h2>
          </motion.div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {PROBLEMS.map((p, i) => (
              <motion.div
                key={p.title}
                {...fadeUp}
                transition={{ duration: 0.5, delay: i * 0.05 }}
              >
                <Card className="p-6 bg-card/60 border-border/60 h-full hover:border-destructive/40 transition-colors">
                  <div className="h-11 w-11 rounded-xl bg-destructive/10 flex items-center justify-center mb-4">
                    <p.icon className="h-5 w-5 text-destructive" />
                  </div>
                  <h3 className="font-bold text-base mb-1.5">{p.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{p.desc}</p>
                </Card>
              </motion.div>
            ))}
          </div>

          <motion.div {...fadeUp} className="mt-14 text-center">
            <p className="text-2xl sm:text-3xl font-black tracking-tight">
              Chega disso. <span className="text-gradient-brand">A gente resolve tudo.</span>
            </p>
            <div className="mt-6 flex justify-center">
              <Button size="lg" onClick={scrollToPrices} className="bg-gradient-cta h-12 px-6 font-bold">
                Ver planos de acesso
              </Button>
            </div>
            <ArrowRight className="h-8 w-8 text-primary mx-auto mt-4 rotate-90 animate-bounce" />
          </motion.div>

        </div>
      </section>

      {/* BENEFITS */}
      <section className="py-20 sm:py-28 border-t border-border/40 relative">
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-primary/5 to-transparent" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div {...fadeUp} className="text-center max-w-2xl mx-auto mb-14">
            <span className="inline-block text-xs uppercase tracking-[0.2em] text-primary font-semibold mb-3">
              A solução completa
            </span>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight">
              Tudo que você precisa em um <span className="text-gradient-brand">único painel</span>
            </h2>
            <p className="mt-4 text-muted-foreground text-base sm:text-lg">
              Recursos premium pensados para DJs, paredões, criadores e quem vive de música.
            </p>
          </motion.div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
            {FEATURES.map((f, i) => (
              <motion.div
                key={f.title}
                {...fadeUp}
                transition={{ duration: 0.45, delay: i * 0.04 }}
              >
                <Card className="p-5 h-full bg-card/60 border-border/60 hover:border-primary/60 hover:shadow-glow hover:-translate-y-1 transition-all duration-300 group">
                  <div className="h-12 w-12 rounded-xl bg-primary/10 flex items-center justify-center mb-4 group-hover:bg-primary/25 group-hover:scale-110 transition-all">
                    <f.icon className="h-6 w-6 text-primary" />
                  </div>
                  <h3 className="font-bold text-base mb-1.5">{f.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{f.desc}</p>
                </Card>
              </motion.div>
            ))}
          </div>

          <motion.div {...fadeUp} className="mt-12 text-center">
            <Button size="lg" onClick={scrollToPrices} className="bg-gradient-cta h-12 px-6 font-bold">
              Escolher meu plano
            </Button>
          </motion.div>
        </div>
      </section>


      {/* GENRES GRID */}
      <section className="py-20 sm:py-28 border-t border-border/40">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div {...fadeUp} className="text-center max-w-2xl mx-auto mb-12">
            <span className="inline-block text-xs uppercase tracking-[0.2em] text-primary font-semibold mb-3">
              Todos os estilos
            </span>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight">
              Do <span className="text-gradient-brand">Sertanejo</span> ao{" "}
              <span className="text-gradient-brand">Eletrônico</span>
            </h2>
            <p className="mt-4 text-muted-foreground text-base sm:text-lg">
              Repertórios organizados por estilo, prontos para diferentes públicos e eventos.
            </p>
          </motion.div>

          <motion.div {...fadeUp} className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {GENRES.map((g) => (
              <div
                key={g}
                className="group relative px-4 py-4 rounded-xl bg-card/60 border border-border/60 hover:border-primary/60 hover:bg-primary/10 transition-all cursor-default text-center"
              >
                <Music2 className="h-4 w-4 text-primary/70 mx-auto mb-1.5 group-hover:text-primary transition-colors" />
                <span className="text-sm font-medium">{g}</span>
              </div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* COVERS GALLERY */}
      <section className="py-20 sm:py-28 border-t border-border/40 relative overflow-hidden">
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-transparent via-primary/5 to-transparent" />
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div {...fadeUp} className="text-center max-w-2xl mx-auto mb-12">
            <span className="inline-block text-xs uppercase tracking-[0.2em] text-primary font-semibold mb-3">
              Atualizações constantes
            </span>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight">
              Veja os repertórios mais recentes do painel
            </h2>
            <p className="mt-4 text-muted-foreground text-base sm:text-lg">
              Repertórios prontos, organizados e atualizados — basta escolher e baixar.
            </p>
          </motion.div>

          <motion.div
            {...fadeUp}
            className="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6"
          >
            {loadingSalesRepertorios && Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="aspect-[3/5] animate-pulse rounded-xl border border-border/60 bg-card/80" />
            ))}
            {!loadingSalesRepertorios && salesRepertorios.map((c) => (
              <div key={c.id} className="group overflow-hidden rounded-xl border border-border/60 bg-card shadow-xl transition-all duration-300 hover:border-primary/60">
                <div className="relative aspect-[3/4] overflow-hidden">
                  <img {...repertoireCoverImage(c.cover_url)} alt={`Capa do repertório ${c.name}`} loading="lazy"
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                  {c.badge_text && (
                    <span className="absolute left-2 top-2 inline-flex rounded-full bg-primary/90 px-2 py-1 text-[10px] font-bold text-primary-foreground"
                      style={{ backgroundColor: c.badge_bg_color ?? undefined, color: c.badge_text_color ?? undefined }}>
                      {c.badge_text.replace(/Eletronicas/gi, "Eletrônicas").replace(/Sem vinheta(s)?/gi, "Sem vinhetas")}
                    </span>
                  )}
                </div>
                <div className="space-y-2 p-3">
                  <p className="line-clamp-2 text-sm font-bold">{c.name.replace(/Eletronicas/gi, "Eletrônicas")}</p>
                  <p className="text-xs font-semibold text-primary">{formatTrackCount(c.track_count)} faixas • Sem vinhetas</p>
                  {!!c.track_examples?.length && (
                    <ul className="space-y-1 text-[11px] text-muted-foreground">
                      {c.track_examples.map(cleanTrackExample).filter(isUsefulTrackExample).map((track) => <li key={track} className="line-clamp-1">{track}</li>)}
                    </ul>
                  )}
                </div>
              </div>
            ))}
          </motion.div>
          {!loadingSalesRepertorios && salesRepertorios.length === 0 && (
            <p className="text-center text-sm text-muted-foreground">
              Os repertórios mais recentes aparecerão aqui assim que forem publicados.
            </p>
          )}
        </div>
      </section>

      {/* PRODUCT PROOF */}
      <section className="py-20 sm:py-28 border-t border-border/40 relative">
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-transparent via-primary/5 to-transparent" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div {...fadeUp} className="text-center max-w-2xl mx-auto mb-12">
            <span className="inline-block text-xs uppercase tracking-[0.2em] text-primary font-semibold mb-3">
              Compra simples e transparente
            </span>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight">
              Do pagamento ao primeiro download em <span className="text-gradient-brand">3 passos</span>
            </h2>
          </motion.div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[
              { icon: Check, title: "1. Escolha o plano", text: "Selecione 30 dias, 6 meses ou 1 ano de acesso, sem taxa de cadastro." },
              { icon: Shield, title: "2. Pague com segurança", text: "Finalize o pagamento no ambiente seguro e aguarde a confirmação." },
              { icon: Download, title: "3. Entre e baixe", text: "Acesse o painel, ouça antes e baixe por faixa ou em packs completos." },
            ].map((item, i) => (
              <motion.div key={item.title} {...fadeUp} transition={{ duration: 0.5, delay: i * 0.05 }}>
                <Card className="p-6 bg-card/60 border-border/60 h-full hover:border-primary/40 transition-colors">
                  <div className="h-12 w-12 rounded-xl bg-primary/15 flex items-center justify-center mb-4">
                    <item.icon className="h-6 w-6 text-primary" />
                  </div>
                  <h3 className="font-bold text-lg mb-2">{item.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{item.text}</p>
                </Card>
              </motion.div>
            ))}
          </div>

          <motion.div {...fadeUp} className="mt-12 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Button size="lg" onClick={scrollToPrices} className="bg-gradient-cta hover:opacity-95 text-primary-foreground h-12 px-6 font-bold">
              Ver planos
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </motion.div>
        </div>
      </section>


      {/* PLANS */}
      <section id="planos" className="scroll-mt-20 py-20 sm:py-28 border-t border-border/40 relative">
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-primary/15 via-background to-background" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div {...fadeUp} className="text-center max-w-2xl mx-auto mb-14">
            <span className="inline-block text-xs uppercase tracking-[0.2em] text-primary font-semibold mb-3">
              Escolha seu acesso
            </span>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight">
              Escolha entre <span className="text-gradient-brand">mensal, semestral ou anual</span>
            </h2>
            <p className="mt-4 text-muted-foreground text-base sm:text-lg">
              Pagamento único, sem renovação automática. O acesso é liberado após a confirmação.
            </p>
          </motion.div>

          {loadingPlanos && <p role="status" className="text-center text-muted-foreground">Carregando planos e preços…</p>}
          {(plansError || (!loadingPlanos && visiblePlanos.length === 0)) && (
            <div role="alert" className="text-center space-y-3">
              <p>Não foi possível carregar os planos. Tente novamente.</p>
              <Button variant="outline" onClick={() => void refetchPlanos()}>Carregar planos</Button>
            </div>
          )}
          <div className="grid gap-5 md:grid-cols-3 max-w-6xl mx-auto items-stretch">
            {visiblePlanos.map((p, idx) => {
              const isAnual = p.slug === "anual";
              const isSemestral = p.slug === "semestral";
              const periodLabel = isAnual ? "/ ano" : isSemestral ? "/ 6 meses" : "/ 30 dias";
              const subtitle = isAnual ? "Acesso por 1 ano" : isSemestral ? "Acesso por 6 meses" : "Acesso por 30 dias";
              const badge = isAnual ? "Menor custo por mês" : isSemestral ? "Melhor equilíbrio" : "Ideal para começar";
              const buttonLabel = isAnual ? "Assinar o anual" : isSemestral ? "Assinar o semestral" : "Começar com o mensal";
              return (
                <motion.div
                  key={p.id}
                  {...fadeUp}
                  transition={{ duration: 0.5, delay: idx * 0.08 }}
                  className={isSemestral ? "md:scale-[1.04] md:-translate-y-1" : ""}
                >
                  <Card
                    className={`relative p-6 sm:p-7 h-full flex flex-col bg-card/80 backdrop-blur transition-all ${
                      isSemestral
                        ? "border-primary border-2 ring-2 ring-primary/40 shadow-glow-lg animate-glow-pulse"
                        : "border-border/60 hover:border-primary/50"
                    }`}
                  >
                    <div className={`absolute -top-3 left-1/2 -translate-x-1/2 text-[11px] font-bold px-3 py-1 rounded-full whitespace-nowrap ${isSemestral ? "bg-gradient-cta text-primary-foreground shadow-glow" : "border border-primary/40 bg-card text-primary"}`}>
                      {badge}
                    </div>

                    <h3 className="text-lg font-black uppercase tracking-wide">{p.name}</h3>
                    <p className="text-xs text-muted-foreground mt-1 mb-5 min-h-[32px]">{subtitle}</p>

                    <div className="mb-5">
                      <div className="flex items-baseline gap-1">
                        <span className="text-xs text-muted-foreground">R$</span>
                        <span className={`font-black ${isSemestral ? "text-5xl" : "text-4xl"}`}>
                          {Number(p.price).toFixed(2).replace(".", ",")}
                        </span>
                      </div>
                      <span className="text-xs text-muted-foreground">{periodLabel}</span>
                      {(isAnual || isSemestral) && (
                        <div className="mt-1 text-xs font-semibold text-primary">
                          R$ {(Number(p.price) / (isAnual ? 12 : 6)).toFixed(2).replace(".", ",")}/mês
                          {isSemestral && <span className="block mt-1">Economize R$ 39,50 comparado a 6 meses do mensal</span>}
                          {isAnual && <span className="block mt-1">Economize R$ 138,90 comparado a 12 meses do mensal</span>}
                        </div>
                      )}
                    </div>

                    <ul className="space-y-2.5 text-sm flex-1 mb-6">
                      <li className="flex gap-2"><Check className="h-4 w-4 text-primary shrink-0 mt-0.5" />Repertórios organizados e atualizados</li>
                      <li className="flex gap-2"><Check className="h-4 w-4 text-primary shrink-0 mt-0.5" />Download faixa a faixa</li>
                      <li className="flex gap-2"><Check className="h-4 w-4 text-primary shrink-0 mt-0.5" />Packs completos</li>
                      <li className="flex gap-2"><Check className="h-4 w-4 text-primary shrink-0 mt-0.5" />Pesquisa inteligente</li>
                      <li className="flex gap-2"><Check className="h-4 w-4 text-primary shrink-0 mt-0.5" />Atualizações mensais</li>
                      <li className="flex gap-2"><Check className="h-4 w-4 text-primary shrink-0 mt-0.5" />Formato MP3</li>
                      {isAnual && <li className="flex gap-2 font-semibold text-primary"><Crown className="h-4 w-4 shrink-0 mt-0.5" />Discografias completas inclusas</li>}
                    </ul>

                    <Button
                      onClick={() => {
                        trackEvent("add_to_cart", {
                          value: Number(p.price),
                          currency: "BRL",
                          content_ids: [p.slug],
                          content_name: p.name,
                        });
                        setCheckoutPlan({ slug: p.slug, name: p.name, price: Number(p.price) });
                      }}
                      className={`mt-auto w-full font-bold ${
                        isSemestral
                          ? "h-14 text-base font-black bg-gradient-cta text-primary-foreground shadow-glow hover:opacity-95"
                          : "h-12 bg-primary text-primary-foreground hover:bg-primary/90 shadow-md"
                      }`}
                    >
                      {buttonLabel}
                    </Button>
                    <p className="mt-3 text-center text-[11px] text-muted-foreground">
                      Pagamento seguro. Acesso após a confirmação.
                    </p>
                  </Card>
                </motion.div>
              );
            })}
          </div>
          <div className="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
            <span className="flex items-center gap-1.5"><Check className="h-4 w-4 text-primary" />Sem renovação automática</span>
            <span className="flex items-center gap-1.5"><Shield className="h-4 w-4 text-primary" />7 dias de garantia</span>
            <span className="flex items-center gap-1.5"><CreditCard className="h-4 w-4 text-primary" />PIX ou cartão pelo Mercado Pago</span>
          </div>


          {/* GUARANTEE */}
          <motion.div {...fadeUp} className="mt-16 max-w-3xl mx-auto">
            <Card className="relative overflow-hidden p-8 sm:p-10 text-center bg-card/70 border-primary/40">
              <div className="absolute inset-0 bg-gradient-to-br from-primary/10 via-transparent to-transparent -z-10" />
              <div className="inline-flex h-16 w-16 rounded-2xl bg-primary/15 items-center justify-center mb-4 shadow-glow">
                <Shield className="h-8 w-8 text-primary" />
              </div>
              <div className="text-xs uppercase tracking-[0.2em] text-primary font-semibold mb-2">
                Direito de arrependimento
              </div>
              <h3 className="text-2xl sm:text-3xl font-black tracking-tight">
                Você tem 7 dias para decidir
              </h3>
              <p className="mt-3 text-sm sm:text-base text-muted-foreground max-w-xl mx-auto leading-relaxed">
                Se você se arrepender dentro de 7 dias corridos da compra, solicite o cancelamento
                pelo nosso atendimento. Devolveremos o valor pago conforme o direito de arrependimento.
              </p>
            </Card>
          </motion.div>
        </div>
      </section>

      {/* FAQ */}
      <section className="py-20 sm:py-28 border-t border-border/40">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div {...fadeUp} className="text-center mb-12">
            <span className="inline-block text-xs uppercase tracking-[0.2em] text-primary font-semibold mb-3">
              Tire suas dúvidas
            </span>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight">
              Perguntas <span className="text-gradient-brand">frequentes</span>
            </h2>
          </motion.div>
          <Accordion type="single" collapsible className="space-y-3">
            {FAQ.map((item, i) => (
              <AccordionItem
                key={i}
                value={`item-${i}`}
                className="border border-border/60 rounded-xl px-5 bg-card/40 hover:bg-card/70 transition-colors"
              >
                <AccordionTrigger className="text-left hover:no-underline py-4 text-sm sm:text-base font-semibold">
                  {item.q}
                </AccordionTrigger>
                <AccordionContent className="text-sm text-muted-foreground pb-4 leading-relaxed">
                  {item.a}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </section>

      {/* FINAL CTA */}
      <section className="py-20 sm:py-32 border-t border-border/40 relative overflow-hidden">
        <div className="absolute inset-0 -z-10">
          <div className="absolute inset-0 bg-gradient-to-br from-primary/25 via-background to-background" />
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-primary/15 rounded-full blur-[160px]" />
        </div>
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <motion.div {...fadeUp}>
            <div className="inline-flex items-center gap-2 rounded-full border border-primary/40 bg-primary/10 px-4 py-1.5 text-[11px] sm:text-xs font-semibold tracking-wider uppercase text-primary mb-6">
              <Award className="h-3.5 w-3.5" />
              Escolha seu plano de acesso
            </div>
            <h2 className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight leading-[1.05]">
              Pronto para organizar seu repertório e{" "}
              <span className="text-gradient-brand">baixar sem perder tempo?</span>
            </h2>
            <p className="mt-6 text-base sm:text-lg text-muted-foreground max-w-2xl mx-auto leading-relaxed">
              Escolha o plano mensal, semestral ou anual, acesse o painel após a confirmação do pagamento
              e encontre músicas organizadas para ouvir e baixar.
            </p>
            <div className="mt-10 flex flex-col sm:flex-row gap-3 justify-center">
              <Button
                size="lg"
                onClick={scrollToPrices}
                className="bg-gradient-cta hover:opacity-95 text-primary-foreground h-14 px-10 text-base font-black shadow-glow animate-glow-pulse rounded-xl"
              >
                <Play className="mr-2 h-5 w-5 fill-current" />
                QUERO ACESSAR AGORA
              </Button>
              {waLink && (
                <a href={waLink} target="_blank" rel="noreferrer">
                  <Button size="lg" variant="outline" className="h-14 px-8 text-base w-full sm:w-auto border-primary/40 hover:border-primary hover:bg-primary/10">
                    <MessageCircle className="mr-2 h-5 w-5" />
                    Falar no WhatsApp
                  </Button>
                </a>
              )}
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
              <div className="flex items-center gap-1.5"><Shield className="h-3.5 w-3.5 text-primary" />7 dias de garantia</div>
              <div className="flex items-center gap-1.5"><Zap className="h-3.5 w-3.5 text-primary" />Acesso após confirmação</div>
              <div className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-primary" />PIX ou cartão</div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="border-t border-border/40 py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid gap-6 lg:grid-cols-[1.3fr_1fr] lg:items-start">
          <div className="flex items-start gap-3">
            <img src={logo} alt="Repertório Música e Pinga" className="h-9 w-9 rounded-lg object-cover" />
            <div className="space-y-1 text-sm text-muted-foreground">
              <p className="font-semibold text-foreground">{siteSettings?.supplier_trade_name || "Música e Pinga"}</p>
              {siteSettings?.supplier_name && <p>{siteSettings.supplier_name}{siteSettings.supplier_cpf ? ` • CPF ${formatCpf(siteSettings.supplier_cpf)}` : ""}</p>}
              {siteSettings?.supplier_address && <p>{siteSettings.supplier_address}</p>}
              <p>{siteSettings?.supplier_email || "contato@musicaepinga.com.br"}</p>
              {officialWhatsApp && <p>WhatsApp: {officialWhatsApp} • Segunda a sábado, 8h às 18h</p>}
              <p>© {new Date().getFullYear()} Todos os direitos reservados.</p>
            </div>
          </div>
          <div className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
            <Link to="/login" className="hover:text-primary transition-colors">Entrar</Link>
            <button onClick={scrollToPrices} className="hover:text-primary transition-colors">Planos</button>
            <Link to="/termos" className="hover:text-primary transition-colors">Termos de Uso</Link>
            <Link to="/privacidade" className="hover:text-primary transition-colors">Privacidade</Link>
            <button
              onClick={() => window.dispatchEvent(new CustomEvent("cookie-preferences-open"))}
              className="hover:text-primary transition-colors"
            >
              Gerenciar cookies
            </button>
          </div>
        </div>
      </footer>

      {/* Floating WhatsApp */}
      {waNumber && (
        <a
          href={`https://wa.me/${waNumber}?text=${encodeURIComponent("Olá, quero tirar uma dúvida")}`}
          target="_blank"
          rel="noreferrer"
          className="fixed bottom-20 right-4 z-40 h-12 w-12 sm:bottom-5 sm:right-5 sm:h-14 sm:w-14 rounded-full bg-gradient-cta text-primary-foreground shadow-glow flex items-center justify-center transition-transform hover:scale-110"
          aria-label="Falar no WhatsApp"
        >
          <MessageCircle className="h-6 w-6" />
        </a>
      )}

      {checkoutPlan && (
        <Suspense fallback={<div role="status" className="fixed inset-0 z-50 flex items-center justify-center bg-background/90">Carregando checkout…</div>}>
          <PublicCheckoutDialog
            open={!!checkoutPlan}
            onOpenChange={(o) => !o && setCheckoutPlan(null)}
            plan={checkoutPlan}
            plans={visiblePlanos.map((item) => ({ slug: item.slug, name: item.name, price: Number(item.price) }))}
            onPlanChange={setCheckoutPlan}
          />
        </Suspense>
      )}
      
    </div>
  );
}
