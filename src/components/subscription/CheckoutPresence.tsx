import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

const STORAGE_KEY = "checkout-presence-session";
const HEARTBEAT_MS = 30_000;

type Session = { id: string; token: string | null };
const isUuid = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

function getSession(): Session {
  try {
    const stored = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || "null");
    if (stored && isUuid(stored.id) && (stored.token === null || isUuid(stored.token))) return stored;
  } catch { /* Storage can be unavailable; keep this visit in memory. */ }
  return { id: crypto.randomUUID(), token: null };
}

export function CheckoutPresence({ active }: { active: boolean }) {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    if (!active) { setCount(null); return; }
    let session: Session;
    try { session = getSession(); } catch { return; }
    let cancelled = false;
    let pending = false;
    const heartbeat = async () => {
      if (cancelled || pending) return;
      // Hidden tabs do not represent someone currently using the checkout.
      if (document.visibilityState === "hidden") { setCount(null); return; }
      pending = true;
      try {
        const { data, error } = await supabase.rpc("heartbeat_checkout_presence", {
          p_session_id: session.id, p_token: session.token ?? undefined,
        });
        if (cancelled) return;
        const result = data as { token?: unknown; active_count?: unknown } | null;
        if (error || !isUuid(result?.token) || !Number.isInteger(result?.active_count) || Number(result?.active_count) < 0 || Number(result?.active_count) > 500) {
          setCount(null);
          return;
        }
        session = { id: session.id, token: result.token };
        try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session)); } catch { /* In-memory fallback. */ }
        setCount(Number(result.active_count));
      } catch { if (!cancelled) setCount(null); }
      finally { pending = false; }
    };
    void heartbeat();
    const interval = window.setInterval(() => void heartbeat(), HEARTBEAT_MS);
    const onVisibility = () => { if (document.visibilityState === "hidden") setCount(null); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => { cancelled = true; window.clearInterval(interval); document.removeEventListener("visibilitychange", onVisibility); };
  }, [active]);

  if (!active || count === null || count < 2) return null;
  return <p role="status" className="text-center text-xs text-muted-foreground">{count} sessões de checkout ativas nos últimos 90 segundos.</p>;
}
