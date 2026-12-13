let playbackActive = false;
const PLAYBACK_MARKER = "mp-playback-active-marker";

export function setPlaybackActive(active: boolean) {
  playbackActive = active;
  if (typeof window !== "undefined") {
    try {
      if (active) localStorage.setItem(PLAYBACK_MARKER, new Date().toISOString());
      else localStorage.removeItem(PLAYBACK_MARKER);
    } catch { /* armazenamento indisponível */ }
    window.dispatchEvent(new CustomEvent(active ? "player:active" : "player:idle"));
  }
}

export function consumeInterruptedPlaybackMarker(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const marker = localStorage.getItem(PLAYBACK_MARKER);
    localStorage.removeItem(PLAYBACK_MARKER);
    return marker;
  } catch {
    return null;
  }
}

export function isPlaybackActive() {
  return playbackActive;
}
