import { repertoireCoverImage } from "@/lib/repertoireCovers";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowDown, Check, Download, Headphones, Instagram, ListMusic, Play } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { supabase } from "@/integrations/supabase/client";
import { useSiteSettings } from "@/hooks/useSiteSettings";
import { useAuth } from "@/hooks/useUser";
import { trackEvent } from "@/lib/pixels";
import { campaignImageUrl, campaignInstagramUrl, campaignSeo, campaignVideoSource, readCampaignContent, readHiddenCampaignSections } from "@/lib/campaignLanding";
import { PublicCheckoutDialog } from "@/components/subscription/PublicCheckoutDialog";
import "./campaignLanding.css";
import campaignHeroDesktop from "@/assets/campaign-hero-desktop.webp";
import campaignHeroMobile from "@/assets/campaign-hero-mobile.webp";
import reiDoParedaoCover from "@/assets/campaign-cover-rei-do-paredao.webp";
import campaignVideoPoster from "@/assets/campaign-video-poster.webp";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const ctaClass = "campaign-cta inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-lime-300 px-6 py-3 font-bold text-zinc-950 hover:bg-lime-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime-300";
type CheckoutPlan = { slug: string; name: string; price: number };
type CatalogDetails = { track_count?: number };
const planBadges: Record<string, string> = {
  mensal: "Para conhecer",
  semestral: "6 meses de acesso",
  anual: "Melhor custo-benefício",
};
const repertoireWithUnverifiedBonus = "bcaecebe-55be-4bb4-8723-18c602892be4";
const catalogCoverClass = "mx-auto mb-4 aspect-[9/16] w-full max-w-64 rounded-xl sm:aspect-square sm:max-w-48";
const announcementAudiences = ["som automotivo", "paredões", "DJs", "amantes de som"];

function campaignRepertoireName(item: { id: string; name: string }) {
  return item.id === repertoireWithUnverifiedBonus ? "Rei do Paredão — Dezembro de 2026" : item.name;
}

