import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Cookie, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { acceptAll, rejectAll, openPreferences, getConsent } from "@/hooks/useCookieConsent";

export function CookieBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const s = getConsent();
    if (s.status === "pending") {
      const t = setTimeout(() => setVisible(true), 600);
      return () => clearTimeout(t);
    }
  }, []);

  if (!visible) return null;

  const close = () => setVisible(false);

  return (
    <div
      role="dialog"
      aria-live="polite"
      className="fixed inset-x-2 bottom-2 sm:inset-x-auto sm:right-5 sm:bottom-5 sm:max-w-md z-[60] animate-in fade-in slide-in-from-bottom-4 duration-300"
    >
      <div className="rounded-xl border border-border/70 bg-card/95 backdrop-blur-xl shadow-2xl p-3 sm:p-4">
        <div className="flex items-start gap-3">
          <div className="hidden h-9 w-9 rounded-lg bg-primary/15 sm:flex items-center justify-center shrink-0">
            <Cookie className="h-5 w-5 text-primary" />
          </div>
          <div className="flex-1">
            <h3 className="font-semibold text-foreground text-sm sm:text-base">Usamos cookies</h3>
            <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
              Cookies essenciais mantêm o site funcionando; os opcionais medem campanhas. Veja a{" "}
              <Link to="/privacidade" className="text-primary underline hover:no-underline">
                Política de Privacidade
              </Link>
              .
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Button size="sm" onClick={() => { acceptAll(); close(); }} className="bg-primary hover:bg-primary/90">
                Aceitar todos
              </Button>
              <Button size="sm" variant="outline" onClick={() => { rejectAll(); close(); }}>
                Apenas essenciais
              </Button>
              <Button size="sm" variant="ghost" onClick={() => { openPreferences(); close(); }}>
                Personalizar
              </Button>
            </div>
          </div>
          <button
            onClick={() => { rejectAll(); close(); }}
            className="text-muted-foreground hover:text-foreground -mt-1 -mr-1 p-1"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
