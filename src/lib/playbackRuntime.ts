let playbackActive = false;

export function setPlaybackActive(active: boolean) {
  playbackActive = active;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(active ? "player:active" : "player:idle"));
  }
}

export function isPlaybackActive() {
  return playbackActive;
}
