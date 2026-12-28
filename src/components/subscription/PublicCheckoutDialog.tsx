import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Loader2, Eye, EyeOff, ArrowLeft,
  CreditCard, QrCode, Copy, ExternalLink, CheckCircle2, Clock, Lock, ShieldCheck,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Link, useNavigate } from "react-router-dom";
import {
  formatCpf, formatWhatsApp, isValidCpf, onlyDigits, splitFullName,
} from "@/lib/validators";
import {
  processAnonymousCardPayment, createAnonymousPixPayment,
  checkEmailExists, claimPendingSubscription, pollPendingApproved,
  type PaymentResponse,
} from "@/services/paymentService";
import { trackEvent, trackGoogleAdsConversion } from "@/lib/pixels";
import { loadMercadoPagoSdk } from "@/lib/mercadoPagoLoader";
import { CheckoutPresence } from "@/components/subscription/CheckoutPresence";

function PaymentTrust() {
  return (
    <div className="mb-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs font-medium text-muted-foreground">
      <span className="inline-flex items-center gap-1.5">
        <img
          src="https://http2.mlstatic.com/frontend-assets/mp-web-navigation/ui-navigation/7.9.0/mercadopago/favicon.svg"
          alt="" width={20} height={20} referrerPolicy="no-referrer"
        />
        Mercado Pago
      </span>
      <span className="inline-flex items-center gap-1.5">
        <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
        Pagamento seguro
      </span>
    </div>
  );
}

interface Props {
  variant?: "campaign";
  campaignCouponDelay?: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plan: { slug: string; name: string; price: number } | null;
  plans?: { slug: string; name: string; price: number }[];
  onPlanChange?: (plan: { slug: string; name: string; price: number }) => void;
}

type Step = "form" | "payment" | "pix-wait" | "set-password";
type PayMethod = "card" | "pix";

