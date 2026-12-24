import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowDown, Check, Download, Headphones, Instagram, ListMusic } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import hero from "@/assets/hero-mockup.webp";
import { supabase } from "@/integrations/supabase/client";
import { useSiteSettings } from "@/hooks/useSiteSettings";
import { useAuth } from "@/hooks/useUser";
import { trackEvent } from "@/lib/pixels";
import { campaignImageUrl, campaignInstagramUrl, campaignVideoSource, readCampaignContent, readHiddenCampaignSections } from "@/lib/campaignLanding";
import { PublicCheckoutDialog } from "@/components/subscription/PublicCheckoutDialog";
import "./campaignLanding.css";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const ctaClass = "campaign-cta inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-lime-300 px-6 py-3 font-bold text-zinc-950 hover:bg-lime-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime-300";
type CheckoutPlan = { slug: string; name: string; price: number };

export default function CampaignLandingPage() {
  const { data: settings } = useSiteSettings();
  const { user, loading: authLoading } = useAuth();
  const recordedVisit = useRef(false);
  const copy = readCampaignContent(settings?.landing_page_content);
  const hidden = readHiddenCampaignSections(settings?.landing_page_content);
  const video = hidden.includes("video") ? null : campaignVideoSource(copy.video || settings?.sales_video_url || "");
  const videoRef = useRef<HTMLVideoElement>(null);
  const embedRef = useRef<HTMLIFrameElement>(null);
  const [embedOpen, setEmbedOpen] = useState(false);
  const [embedAttempt, setEmbedAttempt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const videoKind = video?.kind;
  const videoUrl = video?.url;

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
  const reveal = reducedMotion ? {} : {
    initial: { opacity: 0.65, y: 16 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, amount: 0.15 },
    transition: { duration: 0.4 },
  };
  const [selected, setSelected] = useState<CheckoutPlan | null>(null);
  const [notice, setNotice] = useState(false);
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
  const support = (copy.whatsapp || settings?.whatsapp_number || settings?.supplier_phone || "").replace(/\D/g, "") || "5588988226730";
  const supportUrl = `https://wa.me/${support.length <= 11 ? "55" + support : support}?text=${encodeURIComponent(copy.whatsappMessage)}`;
  const instagramUrl = campaignInstagramUrl(copy.instagram);
  const showStickyOffer = !selected && !playing && !videoError && !hidden.includes("stickyOffer");
  const stepIcons = [Check, Headphones, ListMusic];
  const steps = copy.steps.split("\n").map(line => line.trim()).filter(Boolean);
  const accent = /^#[0-9a-f]{6}$/i.test(copy.accent) ? copy.accent : "#bef264";
  const [red, green, blue] = [1, 3, 5].map(index => {
    const channel = parseInt(accent.slice(index, index + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const accentText = 0.2126 * red + 0.7152 * green + 0.0722 * blue > 0.179 ? "#050505" : "#ffffff";

  useEffect(() => {
    const previousTitle = document.title;
    document.title = "Repertórios MP3 para DJs | Música e Pinga";
    if (window.location.hash === "#oferta") document.getElementById("oferta")?.scrollIntoView();
    return () => { document.title = previousTitle; };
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
    const show = window.setTimeout(() => setNotice(true), 14_000);
    const hide = window.setTimeout(() => setNotice(false), 24_000);
    return () => { window.clearTimeout(show); window.clearTimeout(hide); };
  }, []);

  return (
    <div className="campaign-page min-h-screen bg-zinc-950 pb-24 text-zinc-100" style={{ "--campaign-accent": accent, "--campaign-accent-text": accentText } as React.CSSProperties}>
      {!hidden.includes("announcement") && <a href="#oferta" className="campaign-accent block px-4 py-2 text-center text-sm font-bold">
        {copy.announcement}
      </a>}
      <main>
        <section className="border-y border-lime-300/20 bg-gradient-to-br from-zinc-950 via-zinc-900 to-lime-950">
          <div className={`mx-auto grid max-w-6xl items-center gap-8 px-5 py-10 md:py-20 ${hidden.includes("heroImage") ? "" : "md:grid-cols-2"}`}>
            <div className="min-w-0 break-words">
              <p className="campaign-kicker mb-4 text-sm font-bold uppercase tracking-widest text-lime-300">{copy.eyebrow}</p>
              <h1 className="max-w-xl text-5xl font-black leading-[1.04] tracking-tight sm:text-6xl">{copy.title}</h1>
              <p className="my-6 max-w-lg text-lg text-zinc-300">{copy.subtitle}</p>
              <a className={ctaClass} href="#oferta">{copy.cta}<ArrowDown size={18} aria-hidden="true" /></a>
            </div>
            {!hidden.includes("heroImage") && <motion.img {...reveal} src={campaignImageUrl(copy.image) || hero} alt={copy.imageAlt} className="max-h-[430px] w-full rounded-2xl object-contain drop-shadow-[0_14px_45px_rgba(163,230,53,0.22)]" />}
          </div>
        </section>
        {!hidden.includes("benefits") && <motion.section {...reveal} className="mx-auto max-w-6xl px-5 py-14">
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
        {video && (
          <section className="mx-auto w-full min-w-0 max-w-4xl px-4 pb-10 sm:px-5 sm:pb-14">
            <h2 className="mb-5 text-center text-3xl font-bold sm:text-left">{copy.videoTitle}</h2>
            <div className="campaign-video-frame relative mx-auto aspect-[9/16] w-full max-w-[24rem] overflow-hidden rounded-xl border border-lime-300/25 bg-black sm:aspect-video sm:max-w-none sm:rounded-2xl">
              {video.kind === "file" ? <video ref={videoRef} src={video.url} playsInline preload="none" poster={hero}
                disablePictureInPicture disableRemotePlayback onPlay={() => setPlaying(true)}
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
                      for (const eventName of ["play", "pause", "ended", "error"]) {
                        sendVideoCommand({ method: "addEventListener", value: eventName });
                      }
                    }
                  }} />
              ) : <img src={hero} alt="" className="campaign-video-media object-contain object-center" />}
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
                className="absolute inset-0 h-full w-full cursor-pointer touch-manipulation bg-transparent focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-lime-300"
              />
            </div>
            {videoError && <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-zinc-300">
              <p role="status">O vídeo não iniciou neste navegador.</p>
              {video.kind !== "file" && (
                <>
                  <button type="button" className="underline" onClick={() => { setVideoError(false); setEmbedAttempt(attempt => attempt + 1); }}>Recarregar vídeo</button>
                  <a className="underline" href={video.url} target="_blank" rel="noopener noreferrer">Abrir vídeo em outra aba</a>
                </>
              )}
            </div>}
          </section>
        )}
        {!hidden.includes("steps") && <section className="border-y border-zinc-800 bg-zinc-900">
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
        <section id="oferta" className="mx-auto max-w-6xl scroll-mt-4 px-5 py-14">
          <h2 className="mb-2 break-words text-4xl font-black">{copy.offerTitle}</h2>
          <p className="mb-6 text-zinc-300">{copy.offerDescription}</p>
          {plans.isPending && <p role="status">Carregando planos…</p>}
          {plans.isError && <button type="button" className={ctaClass} onClick={() => void plans.refetch()}>Tentar carregar os planos novamente</button>}
          {plans.isSuccess && choices.length === 0 && <p>Planos indisponíveis no momento. <a className="underline" href={supportUrl}>Fale com o suporte</a>.</p>}
          <div className="grid gap-4 md:grid-cols-3">
            {choices.map(plan => {
              const details = plans.data?.find(item => item.slug === plan.slug);
              return <motion.article {...reveal} key={plan.slug} className={`flex flex-col gap-3 rounded-2xl border bg-zinc-900 p-6 ${plan.slug === "semestral" ? "border-lime-300 shadow-[0_0_30px_rgba(163,230,53,0.12)]" : "border-zinc-800"}`}>
                <h3 className="text-xl font-bold">{plan.name}</h3>
                <p className="text-4xl font-black text-lime-300">{money.format(plan.price)}</p>
                {details?.duration_days && <p>{details.duration_days} dias de acesso</p>}
                <p className="text-sm text-zinc-300">{copy.planDescription}{plan.slug === "anual" && ` ${copy.annualDescription}`}</p>
                <button type="button" className={`${ctaClass} mt-auto`} onClick={() => {
                  trackEvent("add_to_cart", {
                    value: plan.price,
                    currency: "BRL",
                    content_ids: [plan.slug],
                    content_name: plan.name,
                  });
                  setSelected(plan);
                }}>{copy.planButton} {plan.name.toLowerCase()}</button>
              </motion.article>;
            })}
          </div>
          <p className="mt-5 text-sm text-zinc-300">{copy.guarantee} <Link className="underline" to="/termos">Termos de Uso</Link>.</p>
        </section>
        {!hidden.includes("faq") && <section className="mx-auto max-w-6xl px-5 pb-14">
          <h2 className="mb-5 text-3xl font-bold">{copy.faqTitle}</h2>
          {copy.faq.split("\n").map(line => line.split("|")).filter(([question, answer]) => question?.trim() && answer?.trim()).map(([question, answer], index) => (
            <details key={index} className="mb-2 break-words rounded-xl border border-zinc-800 bg-zinc-900 p-4">
              <summary className="cursor-pointer font-semibold">{question.trim()}</summary>
              <p className="mt-3 text-zinc-300">{answer.trim()}</p>
            </details>
          ))}
          <a className={`${ctaClass} mt-6`} href="#oferta">{copy.cta}</a>
        </section>}
      </main>
      <footer className="border-t border-zinc-800 px-5 py-7 text-center text-sm text-zinc-300">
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
            ) : (
              <button type="button" disabled className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-zinc-700 px-4 font-semibold text-zinc-400">
                <Instagram className="size-5" aria-hidden="true" /> Instagram
              </button>
            )}
          </div>
          <nav aria-label="Links do rodapé" className="flex flex-wrap justify-center gap-x-5 gap-y-2">
            <Link to="/termos">Termos</Link>
            <Link to="/privacidade">Privacidade</Link>
          </nav>
        </div>
      </footer>
      {showStickyOffer && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {notice && !hidden.includes("notice") && <aside aria-label="Dica sobre o acervo" className="campaign-notice pointer-events-auto mb-3 max-w-sm rounded-xl border border-lime-300/30 bg-zinc-900 p-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm">{copy.notice}</p>
              <button type="button" onClick={() => setNotice(false)} className="shrink-0 text-xs underline">Fechar</button>
            </div>
          </aside>}
          <div className="flex justify-center"><a href="#oferta" className={`${ctaClass} pointer-events-auto shadow-xl`}>{copy.cta}<ArrowDown size={16} aria-hidden="true" /></a></div>
        </div>
      )}
      {selected && <PublicCheckoutDialog variant="campaign" campaignCouponDelay={copy.coupon ? couponDelay : undefined} open onOpenChange={open => { if (!open) setSelected(null); }} plan={selected} plans={choices} onPlanChange={setSelected} />}
    </div>
  );
}