export default function CampaignLandingPage() {
  const { data: settings } = useSiteSettings();
  const { user, loading: authLoading } = useAuth();
  const recordedVisit = useRef(false);
  const copy = readCampaignContent(settings?.landing_page_content);
  const hidden = readHiddenCampaignSections(settings?.landing_page_content);
  const faqVisible = !hidden.includes("faq");
  const video = hidden.includes("video") ? null : campaignVideoSource(copy.video || settings?.sales_video_url || "");
  const videoRef = useRef<HTMLVideoElement>(null);
  const embedRef = useRef<HTMLIFrameElement>(null);
  const [embedOpen, setEmbedOpen] = useState(false);
  const [embedAttempt, setEmbedAttempt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const videoKind = video?.kind;
  const videoUrl = video?.url;
  const [measuredDuration, setMeasuredDuration] = useState<{ url: string; seconds: number }>();
  const videoDuration = measuredDuration?.url === videoUrl ? measuredDuration?.seconds
    : videoKind === "vimeo" && videoUrl && new URL(videoUrl).pathname === "/video/1255037271" ? 151 : undefined;

  useEffect(() => {
    if (!embedOpen || !videoUrl || videoKind === "file") return;
    const timeout = window.setTimeout(() => setVideoError(true), 15_000);
    const origin = new URL(videoUrl).origin;
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== origin || event.source !== embedRef.current?.contentWindow) return;
      let message = event.data;
      if (typeof message === "string") {
        try { message = JSON.parse(message); } catch { return; }
      }
      if (!message || typeof message !== "object") return;
      if (message.method === "getDuration" && Number.isFinite(message.value) && message.value > 0) {
        setMeasuredDuration({ url: videoUrl, seconds: message.value });
      }
      const state = message.event === "onStateChange" ? message.info : message.info?.playerState;
      if (message.event === "play" || state === 1) {
        window.clearTimeout(timeout);
        setVideoError(false);
        setPlaying(true);
      }
      if (["pause", "ended"].includes(message.event) || state === 0 || state === 2) setPlaying(false);
      if (message.event === "error" || message.event === "onError") {
        setVideoError(true);
        setPlaying(false);
      }
    };
    window.addEventListener("message", handleMessage);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener("message", handleMessage);
    };
  }, [embedOpen, embedAttempt, videoKind, videoUrl]);

  function sendVideoCommand(message: object) {
    if (videoUrl) embedRef.current?.contentWindow?.postMessage(JSON.stringify(message), new URL(videoUrl).origin);
  }
  const reducedMotion = useReducedMotion();
  const [audienceIndex, setAudienceIndex] = useState(0);
  const rotateAnnouncement = copy.announcement === "Repertório atualizado para"
    || copy.announcement === "Repertórios em MP3 para DJs e som automotivo";
  useEffect(() => {
    if (reducedMotion || !rotateAnnouncement) return;
    const timer = window.setInterval(() => setAudienceIndex(index => (index + 1) % announcementAudiences.length), 2500);
    return () => window.clearInterval(timer);
  }, [reducedMotion, rotateAnnouncement]);
  const reveal = reducedMotion ? {} : {
    initial: { opacity: 0.65, y: 16 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, amount: 0.15 },
    transition: { duration: 0.4 },
  };
  const [selected, setSelected] = useState<CheckoutPlan | null>(null);
  const heroRef = useRef<HTMLElement>(null);
  const offerRef = useRef<HTMLElement>(null);
  const faqRef = useRef<HTMLElement>(null);
  const closingRef = useRef<HTMLElement>(null);
  const footerRef = useRef<HTMLElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const [canShowSticky, setCanShowSticky] = useState(false);
  const couponDelay = Math.min(600, Math.max(5, Number(copy.couponDelay) || 45));
  const plans = useQuery({
    queryKey: ["public-planos"],
    queryFn: async () => {
      const { data, error } = await supabase.from("planos").select("*").eq("active", true)
        .in("slug", ["mensal", "semestral", "anual"]).order("price", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });
  const choices = (plans.data ?? []).map(({ slug, name, price }) => ({ slug, name, price: Number(price) }));
  const { data: catalog, isPending: catalogPending, isError: catalogError, refetch: refetchCatalog } = useQuery({
    queryKey: ["public-sales-repertorios"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_public_sales_repertorios");
      if (error) throw error;
      return (data ?? []).map(item => item as typeof item & CatalogDetails);
    },
    staleTime: 5 * 60 * 1000,
  });
  const recent = [...(catalog ?? [])].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, 3);
  const customHero = campaignImageUrl(copy.image);
  const showHeroImage = !hidden.includes("heroImage");
  const customVideoPoster = campaignImageUrl(copy.videoPoster);
  const videoPoster = customVideoPoster || campaignVideoPoster;
  const [fileStarted, setFileStarted] = useState(false);
  const startingPrice = choices[0]?.price ?? 19.9;
  const support = (copy.whatsapp || settings?.whatsapp_number || settings?.supplier_phone || "").replace(/\D/g, "") || "5588988226730";
  const supportUrl = `https://wa.me/${support.length <= 11 ? "55" + support : support}?text=${encodeURIComponent(copy.whatsappMessage)}`;
  const instagramUrl = campaignInstagramUrl(copy.instagram);
  const showStickyOffer = canShowSticky && !selected && !playing && !videoError && !hidden.includes("stickyOffer");
  const stepIcons = [Check, Headphones, ListMusic];
  const steps = copy.steps.split("\n").map(line => line.trim()).filter(Boolean);
  const accent = /^#[0-9a-f]{6}$/i.test(copy.accent) ? copy.accent : "#bef264";
  const [red, green, blue] = [1, 3, 5].map(index => {
    const channel = parseInt(accent.slice(index, index + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const accentText = 0.2126 * red + 0.7152 * green + 0.0722 * blue > 0.179 ? "#050505" : "#ffffff";

  useEffect(() => {
    const previousTitle = document.querySelector("title")?.dataset.previous ?? document.title;
    document.title = campaignSeo.title;
    const tags = [
      ["name", "description", campaignSeo.description],
      ["property", "og:title", campaignSeo.title],
      ["property", "og:description", campaignSeo.description],
      ["property", "og:url", campaignSeo.url],
      ["property", "og:image", campaignSeo.image],
    ];
    const restore = tags.map(([attribute, key, value]) => {
      const existing = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
      const tag = existing ?? document.createElement("meta");
      const previous = tag.dataset.previous ?? tag.content;
      const campaignOnly = tag.hasAttribute("data-campaign-only");
      tag.setAttribute(attribute, key);
      tag.content = value;
      if (!existing) document.head.append(tag);
      return () => { if (existing && !campaignOnly) tag.content = previous; else tag.remove(); };
    });
    if (window.location.hash === "#oferta") document.getElementById("oferta")?.scrollIntoView();
    return () => { document.title = previousTitle; restore.forEach(reset => reset()); };
  }, []);

  useEffect(() => {
    trackEvent("view_content", {
      content_ids: ["planos"],
      content_type: "product",
      content_category: "landing",
      content_name: "Página de vendas",
      value: 19.9,
      currency: "BRL",
    });
  }, []);

  useEffect(() => {
    if (authLoading || recordedVisit.current) return;
    recordedVisit.current = true;
    void supabase.from("sales_page_views").insert({
      user_id: user?.id,
      user_agent: navigator.userAgent,
      referrer: document.referrer,
    }).then(({ error }) => {
      if (error) console.warn("Não foi possível registrar a visita à página de campanha.", error.message);
    });
  }, [authLoading, user?.id]);

  useEffect(() => {
    const hero = heroRef.current;
    const page = pageRef.current;
    const button = stickyRef.current?.querySelector("a");
    const blockers = [offerRef.current, faqVisible ? faqRef.current : null, closingRef.current, footerRef.current];
    if (!hero || !page || !button) return;
    let frame = 0;
    const update = () => {
      const cta = button.getBoundingClientRect();
      const visibleBlock = blockers.some(section => {
        const bounds = section?.getBoundingClientRect();
        return bounds && bounds.bottom > 0 && bounds.top < window.innerHeight;
      });
      const overlaps = Array.from(page.querySelectorAll("[data-campaign-protected] > *")).some(element => {
        const box = element.getBoundingClientRect();
        return box.left < cta.right + 8 && box.right > cta.left - 8
          && box.top < cta.bottom + 8 && box.bottom > cta.top - 8;
      });
      setCanShowSticky(hero.getBoundingClientRect().bottom <= 0 && !visibleBlock && !overlaps);
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(update); };
    const observer = new ResizeObserver(schedule);
    observer.observe(page);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    update();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [faqVisible]);

  useEffect(() => {
    if (!showStickyOffer || !stickyRef.current) return;
    const element = stickyRef.current;
    const update = () => document.documentElement.style.setProperty("--campaign-sticky-space", `${element.offsetHeight}px`);
    const observer = new ResizeObserver(update);
    observer.observe(element);
    update();
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty("--campaign-sticky-space");
    };
  }, [showStickyOffer]);

  return (
    <div ref={pageRef} className="campaign-page min-h-screen bg-zinc-950 text-zinc-100" style={{ "--campaign-accent": accent, "--campaign-accent-text": accentText } as React.CSSProperties}>
      {!hidden.includes("announcement") && <a href="#oferta" className="campaign-accent block px-4 py-2 text-center text-sm font-bold">
        {rotateAnnouncement ? <>
          <span className="sr-only">Repertório atualizado para som automotivo, paredões, DJs e amantes de som</span>
          <span aria-hidden="true">Repertório atualizado para{" "}
            <span className="inline-grid align-baseline">
              {announcementAudiences.map(audience => <span key={audience} className="invisible col-start-1 row-start-1">{audience}</span>)}
              <span className="col-start-1 row-start-1 text-left font-extrabold">{announcementAudiences[reducedMotion ? 0 : audienceIndex]}</span>
            </span>
          </span>
        </> : copy.announcement}
      </a>}
      <main>
        <section ref={heroRef} className="border-y border-lime-300/20 bg-gradient-to-br from-zinc-950 via-zinc-900 to-lime-950">
          <div className={`mx-auto grid max-w-6xl items-center gap-8 px-5 py-8 md:py-16 ${showHeroImage ? "md:grid-cols-2" : ""}`}>
            <div className="min-w-0 break-words">
              <p className="campaign-kicker mb-3 text-sm font-bold uppercase tracking-widest text-lime-300">{copy.eyebrow}</p>
              <h1 className="max-w-xl text-[clamp(2.1rem,8vw,3.75rem)] font-black leading-[1.08] tracking-tight">{copy.title}</h1>
              <p className="my-4 max-w-lg text-base text-zinc-300 sm:text-lg">{copy.subtitle}</p>
              <p className="mb-4 max-w-lg text-sm font-bold text-lime-200">A partir de {money.format(startingPrice)} • Pagamento único • Sem renovação automática</p>
              <a className={ctaClass} href="#oferta">{copy.cta}<ArrowDown size={18} aria-hidden="true" /></a>
              <p className="mt-3 max-w-lg text-xs text-zinc-300">Pix ou cartão pelo Mercado Pago • Acesso após a confirmação do pagamento</p>
            </div>
            {showHeroImage && <picture className={`mx-auto block w-full overflow-hidden rounded-2xl bg-zinc-900 ring-1 ring-lime-300/20 ${customHero ? "aspect-square max-w-96" : "aspect-[4/3] max-w-lg md:aspect-[3/2] md:max-w-none"}`}>
              {!customHero && <source media="(max-width: 767px)" srcSet={campaignHeroMobile} />}
              <img src={customHero || campaignHeroDesktop}
                alt={customHero ? copy.imageAlt : "Paredão iluminado em verde atrás de um notebook e um celular com o painel Música e Pinga."}
                loading="eager" fetchPriority="high" width={960} height={640}
                className={`block size-full ${customHero ? "object-contain" : "object-cover"}`} />
            </picture>}
          </div>
        </section>
        {!hidden.includes("benefits") && <motion.section data-campaign-protected {...reveal} className="mx-auto max-w-6xl px-5 pb-24 pt-14">
          <h2 className="mb-6 break-words text-3xl font-bold">{copy.benefitsTitle}</h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {copy.benefits.split("\n").map(line => line.trim()).filter(Boolean).map((line, index) => {
              const Icon = [ListMusic, Headphones, Download, Check][index % 4];
              return <li key={index} className="group rounded-2xl border border-zinc-800 bg-zinc-900 p-5 motion-safe:transition motion-safe:hover:-translate-y-1 hover:border-lime-300/60">
                <Icon className="campaign-icon mb-4 text-lime-300" aria-hidden="true" />
                <p className="break-words font-semibold">{line}</p>
              </li>;
            })}
          </ul>
        </motion.section>}
        {!hidden.includes("catalog") && <section data-campaign-protected className="mx-auto max-w-6xl px-5 pb-24">
          <h2 className="text-3xl font-bold">{copy.catalogTitle}</h2>
          <p className="my-4 text-zinc-300">Abra uma pasta no player, ouça as faixas e escolha se prefere baixar uma por vez ou o repertório completo.</p>
          <p className="mb-4 text-sm font-semibold text-lime-200">{copy.catalogRhythms}.</p>
          {catalogPending && <div role="status" className="grid gap-4 sm:grid-cols-3">
            <span className="sr-only">Carregando repertórios recentes…</span>
            {[1, 2, 3].map(slot => <div key={slot} aria-hidden="true" className="min-h-[20rem] rounded-2xl border border-zinc-800 bg-zinc-900 p-4"><div className={`${catalogCoverClass} bg-zinc-800 motion-safe:animate-pulse`} /></div>)}
          </div>}
          {!catalogPending && (catalogError || recent.length === 0) && <div role="status" className="space-y-3 text-zinc-300">
            <p>Não foi possível carregar os repertórios agora.</p>
            <button type="button" className={ctaClass} onClick={() => void refetchCatalog()}>Tentar carregar o acervo novamente</button>
          </div>}
          <ul className="grid gap-4 sm:grid-cols-3">
            {recent.map(item => {
              const originalPromoCover = item.id === repertoireWithUnverifiedBonus
                && item.cover_url?.endsWith(`/${repertoireWithUnverifiedBonus}.png?t=1797929191951`);
              const cover = originalPromoCover ? reiDoParedaoCover : campaignImageUrl(item.cover_url ?? "");
              return <li key={item.id} className="min-w-0 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
                {cover ? <img {...repertoireCoverImage(cover, "(max-width: 639px) 256px, 192px")} alt="" loading="lazy" width={256} height={455} className={`block ${catalogCoverClass} object-contain`} />
                  : <div aria-hidden="true" className={`grid ${catalogCoverClass} place-items-center bg-gradient-to-br from-lime-950 to-zinc-800`}><ListMusic className="size-12 text-lime-300" /></div>}
                <h3 className="break-words font-bold">{campaignRepertoireName(item)}</h3>
                {typeof item.track_count === "number" && item.track_count > 0 && <p className="mt-1 text-sm text-lime-200">{item.track_count.toLocaleString("pt-BR")} faixas</p>}
              </li>;
            })}
          </ul>
        </section>}
        {video && (
          <section data-campaign-protected className="mx-auto w-full min-w-0 max-w-4xl px-4 pb-24 sm:px-5">
            <h2 className="mb-3 text-center text-3xl font-bold">{copy.videoTitle}</h2>
            <p className="mb-5 text-center text-zinc-300">{copy.videoCaption}</p>
            <div className="campaign-video-frame relative mx-auto w-full overflow-hidden rounded-xl border border-lime-300/25 bg-zinc-900" style={{ aspectRatio: "9 / 16", maxWidth: "min(24rem, 49svh)" }}>
              {video.kind === "file" ? <video ref={videoRef} src={video.url} playsInline preload="none" poster={videoPoster}
                onLoadedMetadata={event => {
                  const seconds = event.currentTarget.duration;
                  if (Number.isFinite(seconds) && seconds > 0) setMeasuredDuration({ url: video.url, seconds });
                }}
                disablePictureInPicture disableRemotePlayback onPlay={() => { setFileStarted(true); setPlaying(true); }}
                onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
                onError={() => setVideoError(true)} className="campaign-video-media object-contain object-center" /> : embedOpen ? (
                <iframe key={embedAttempt} referrerPolicy="strict-origin-when-cross-origin" ref={embedRef} src={video.kind === "youtube" ? `${video.url}&origin=${encodeURIComponent(window.location.origin)}` : video.url}
                  title="Demonstração do Música e Pinga" allow="autoplay; encrypted-media" tabIndex={-1}
                  width="100%" height="100%" className="campaign-video-media pointer-events-none" onLoad={() => {
                    if (video.kind === "youtube") {
                      sendVideoCommand({ event: "listening" });
                      for (const eventName of ["onStateChange", "onError"]) {
                        sendVideoCommand({ event: "command", func: "addEventListener", args: [eventName] });
                      }
                    } else {
                      sendVideoCommand({ method: "getDuration" });
                      for (const eventName of ["play", "pause", "ended", "error"]) {
                        sendVideoCommand({ method: "addEventListener", value: eventName });
                      }
                    }
                  }} />
              ) : <img src={videoPoster} alt="" loading="lazy" className="campaign-video-media object-contain object-center" />}
              <button type="button" aria-label={playing ? "Pausar vídeo" : "Reproduzir vídeo"}
                onClick={() => {
                  if (video.kind !== "file") {
                    setVideoError(false);
                    if (!embedOpen) {
                      setEmbedOpen(true);
                    } else if (videoError) {
                      setEmbedAttempt(attempt => attempt + 1);
                    } else {
                      const play = !playing;
                      sendVideoCommand(video.kind === "youtube"
                        ? { event: "command", func: play ? "playVideo" : "pauseVideo", args: [] }
                        : { method: play ? "play" : "pause" });
                    }
                    return;
                  }
                  const player = videoRef.current;
                  if (!player) return;
                  if (player.paused) {
                    setVideoError(false);
                    void player.play().catch(() => setVideoError(true));
                  } else player.pause();
                }}
                className="absolute inset-0 grid h-full w-full cursor-pointer touch-manipulation place-items-center bg-transparent focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-lime-300">
                {!playing && (customVideoPoster || embedOpen || fileStarted) && <span aria-hidden="true" className="campaign-accent grid size-16 place-items-center rounded-full shadow-lg ring-4 ring-black/50"><Play className="ml-1 size-7 fill-current" /></span>}
              </button>
              {videoDuration && !playing && <span className="pointer-events-none absolute bottom-3 right-3 rounded bg-black/85 px-2 py-1 text-sm font-bold text-white">{Math.floor(videoDuration / 60)}:{String(Math.floor(videoDuration % 60)).padStart(2, "0")}</span>}
            </div>
            {videoError && <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-zinc-300">
              <p role="status">O vídeo não iniciou neste navegador.</p>
              {video.kind !== "file" && (
                <>
                  <button type="button" className="underline" onClick={() => { setVideoError(false); setEmbedAttempt(attempt => attempt + 1); }}>Recarregar vídeo</button>
                </>
              )}
            </div>}
          </section>
        )}
        {!hidden.includes("steps") && <section data-campaign-protected className="border-y border-zinc-800 bg-zinc-900">
          <div className="mx-auto max-w-6xl px-5 py-12">
            <h2 className="text-3xl font-bold">{copy.stepsTitle}</h2>
            <ol className="mt-5 grid gap-4 sm:grid-cols-3">
              {steps.map((step, index) => {
                const Icon = stepIcons[index % stepIcons.length];
                return <li key={index} className="flex gap-3"><Icon className="shrink-0 text-lime-300" aria-hidden="true" />{step}</li>;
              })}
            </ol>
          </div>
        </section>}
        <section ref={offerRef} id="oferta" className="mx-auto max-w-6xl scroll-mt-4 px-5 py-14">
          <h2 className="mb-2 break-words text-4xl font-black">{copy.offerTitle}</h2>
          <p className="mb-6 text-zinc-300">{copy.offerDescription}</p>
          {plans.isPending && <div role="status" className="grid gap-4 md:grid-cols-3">
            <span className="sr-only">Carregando planos…</span>
            {[1, 2, 3].map(slot => <div key={slot} aria-hidden="true" className="min-h-[21rem] rounded-2xl border border-zinc-800 bg-zinc-900 p-5"><div className="h-10 w-2/3 rounded bg-zinc-800 motion-safe:animate-pulse" /></div>)}
          </div>}
          {plans.isError && <div role="status" className="space-y-3"><p>Não foi possível carregar os planos agora.</p><button type="button" className={ctaClass} onClick={() => void plans.refetch()}>Tentar carregar os planos novamente</button></div>}
          {plans.isSuccess && choices.length === 0 && <p>Planos indisponíveis no momento. <a className="underline" href={supportUrl}>Fale com o suporte</a>.</p>}
          <div className="grid gap-4 md:grid-cols-3">
            {choices.map(plan => {
              const details = plans.data?.find(item => item.slug === plan.slug);
              const annual = plan.slug === "anual";
              const months = annual ? 12 : plan.slug === "semestral" ? 6 : 1;
              const features = copy.planDescription.split("\n").map(line => line.trim()).filter(Boolean);
              if (annual) features.push(copy.annualDescription);
              return <motion.article {...reveal} key={plan.slug} className={`flex flex-col gap-3 rounded-2xl border p-5 ${annual ? "border-lime-300 bg-lime-950/40 shadow-[0_0_30px_rgba(163,230,53,0.12)]" : "border-zinc-800 bg-zinc-900"}`}>
                <p className={`self-start rounded-full px-3 py-1 text-xs font-bold ${annual ? "campaign-accent" : "bg-zinc-800 text-lime-200"}`}>{planBadges[plan.slug]}</p>
                <h3 className="text-xl font-bold">{plan.name}</h3>
                <p className="text-4xl font-black text-lime-300">{money.format(plan.price)}</p>
                {details?.duration_days && <p>{details.duration_days} dias de acesso</p>}
                {months > 1 && <p className="text-sm font-semibold text-lime-200">Equivale a {money.format(plan.price / months)}/mês</p>}
                <ul className="mb-3 space-y-2 text-sm text-zinc-300">
                  {features.map(feature => <li key={feature} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-lime-300" aria-hidden="true" />{feature}</li>)}
                </ul>
                <button type="button" className={`${ctaClass} mt-auto`} onClick={() => {
                  trackEvent("add_to_cart", {
                    value: plan.price,
                    currency: "BRL",
                    content_ids: [plan.slug],
                    content_name: plan.name,
                  });
                  setSelected(plan);
                }}>{copy.planButton} {plan.name.toLocaleLowerCase("pt-BR")} — {money.format(plan.price)}</button>
              </motion.article>;
            })}
          </div>
          <p className="mt-4 text-sm text-zinc-300">Os valores por mês servem para comparar os planos. A cobrança é única pelo período inteiro.</p>
          <div className="mt-6 rounded-xl border border-lime-300/30 bg-lime-950/30 p-5">
            <h3 className="mb-2 text-lg font-bold">Compra sem renovação automática</h3>
            <p className="text-zinc-300">{copy.guarantee} <Link className="focus-visible:outline focus-visible:outline-lime-300 text-lime-200 underline" to="/termos">Termos de Uso</Link>.</p>
            <p className="mt-3 text-sm text-zinc-300">Pix e cartão pelo Mercado Pago • Acesso após a confirmação • Suporte pelo WhatsApp</p>
          </div>
        </section>
        {faqVisible && <section ref={faqRef} className="mx-auto max-w-6xl px-5 pb-14">
          <h2 className="mb-5 text-3xl font-bold">{copy.faqTitle}</h2>
          {copy.faq.split("\n").map(line => line.split("|")).filter(([question, answer]) => question?.trim() && answer?.trim()).map(([question, answer], index) => (
            <details key={index} className="mb-2 break-words rounded-xl border border-zinc-800 bg-zinc-900 p-4">
              <summary className="cursor-pointer rounded font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-lime-300">{question.trim()}</summary>
              <p className="mt-3 text-zinc-300">{answer.trim()}</p>
            </details>
          ))}
        </section>}
        <section ref={closingRef} className="border-t border-zinc-800 px-5 py-12 text-center">
          <h2 className="text-3xl font-bold">{copy.finalTitle}</h2>
          <p className="mx-auto my-4 max-w-xl text-zinc-300">{copy.finalDescription}</p>
          <a className={ctaClass} href="#oferta">Ver planos de acesso<ArrowDown size={18} aria-hidden="true" /></a>
        </section>
      </main>
      <footer ref={footerRef} className="border-t border-zinc-800 px-5 py-7 text-center text-sm text-zinc-300">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-3">
          <span className="font-semibold">{copy.footerName || settings?.supplier_trade_name || "Música e Pinga"}</span>
          <div className="flex flex-wrap justify-center gap-3">
            <a href={supportUrl} target="_blank" rel="noopener noreferrer"
              className="campaign-cta inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-400 px-4 font-semibold text-zinc-950">
              <svg viewBox="0 0 24 24" fill="currentColor" className="size-5" aria-hidden="true">
                <path d="M12.04 2a9.94 9.94 0 0 0-8.6 14.95L2 22l5.18-1.36A9.96 9.96 0 1 0 12.04 2Zm0 18.24a8.27 8.27 0 0 1-4.22-1.16l-.3-.18-3.07.81.82-2.99-.2-.31a8.3 8.3 0 1 1 6.97 3.83Zm4.55-6.21c-.25-.13-1.47-.73-1.7-.81-.23-.09-.4-.13-.57.12-.16.25-.64.81-.79.98-.14.17-.29.19-.54.06-.25-.12-1.05-.38-2-.99-.74-.66-1.24-1.48-1.39-1.73-.14-.25-.01-.39.11-.51.11-.11.25-.29.38-.43.12-.15.16-.25.24-.42.09-.16.05-.31-.02-.43-.06-.13-.56-1.35-.77-1.84-.2-.49-.41-.42-.56-.43h-.48a.91.91 0 0 0-.66.31c-.23.25-.87.85-.87 2.07s.89 2.4 1.01 2.57c.13.17 1.75 2.67 4.24 3.74.59.26 1.06.41 1.42.53.6.19 1.14.16 1.57.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.08.15-1.18-.06-.11-.23-.17-.48-.3Z" />
              </svg>
              WhatsApp
            </a>
            {instagramUrl ? (
              <a href={instagramUrl} target="_blank" rel="noopener noreferrer"
                className="campaign-cta inline-flex min-h-11 items-center gap-2 rounded-xl border border-pink-400/50 px-4 font-semibold text-pink-200">
                <Instagram className="size-5" aria-hidden="true" /> Instagram
              </a>
            ) : null}
          </div>
          <nav aria-label="Links do rodapé" className="flex flex-wrap justify-center gap-x-5 gap-y-2">
            <Link to="/termos">Termos</Link>
            <Link to="/privacidade">Privacidade</Link>
          </nav>
        </div>
      </footer>
        <div ref={stickyRef} className={`campaign-sticky pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))] ${showStickyOffer ? "" : "invisible"}`}>
          <a href="#oferta" aria-label="Ver planos de acesso, botão fixo" className={`${ctaClass} pointer-events-auto text-center shadow-xl`}>Ver planos de acesso<ArrowDown size={16} aria-hidden="true" /></a>
        </div>
      {selected && <PublicCheckoutDialog variant="campaign" campaignCouponDelay={copy.coupon ? couponDelay : undefined} open onOpenChange={open => { if (!open) setSelected(null); }} plan={selected} />}
    </div>
  );
}