export function PublicCheckoutDialog({ open, onOpenChange, plan, plans = [], onPlanChange, variant, campaignCouponDelay }: Props) {
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>("form");
  const [submitting, setSubmitting] = useState(false);
  const [showPwd, setShowPwd] = useState(false);
  const [formError, setFormError] = useState("");
  const checkoutTracked = useRef(false);

  // Etapa 1
  const [name, setName] = useState("");
  const [cpf, setCpf] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [keyboardViewport, setKeyboardViewport] = useState<{ top: number; height: number }>();
  const [email, setEmail] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  // Etapa 2
  const [payMethod, setPayMethod] = useState<PayMethod>("pix");
  const [offeredCoupon, setOfferedCoupon] = useState<{ code: string; percent: number } | null>(null);
  const [appliedCoupon, setAppliedCoupon] = useState<typeof offeredCoupon>(null);
  const couponShown = useRef(false);
  const basePrice = plan?.price ?? 0;
  const effectivePrice = appliedCoupon ? Math.max(0.5, Number((basePrice * (1 - appliedCoupon.percent / 100)).toFixed(2))) : basePrice;

  useEffect(() => {
    if (!open || variant !== "campaign" || !campaignCouponDelay || step !== "form" || couponShown.current) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      const { data, error } = await supabase.rpc("get_campaign_coupon");
      if (!active || error || !data || typeof data !== "object" || Array.isArray(data)) return;
      const { code, percent } = data;
      if (typeof code === "string" && typeof percent === "number" && percent > 0 && percent < 100) {
        couponShown.current = true;
        setOfferedCoupon({ code, percent });
      }
    }, campaignCouponDelay * 1000);
    return () => { active = false; window.clearTimeout(timer); };
  }, [open, variant, campaignCouponDelay, step]);
  const [pixData, setPixData] = useState<{
    qrCode?: string; qrCodeBase64?: string; ticketUrl?: string; paymentId?: number; purchaseEventId?: string;
  } | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [claimToken, setClaimToken] = useState<string | null>(null);
  const cardFormRef = useRef<any>(null);

  // Etapa 3
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const reset = () => {
    setStep("form"); setSubmitting(false); setFormError("");
    checkoutTracked.current = false;
    setName(""); setCpf(""); setWhatsapp(""); setEmail("");
    setAcceptedTerms(false); setPayMethod("pix"); setPixData(null);
    setOfferedCoupon(null); setAppliedCoupon(null);
    couponShown.current = false;
    setPendingId(null); setClaimToken(null); setPassword(""); setConfirmPassword("");
  };

  const handleClose = (isOpen: boolean) => {
    if (!isOpen) reset();
    onOpenChange(isOpen);
  };

  const keepFocusedFieldVisible = (target: HTMLElement) => {
    requestAnimationFrame(() => {
      target.scrollIntoView?.({ behavior: "smooth", block: "center", inline: "nearest" });
    });
  };

  useEffect(() => {
    if (!open || step !== "form" || !window.visualViewport) return;
    const handleViewportChange = () => {
      const viewport = window.visualViewport;
      if (variant === "campaign" && viewport) {
        setKeyboardViewport(window.innerHeight - viewport.height > 100
          ? { top: viewport.offsetTop, height: viewport.height } : undefined);
      }
      const activeElement = document.activeElement;
      if (activeElement instanceof HTMLInputElement) keepFocusedFieldVisible(activeElement);
    };
    window.visualViewport.addEventListener("resize", handleViewportChange);
    window.visualViewport.addEventListener("scroll", handleViewportChange);
    return () => {
      window.visualViewport?.removeEventListener("resize", handleViewportChange);
      window.visualViewport?.removeEventListener("scroll", handleViewportChange);
      setKeyboardViewport(undefined);
    };
  }, [open, step, variant]);

  // ---------- Etapa 1: validar dados e checar e-mail ----------
  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plan) return;
    if (submitting) return;
    setFormError("");
    const trimmedName = name.trim().replace(/\s+/g, " ");
    const normalizedEmail = email.trim();
    const invalid = !splitFullName(trimmedName)
      ? { id: "pc-name", message: "Informe seu nome completo (nome e sobrenome)." }
      : !isValidCpf(cpf)
      ? { id: "pc-cpf", message: "Confira o CPF informado." }
      : !/^\d{10,11}$/.test(onlyDigits(whatsapp))
      ? { id: "pc-wa", message: "Informe seu WhatsApp com DDD." }
      : !/^\S+@\S+\.\S+$/.test(normalizedEmail)
      ? { id: "pc-email", message: "Confira seu e-mail para receber o acesso." }
      : !acceptedTerms
      ? { id: "pc-terms", message: "Aceite os Termos para continuar." }
      : null;
    if (invalid) {
      setFormError(invalid.message);
      document.getElementById(invalid.id)?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const exists = await checkEmailExists(email.trim());
      if (exists) {
        toast.info("Este e-mail já tem conta. Vamos te levar para o login.");
        setTimeout(() => navigate(`/login?redirect=/planos?plano=${plan.slug}`), 1200);
        return;
      }
      setStep("payment");
      if (!checkoutTracked.current) {
        trackEvent("initiate_checkout", {
          value: effectivePrice, currency: "BRL",
          content_ids: [plan.slug], content_name: plan.name,
        });
        checkoutTracked.current = true;
      }
    } catch {
      setFormError("Não foi possível verificar seu e-mail. Tente novamente.");
    } finally {
      setSubmitting(false);
    }
  };

  // ---------- Etapa 2: cartão (Mercado Pago Brick) ----------
  useEffect(() => {
    if (step !== "payment" || payMethod !== "card") {
      try { cardFormRef.current?.unmount(); } catch {}
      cardFormRef.current = null;
      return;
    }
    const publicKey = (import.meta as any).env.VITE_MP_PUBLIC_KEY;
    if (!publicKey) {
      toast.error("Mercado Pago não configurado");
      return;
    }
    let cancelled = false;
    loadMercadoPagoSdk().then(() => {
      if (cancelled) return;
    const mp = new (window as any).MercadoPago(publicKey, { locale: "pt-BR" });
    try { cardFormRef.current?.unmount(); } catch {}

    const trimmedName = name.trim().replace(/\s+/g, " ");
    const cpfDigits = onlyDigits(cpf);

    cardFormRef.current = mp.cardForm({
      amount: effectivePrice.toFixed(2),
      iframe: true,
      form: {
        id: "mp-checkout-form",
        cardNumber: { id: "mp-card-number", placeholder: "Número do cartão" },
        expirationDate: { id: "mp-expiration-date", placeholder: "MM/AA" },
        securityCode: { id: "mp-security-code", placeholder: "CVV" },
        cardholderName: { id: "mp-cardholder-name", placeholder: "Nome no cartão" },
        issuer: { id: "mp-issuer", placeholder: "Banco emissor" },
        installments: { id: "mp-installments", placeholder: "Parcelas" },
        identificationType: { id: "mp-identification-type", placeholder: "Tipo doc." },
        identificationNumber: { id: "mp-identification-number", placeholder: "CPF" },
        cardholderEmail: { id: "mp-cardholder-email", placeholder: "E-mail" },
      },
      callbacks: {
        onFormMounted: () => {
          try {
            const emailEl = document.getElementById("mp-cardholder-email") as HTMLInputElement | null;
            const nameEl = document.getElementById("mp-cardholder-name") as HTMLInputElement | null;
            const idNumEl = document.getElementById("mp-identification-number") as HTMLInputElement | null;
            if (emailEl && !emailEl.value) emailEl.value = email.trim();
            if (nameEl && !nameEl.value) nameEl.value = trimmedName;
            if (idNumEl && !idNumEl.value) idNumEl.value = cpfDigits;
            const installmentsEl = document.getElementById("mp-installments") as HTMLSelectElement | null;
            if (installmentsEl) {
              const keepThreeInstallments = () => {
                Array.from(installmentsEl.options).forEach((option) => {
                  if (Number(option.value) > 3) option.remove();
                });
              };
              keepThreeInstallments();
              new MutationObserver(keepThreeInstallments).observe(installmentsEl, { childList: true });
            }
          } catch {}
        },
        onSubmit: async (event: Event) => {
          event.preventDefault();
          setSubmitting(true);
          try {
            const formData = cardFormRef.current.getCardFormData();
            if (Number(formData.installments) > 3) throw new Error("Escolha até 3 parcelas.");
            let deviceId = "";
            try {
              await loadMercadoPagoSdk();
              const mp2 = new (window as any).MercadoPago(publicKey);
              deviceId = await mp2.getDeviceSolution();
            } catch {}
            const result = await processAnonymousCardPayment({
              token: formData.token,
              issuer_id: formData.issuer_id,
              payment_method_id: formData.payment_method_id,
              transaction_amount: effectivePrice,
              coupon_code: appliedCoupon?.code,
              expected_coupon_total: appliedCoupon ? effectivePrice : undefined,
              installments: formData.installments,
              plan: plan!.slug,
              device_id: deviceId,
              payer: {
                email: email.trim(),
                first_name: splitFullName(trimmedName)!.firstName,
                last_name: splitFullName(trimmedName)!.lastName,
                phone: whatsapp,
                identification: { type: "CPF", number: cpfDigits },
              },
            });
            
            // Generate a stable event_id for deduplication
            const purchaseEventId = `purchase_mp_${result.id}`;
            handlePaymentResult(result, purchaseEventId);
          } catch (err: any) {
            if (err.code === "email_exists") {
              toast.error("Este e-mail já tem conta. Faça login e volte para concluir.");
              setTimeout(() => navigate(`/login?redirect=/planos?plano=${plan!.slug}`), 1500);
            } else {
              if (err.code === "coupon_changed") setAppliedCoupon(null);
              toast.error(err.message || "Falha no pagamento");
            }
          } finally {
            setSubmitting(false);
          }
        },
      },
    });
    });
    return () => { cancelled = true; try { cardFormRef.current?.unmount(); } catch {} };
  }, [step, payMethod, plan, email, name, cpf, whatsapp, navigate, appliedCoupon, effectivePrice]);

  // ---------- Etapa 2 (PIX) ----------
  const handleCreatePix = async () => {
    if (!plan) return;
    const trimmedName = name.trim().replace(/\s+/g, " ");
    const parts = splitFullName(trimmedName)!;
    setSubmitting(true);
    try {
      let deviceId = "";
      try {
        await loadMercadoPagoSdk();
        const mp = new (window as any).MercadoPago((import.meta as any).env.VITE_MP_PUBLIC_KEY);
        deviceId = await mp.getDeviceSolution();
      } catch {}
      const result = await createAnonymousPixPayment({
        coupon_code: appliedCoupon?.code,
        expected_coupon_total: appliedCoupon ? effectivePrice : undefined,
        plan: plan.slug,
        device_id: deviceId,
        payer: {
          email: email.trim(),
          first_name: parts.firstName,
          last_name: parts.lastName,
          phone: whatsapp,
          identification: { type: "CPF", number: onlyDigits(cpf) },
        },
      });
      // Generate a stable event_id for deduplication
      const purchaseEventId = `purchase_mp_${result.id}`;
      handlePaymentResult(result, purchaseEventId);
    } catch (err: any) {
      if (err.code === "email_exists") {
        toast.error("Este e-mail já tem conta. Faça login e volte para concluir.");
        setTimeout(() => navigate(`/login?redirect=/planos?plano=${plan!.slug}`), 1500);
      } else {
        if (err.code === "coupon_changed") setAppliedCoupon(null);
        toast.error(err.message || "Erro ao gerar PIX");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handlePaymentResult = (result: PaymentResponse, purchaseEventId?: string) => {
    if (result.pending_id) setPendingId(result.pending_id);
    if (result.claim_token) setClaimToken(result.claim_token);
    if (result.status === "approved") {
      trackPurchase(result, purchaseEventId);
      setStep("set-password");
      return;
    }
    if (result.qr_code || result.qr_code_base64) {
      setPixData({
        qrCode: result.qr_code,
        qrCodeBase64: result.qr_code_base64,
        ticketUrl: result.ticket_url,
        paymentId: result.id,
        purchaseEventId,
      });
      setStep("pix-wait");
    } else {
      toast.info("Pagamento em processamento. Tente novamente em instantes.");
    }
  };

  const trackPurchase = (result: PaymentResponse, eventId?: string) => {
    if (!plan) return;
    const txId = String(result.id);
    const finalEventId = eventId || `purchase_mp_${txId}`;
    trackEvent("purchase", {
      event_id: finalEventId,
      value: effectivePrice,
      currency: "BRL",
      transaction_id: txId,
      content_ids: [plan.slug],
      content_name: plan.name,
      email: email.trim(),
      phone: whatsapp,
      external_id: pendingId || undefined,
    });
  };

  // ---------- Polling do PIX ----------
  useEffect(() => {
    if (step !== "pix-wait" || !pendingId || !claimToken) return;
    let active = true;
    const interval = setInterval(async () => {
      const res = await pollPendingApproved(claimToken, pendingId);
      if (!active) return;
      if (res?.status === "approved") {
        clearInterval(interval);
        toast.success("Pagamento confirmado!");
        if (pixData?.paymentId) trackPurchase({ id: pixData.paymentId } as any, pixData.purchaseEventId);
        setStep("set-password");
      } else if (res?.status === "claimed") {
        clearInterval(interval);
        toast.info("Pagamento já finalizado. Faça login.");
        navigate("/login");
      }
    }, 5000);
    return () => { active = false; clearInterval(interval); };
  }, [step, pendingId, claimToken, pixData?.paymentId, navigate]);

  const handleCopyPix = async () => {
    if (!pixData?.qrCode) return;
    try {
      await navigator.clipboard.writeText(pixData.qrCode);
      toast.success("Código PIX copiado");
    } catch {
      toast.error("Não foi possível copiar");
    }
  };

  // ---------- Etapa 3: definir senha e finalizar ----------
  const handleSetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      return toast.error("A senha deve ter ao menos 8 caracteres, incluindo letra e número.");
    }
    if (password !== confirmPassword) return toast.error("As senhas não coincidem.");
    if (!pendingId || !claimToken) return toast.error("Sessão expirada. Recarregue a página.");

    setSubmitting(true);
    try {
      const result = await claimPendingSubscription({ pending_id: pendingId, claim_token: claimToken, password });
      if (result.success) trackGoogleAdsConversion("sign_up");
      // login automático
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: result.email, password,
      });
      if (signInErr) {
        toast.success("Conta criada! Faça login para continuar.");
        navigate("/login");
        handleClose(false);
        return;
      }
      toast.success("Tudo pronto! Bem-vindo.");
      handleClose(false);
      navigate(`/dashboard?status=success&plano=${plan?.slug ?? ""}`);
    } catch (err: any) {
      if (err.code === "already_claimed" || err.code === "email_exists") {
        toast.error(err.message);
        navigate("/login");
        handleClose(false);
      } else {
        toast.error(err.message || "Falha ao criar conta");
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (!plan) return null;

  const titles: Record<Step, string> = {
    "form": "Seus dados",
    "payment": "Pagamento",
    "pix-wait": "Aguardando pagamento",
    "set-password": "Crie sua senha",
  };
  const durationLabel = plan.slug === "anual" ? (variant === "campaign" ? "365 dias" : "1 ano de acesso")
    : plan.slug === "semestral" ? (variant === "campaign" ? "180 dias" : "6 meses de acesso")
      : variant === "campaign" ? "30 dias" : "30 dias de acesso";
  const formattedPrice = `R$ ${effectivePrice.toFixed(2).replace(".", ",")}`;
  const campaignForm = variant === "campaign" && step === "form";
  const paymentFooter = (
    <>
      <p className="mb-2 text-center text-[11px] font-medium text-muted-foreground sm:text-xs">
        Pagamento processado pelo Mercado Pago • PIX ou cartão
      </p>
      <PaymentTrust />
      <Button type="submit" form={campaignForm ? "campaign-checkout-form" : undefined} disabled={submitting || !acceptedTerms} className="h-12 w-full gap-2 bg-green-600 text-base font-bold text-white hover:bg-green-700 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:opacity-60">
        {submitting ? <Loader2 className="h-5 w-5 animate-spin" /> : (<><Lock className="h-4 w-4" /> Continuar para pagamento • {formattedPrice}</>)}
      </Button>
    </>
  );

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent style={campaignForm && keyboardViewport ? { top: keyboardViewport.top, bottom: "auto", maxHeight: keyboardViewport.height, transform: "none" } : undefined}
        className={`bottom-[env(safe-area-inset-bottom)] max-h-[100dvh] gap-2 overflow-y-auto p-3 pb-0 sm:max-h-[90dvh] sm:max-w-md sm:gap-4 sm:p-6 ${variant === "campaign" ? "campaign-checkout" : ""} ${campaignForm ? "campaign-checkout-shell sm:max-w-3xl" : ""}`}>
        <div className={campaignForm ? "campaign-checkout-scroll" : "contents"}>
        <DialogHeader className={`space-y-0.5 pr-8 sm:space-y-1.5 sm:pr-0 ${campaignForm ? "md:col-span-2" : ""}`}>
          <DialogTitle className="text-lg sm:text-xl">{campaignForm ? "Finalizar assinatura" : titles[step]}</DialogTitle>
          <DialogDescription className="text-[11px] sm:text-sm">
            {step === "form" ? "1. Dados → 2. Pagamento → 3. Criar senha" : "Conclua seu acesso ao painel"}
          </DialogDescription>
        </DialogHeader>
        <section aria-label="Resumo do pedido" className={`rounded-lg border border-border bg-secondary/50 p-2 text-sm sm:p-3 ${campaignForm ? "border-primary/30 md:col-start-2 md:row-start-2 md:self-start md:p-5" : ""}`}>
          {campaignForm && <h2 className="mb-2 font-semibold">Resumo do pedido</h2>}
          <div className="flex items-center justify-between gap-2">
            <span className={`min-w-0 font-semibold ${campaignForm ? "break-words" : "truncate"}`}>Plano {plan.name} <span className="font-normal text-muted-foreground">• {durationLabel}</span></span>
            <span className="shrink-0 font-bold">{formattedPrice}</span>
          </div>
          <p className="mt-1 truncate text-[11px] text-muted-foreground sm:text-xs">Garantia legal: 7 dias corridos.</p>
          {plans.length > 1 && step === "form" && (
            <div className="mt-2 grid grid-cols-3 gap-1" aria-label="Trocar plano">
              {plans.map((item) => (
                <button key={item.slug} type="button" onClick={() => onPlanChange?.(item)}
                  className={`min-h-10 rounded-md border px-1 py-1 text-[10px] font-semibold sm:px-2 sm:text-[11px] ${item.slug === plan.slug ? "border-primary bg-primary/15 text-primary" : "border-border"}`}>
                  {item.name}<span className="block">R$ {item.price.toFixed(2).replace(".", ",")}</span>
                </button>
              ))}
            </div>
          )}
          {campaignForm && <p className="mt-3 text-xs text-muted-foreground">PIX ou cartão via Mercado Pago. Acesso após a confirmação do pagamento.</p>}
          {appliedCoupon && <p className="mt-2 text-xs font-semibold text-primary">Cupom aplicado · {appliedCoupon.percent}% de desconto</p>}
        </section>
        {campaignForm ? (
          <div className="empty:hidden md:col-span-2 md:row-start-3"><CheckoutPresence active={open} /></div>
        ) : <CheckoutPresence active={open && step !== "set-password"} />}



        {/* ---------- ETAPA 1 ---------- */}
        {step === "form" && (
          <form id={campaignForm ? "campaign-checkout-form" : undefined} onSubmit={handleSubmitForm} onFocusCapture={(event) => {
            if (event.target instanceof HTMLInputElement) keepFocusedFieldVisible(event.target);
          }} className={`space-y-3 ${campaignForm ? "md:col-start-1 md:row-start-2" : ""}`} noValidate aria-busy={submitting}>
            {formError && <p id="pc-error" role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{formError}</p>}
            <div className="space-y-1.5">
              <Label htmlFor="pc-email">E-mail</Label>
              <Input id="pc-email" name="email" autoComplete="email" autoCapitalize="none" spellCheck={false} aria-describedby="pc-email-help" className="text-base" type="email" value={email}
                onChange={(e) => setEmail(e.target.value)} placeholder="seu@email.com" required />
              <p id="pc-email-help" className="text-xs text-muted-foreground">É com este e-mail que você acessa o painel. Confira a digitação.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pc-name">Nome completo</Label>
              <Input id="pc-name" name="name" autoComplete="name" className="text-base" value={name} onChange={(e) => setName(e.target.value)}
                placeholder="Nome e sobrenome" required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pc-cpf">CPF</Label>
              <Input id="pc-cpf" name="cpf" inputMode="numeric" autoComplete="off" aria-describedby="pc-cpf-help" className="text-base" value={cpf}
                onChange={(e) => setCpf(formatCpf(e.target.value))}
                placeholder="000.000.000-00" required />
              <p id="pc-cpf-help" className="text-xs text-muted-foreground mt-1">
                {campaignForm ? "Usado para identificar o pagamento." : "CPF e WhatsApp identificam o pagamento e permitem ajudar você com o acesso."}
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pc-wa">WhatsApp</Label>
              <Input id="pc-wa" name="tel" autoComplete="tel" inputMode="numeric" aria-describedby={campaignForm ? "pc-wa-help" : undefined} className="text-base" type="tel" value={whatsapp}
                onChange={(e) => setWhatsapp(formatWhatsApp(e.target.value))}
                placeholder="(11) 99999-9999" required />
              {campaignForm && <p id="pc-wa-help" className="text-xs text-muted-foreground">Número de contato associado ao pedido para suporte. O acesso é pelo e-mail.</p>}
            </div>
            <label htmlFor="pc-terms" className="flex min-h-11 cursor-pointer items-start gap-2 rounded-md p-2 text-xs leading-relaxed text-muted-foreground hover:bg-secondary/60">
              <Checkbox id="pc-terms" checked={acceptedTerms}
                onCheckedChange={(v) => setAcceptedTerms(v === true)} className="mt-0.5" />
              <span>
                Li e aceito os{" "}
                <Link to="/termos" target="_blank" onClick={(event) => event.stopPropagation()} className="text-primary underline">Termos</Link>{" "}
                e a{" "}
                <Link to="/privacidade" target="_blank" onClick={(event) => event.stopPropagation()} className="text-primary underline">Política de Privacidade</Link>.
              </span>
            </label>

            {!campaignForm && <div data-testid="mobile-checkout-footer" className="sticky bottom-0 z-20 -mx-3 border-t border-border bg-background/95 px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-8px_20px_hsl(var(--background))] backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none">{paymentFooter}</div>}

          </form>
        )}

        {/* ---------- ETAPA 2 ---------- */}
        {step === "payment" && (
          <div className="space-y-4">
            <div className="rounded-lg border border-primary/25 bg-primary/5 p-3 text-xs text-muted-foreground">
              <PaymentTrust />
              <p className="font-semibold text-foreground">Pagamento processado pelo Mercado Pago</p>
              <p className="mt-1 flex items-center gap-2"><QrCode className="h-3.5 w-3.5" /> PIX <CreditCard className="ml-2 h-3.5 w-3.5" /> Cartão em até 3x</p>
              <p className="mt-1">Não armazenamos os dados do seu cartão.</p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="icon" onClick={() => setStep("form")} disabled={submitting} aria-label="Voltar aos dados" className="h-11 w-11">
                <ArrowLeft className="h-4 w-4" />
              </Button>
              <p className="text-sm text-muted-foreground">Escolha como pagar</p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button variant={payMethod === "pix" ? "default" : "outline"}
                onClick={() => setPayMethod("pix")} disabled={submitting} aria-pressed={payMethod === "pix"} className="gap-2 h-11">
                <QrCode className="h-4 w-4" /> PIX
              </Button>
              <Button variant={payMethod === "card" ? "default" : "outline"}
                onClick={() => setPayMethod("card")} disabled={submitting} aria-pressed={payMethod === "card"} className="gap-2 h-11">
                <CreditCard className="h-4 w-4" /> Cartão
              </Button>
            </div>

            {payMethod === "pix" && (
              <Button onClick={handleCreatePix} disabled={submitting} className="w-full gap-2">
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <>Gerar QR Code PIX</>}
              </Button>
            )}

            {payMethod === "card" && (
              <form id="mp-checkout-form" className="space-y-3">
                <div id="mp-card-number" className="h-10 rounded-md border border-border bg-secondary px-3" />
                <div className="grid grid-cols-2 gap-2">
                  <div id="mp-expiration-date" className="h-10 rounded-md border border-border bg-secondary px-3" />
                  <div id="mp-security-code" className="h-10 rounded-md border border-border bg-secondary px-3" />
                </div>
                <input id="mp-cardholder-name" aria-label="Nome no cartão" className="h-10 w-full rounded-md border border-border bg-secondary px-3 text-sm" placeholder="Nome no cartão" />
                <input id="mp-cardholder-email" aria-label="E-mail do titular" type="email" className="h-10 w-full rounded-md border border-border bg-secondary px-3 text-sm" placeholder="E-mail" />
                <div className="grid grid-cols-2 gap-2">
                  <select id="mp-identification-type" aria-label="Tipo de documento" className="h-10 rounded-md border border-border bg-secondary px-3 text-sm" />
                  <input id="mp-identification-number" aria-label="CPF do titular" className="h-10 rounded-md border border-border bg-secondary px-3 text-sm" placeholder="CPF" />
                </div>
                <select id="mp-issuer" className="hidden" />
                <div className="space-y-1">
                  <select id="mp-installments" aria-label="Parcelas" className="h-10 w-full rounded-md border border-border bg-secondary px-3 text-sm" />
                  <p className="text-[10px] text-amber-500 font-medium px-1">
                    * Parcelamento em até 3x. As condições aparecem antes da confirmação.
                  </p>
                </div>
                <Button type="submit" disabled={submitting} className="w-full gap-2">
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <>Pagar {formattedPrice}</>}
                </Button>
              </form>
            )}
          </div>
        )}

        {/* ---------- AGUARDANDO PIX ---------- */}
        {step === "pix-wait" && pixData && (
          <div className="space-y-4">
            <div className="rounded-lg border border-border bg-card p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium">
                <Clock className="h-4 w-4 text-primary animate-pulse" /> Aguardando pagamento via PIX
              </div>
              <p className="text-xs text-muted-foreground">No celular, copie o código abaixo e pague no app do seu banco. Depois, volte a esta tela.</p>

              {pixData.qrCodeBase64 && (
                <div className="flex items-center justify-center">
                  <img src={`data:image/png;base64,${pixData.qrCodeBase64}`}
                    alt="QR Code PIX"
                    className="h-48 w-48 rounded-lg border border-border bg-white p-2" />
                </div>
              )}
              {pixData.qrCode && (
                <div className="space-y-2">
                  <Label htmlFor="pc-pix-code" className="text-xs">Código copia e cola</Label>
                  <div className="flex items-center gap-2">
                    <input id="pc-pix-code" readOnly value={pixData.qrCode}
                      className="min-w-0 flex-1 rounded-md border border-border bg-secondary px-3 py-2 text-xs" />
                    <Button variant="outline" size="sm" onClick={handleCopyPix} className="gap-1">
                      <Copy className="h-3.5 w-3.5" /> Copiar
                    </Button>
                  </div>
                </div>
              )}
              {pixData.ticketUrl && (
                <Button asChild variant="outline" className="w-full gap-2">
                  <a href={pixData.ticketUrl} target="_blank" rel="noreferrer">
                    <ExternalLink className="h-4 w-4" /> Abrir link do PIX
                  </a>
                </Button>
              )}
            </div>
            <p className="text-center text-xs text-muted-foreground">
              Assim que o pagamento for confirmado, você poderá criar sua senha.
              <br />Se você fechar esta tela, poderá voltar pelo link enviado para seu e-mail.
            </p>
          </div>
        )}

        {/* ---------- ETAPA 3 ---------- */}
        {step === "set-password" && (
          <form onSubmit={handleSetPassword} className="space-y-3">
            <div className="flex items-center gap-2 rounded-md border border-emerald-500/40 bg-emerald-500/5 p-3 text-sm">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              Pagamento confirmado! Crie sua senha para acessar.
            </div>
            <div className="space-y-1.5">
              <Label>E-mail</Label>
              <Input value={email} disabled />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="set-pwd">Senha</Label>
              <div className="relative">
                <Input id="set-pwd" type={showPwd ? "text" : "password"}
                  autoComplete="new-password" className="pr-12 text-base" value={password} onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 8 caracteres, com letra e número" minLength={8} required />
                <button type="button" onClick={() => setShowPwd(!showPwd)}
                  aria-label={showPwd ? "Ocultar senha" : "Mostrar senha"} aria-pressed={showPwd} className="absolute right-0 top-0 flex h-10 w-11 items-center justify-center text-muted-foreground">
                  {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="set-pwd2">Confirmar senha</Label>
              <Input id="set-pwd2" type={showPwd ? "text" : "password"}
                autoComplete="new-password" className="text-base" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)}
                minLength={8} required />
            </div>
            <Button type="submit" disabled={submitting} className="w-full gap-2">
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <>Criar conta e entrar</>}
            </Button>
          </form>
        )}
        </div>
        {campaignForm && <div data-testid="mobile-checkout-footer" className="campaign-checkout-footer">{paymentFooter}</div>}
        {campaignForm && offeredCoupon && (
          <Dialog open onOpenChange={next => { if (!next) setOfferedCoupon(null); }}>
            <DialogContent className="campaign-checkout border-primary/40 sm:max-w-sm">
              <DialogHeader>
                <DialogTitle>Seu plano com {offeredCoupon.percent}% de desconto</DialogTitle>
                <DialogDescription>Aplique o cupom para atualizar o total do pedido.</DialogDescription>
              </DialogHeader>
              <Button onClick={() => { setAppliedCoupon(offeredCoupon); setOfferedCoupon(null); }}>Aplicar desconto</Button>
              <Button variant="ghost" onClick={() => setOfferedCoupon(null)}>Continuar sem desconto</Button>
            </DialogContent>
          </Dialog>
        )}
      </DialogContent>
    </Dialog>
  );
}
