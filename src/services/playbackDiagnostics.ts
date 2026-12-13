import { supabase } from "@/integrations/supabase/client";
import { consumeInterruptedPlaybackMarker } from "@/lib/playbackRuntime";

type DiagnosticEvent = {
  eventType: string;
  trackId?: string | null;
  reason?: string | null;
  attempts?: number | null;
  details?: Record<string, unknown>;
};

let initialized = false;

async function recordDiagnostic(event: DiagnosticEvent) {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    await supabase.from("playback_diagnostics").insert({
      user_id: user.id,
      event_type: event.eventType,
      track_id: event.trackId || null,
      reason: event.reason || null,
      attempts: event.attempts || null,
      details: {
        ...(event.details || {}),
        online: navigator.onLine,
        visibility: document.visibilityState,
        standalone: window.matchMedia?.("(display-mode: standalone)")?.matches === true,
      },
      user_agent: navigator.userAgent.slice(0, 500),
    });
  } catch (error) {
    console.warn("[playback-diagnostics] não foi possível registrar", error);
  }
}

export function initializePlaybackDiagnostics() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;

  const interruptedAt = consumeInterruptedPlaybackMarker();
  if (interruptedAt) {
    void recordDiagnostic({
      eventType: "possible_unexpected_termination",
      reason: "playback_marker_found_on_startup",
      details: { interruptedAt },
    });
  }

  window.addEventListener("player:recovering", ((event: CustomEvent) => {
    const detail = event.detail || {};
    void recordDiagnostic({
      eventType: "recovery_attempt",
      trackId: detail.trackId,
      reason: detail.reason,
      attempts: detail.attempt,
    });
  }) as EventListener);

  window.addEventListener("player:recovery-failed", ((event: CustomEvent) => {
    const detail = event.detail || {};
    void recordDiagnostic({
      eventType: "recovery_failed",
      trackId: detail.trackId,
      reason: detail.reason,
      attempts: detail.attempts,
    });
  }) as EventListener);

  window.addEventListener("pwa:update-ready", () => {
    void recordDiagnostic({ eventType: "pwa_update_ready" });
  });
}
