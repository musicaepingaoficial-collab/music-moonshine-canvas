import { create } from "zustand";
import type { Musica } from "@/types/database";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { setPlaybackActive } from "@/lib/playbackRuntime";

// Single, persistent <audio> element — reusing it across tracks preserves
// the browser's transient user activation, so autoplay-after-ended keeps
// working past the 2nd track on Chrome/Safari/iOS.
let audio: HTMLAudioElement | null = null;
let progressInterval: ReturnType<typeof setInterval> | null = null;
let playToken = 0;
let wakeLock: any = null;
let shouldResumePlayback = false;
const retryCountByTrack = new Map<string, number>();
let stallTimer: ReturnType<typeof setTimeout> | null = null;
const MAX_RECOVERY_ATTEMPTS = 3;
const STALL_TIMEOUT_MS = 12_000;


function getAudio(): HTMLAudioElement {
  if (!audio) {
    audio = new Audio();
    audio.preload = "auto";
    audio.setAttribute("playsinline", "true");
  }
  return audio;
}

function hasMediaSession(): boolean {
  return typeof navigator !== "undefined" && "mediaSession" in navigator;
}

function setMediaSessionMetadata(track: Musica) {
  if (!hasMediaSession()) return;
  try {
    const artwork = track.cover_url
      ? [
          { src: track.cover_url, sizes: "96x96", type: "image/jpeg" },
          { src: track.cover_url, sizes: "192x192", type: "image/jpeg" },
          { src: track.cover_url, sizes: "512x512", type: "image/jpeg" },
        ]
      : [];
    (navigator as any).mediaSession.metadata = new (window as any).MediaMetadata({
      title: track.title || "",
      artist: track.artist || "",
      album: "Repertório",
      artwork,
    });
  } catch (err) {
    console.warn("[Player] mediaSession metadata error:", err);
  }
}

function setMediaSessionPlaybackState(state: "playing" | "paused" | "none") {
  if (!hasMediaSession()) return;
  try {
    (navigator as any).mediaSession.playbackState = state;
  } catch {}
}

function updatePositionState(el: HTMLAudioElement) {
  if (!hasMediaSession()) return;
  try {
    const ms: any = (navigator as any).mediaSession;
    if (typeof ms.setPositionState !== "function") return;
    const duration = isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
    if (!duration) return;
    const position = Math.max(0, Math.min(el.currentTime || 0, duration));
    ms.setPositionState({ duration, position, playbackRate: el.playbackRate || 1 });
  } catch {}
}

let mediaSessionHandlersBound = false;
function bindMediaSessionHandlers(store: {
  resume: () => void;
  pause: () => void;
  next: () => void;
  previous: () => void;
}) {
  if (!hasMediaSession() || mediaSessionHandlersBound) return;
  const ms: any = (navigator as any).mediaSession;
  try {
    ms.setActionHandler("play", () => store.resume());
    ms.setActionHandler("pause", () => store.pause());
    ms.setActionHandler("previoustrack", () => store.previous());
    ms.setActionHandler("nexttrack", () => store.next());
    try {
      ms.setActionHandler("seekto", (details: any) => {
        if (!audio) return;
        if (details.fastSeek && typeof (audio as any).fastSeek === "function") {
          (audio as any).fastSeek(details.seekTime);
        } else {
          audio.currentTime = details.seekTime;
        }
        updatePositionState(audio);
      });
    } catch {}
    try {
      ms.setActionHandler("seekbackward", (details: any) => {
        if (!audio) return;
        audio.currentTime = Math.max(0, audio.currentTime - (details.seekOffset || 10));
      });
      ms.setActionHandler("seekforward", (details: any) => {
        if (!audio) return;
        audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + (details.seekOffset || 10));
      });
    } catch {}
    mediaSessionHandlersBound = true;
  } catch (err) {
    console.warn("[Player] mediaSession handlers error:", err);
  }
}

async function requestWakeLock() {
  if (typeof navigator !== "undefined" && "wakeLock" in navigator) {
    try {
      wakeLock = await (navigator as any).wakeLock.request("screen");
      wakeLock.addEventListener("release", () => {
        wakeLock = null;
      });
    } catch (err) {
      console.warn("[Player] WakeLock error:", err);
    }
  }
}

function releaseWakeLock() {
  if (wakeLock) {
    wakeLock.release().then(() => {
      wakeLock = null;
    }).catch(() => {});
  }
}



function clearProgress() {
  if (progressInterval) {
    clearInterval(progressInterval);
    progressInterval = null;
  }
  if (stallTimer) {
    clearTimeout(stallTimer);
    stallTimer = null;
  }
}

function detachListeners(el: HTMLAudioElement) {
  el.onloadedmetadata = null;
  el.onended = null;
  el.onerror = null;
  el.onstalled = null;
  el.onwaiting = null;
  el.oncanplay = null;
}

function resetForNextTrack() {
  clearProgress();
  if (audio) {
    try {
      detachListeners(audio);
      audio.pause();
    } catch {}
  }
}

function destroyAudio() {
  clearProgress();
  if (audio) {
    try {
      detachListeners(audio);
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    } catch {}
    audio = null;
  }
  shouldResumePlayback = false;
  setPlaybackActive(false);
}

async function getStreamUrl(fileId: string): Promise<string> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Não autenticado");

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
  const apikey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

  const res = await fetch(`${supabaseUrl}/functions/v1/google-drive`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
      apikey,
    },
    body: JSON.stringify({ action: "stream-url", fileId }),
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    console.error("[Player:getStreamUrl] Error:", res.status, errorData);
    const err: any = new Error(errorData.error || "Falha ao obter áudio");
    err.code = errorData?.code;
    throw err;
  }

  const data = await res.json();
  if (!data?.url) throw new Error("Link de áudio não retornado");
  return data.url;
}

export type QueuePage = {
  page: number;
  load: (direction: 1 | -1, fromPage: number) => Promise<{ page: number; tracks: Musica[] } | null>;
};

async function advanceQueuePage(source: QueuePage, trackId: string, direction: 1 | -1, get: () => PlayerState) {
  try {
    const result = await source.load(direction, source.page);
    const state = get();
    if (state.currentTrack?.id !== trackId || state.queuePage !== source) return;
    if (result?.tracks.length) {
      const tracks = result.tracks;
      state.play(tracks[direction === 1 ? 0 : tracks.length - 1], tracks, { queuePage: { ...source, page: result.page } });
    } else {
      state.play(state.queue[direction === 1 ? 0 : state.queue.length - 1]);
    }
  } catch {
    toast.error("Não foi possível carregar a próxima página da fila.");
  }
}

interface PlayerState {
  currentTrack: Musica | null;
  queue: Musica[];
  queuePage?: QueuePage;
  isPlaying: boolean;
  volume: number;
  muted: boolean;
  progress: number;
  duration: number;
  currentTime: number;
  isLoading: boolean;
  recoveryStatus: "idle" | "reconnecting" | "failed";

  play: (track: Musica, queueContext?: Musica[], options?: { forceRefresh?: boolean; resumeAtSeconds?: number; queuePage?: QueuePage }) => void;
  recoverCurrentTrack: (reason: string) => void;
  pause: () => void;
  resume: () => void;
  next: () => void;
  previous: () => void;
  close: () => void;
  setQueue: (tracks: Musica[]) => void;
  addToQueue: (track: Musica) => void;
  removeFromQueue: (trackId: string) => void;
  playNext: (track: Musica) => void;
  clearQueue: () => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  setProgress: (p: number) => void;
  setDuration: (d: number) => void;
  seek: (percent: number) => void;
}

export const usePlayerStore = create<PlayerState>((set, get) => ({
  currentTrack: null,
  queue: [],
  isPlaying: false,
  volume: 75,
  muted: false,
  progress: 0,
  duration: 0,
  currentTime: 0,
  isLoading: false,
  recoveryStatus: "idle",

  play: async (track, queueContext, options) => {
    const { queue, volume, muted, currentTrack, isLoading } = get();
    const forceRefresh = options?.forceRefresh === true;
    const resumeAtSeconds = Math.max(0, options?.resumeAtSeconds || 0);

    // Anti double-tap: ignore repeated clicks while same track is loading
    if (!forceRefresh && isLoading && currentTrack?.id === track.id) {
      return;
    }

    // Same track already loaded → just restart instead of recreating audio
    if (!forceRefresh && !isLoading && currentTrack?.id === track.id && audio && !queueContext) {
      try {
        audio.currentTime = 0;
        await audio.play();
        set({ isPlaying: true, progress: 0, currentTime: 0 });
      } catch (err) {
        console.error("[Player] Restart error:", err);
      }
      return;
    }

    // Claim ownership of this play invocation
    const myToken = ++playToken;

    // Soft reset (keep the <audio> element alive to preserve user activation)
    resetForNextTrack();

    // If a new queue context is provided, update the queue
    if (queueContext && queueContext.length > 0) {
      set({ queue: queueContext, queuePage: options?.queuePage });
    } else {
      const exists = queue.find((t) => t.id === track.id);
      if (!exists) {
        set({ queue: [...queue, track] });
      }
    }

    if (!forceRefresh) retryCountByTrack.delete(track.id);
    set({
      currentTrack: track,
      isPlaying: false,
      progress: resumeAtSeconds > 0 ? get().progress : 0,
      currentTime: resumeAtSeconds,
      duration: resumeAtSeconds > 0 ? get().duration : 0,
      isLoading: true,
      recoveryStatus: forceRefresh ? "reconnecting" : "idle",
    });

    try {
      let src = track.file_url || "";
      if (src && !src.startsWith("http") && !src.startsWith("blob")) {
        src = await getStreamUrl(src);
      }

      // Aborted by a newer play() call → discard work
      if (myToken !== playToken) {
        return;
      }

      if (!src) {
        console.error("[Player] No audio source for track:", track.title);
        set({ isLoading: false });
        return;
      }

      const el = getAudio();
      detachListeners(el);
      try { el.pause(); } catch {}

      el.src = src;
      el.load();
      el.volume = muted ? 0 : volume / 100;

      el.onloadedmetadata = () => {
        if (myToken !== playToken) return;
        if (resumeAtSeconds > 0) {
          try { el.currentTime = Math.min(resumeAtSeconds, Math.max(0, (el.duration || resumeAtSeconds) - 0.25)); } catch {}
        }
        set({ duration: el.duration || 0, isLoading: false });
        updatePositionState(el);
      };
      el.onended = () => {
        if (myToken !== playToken) return;
        setMediaSessionPlaybackState("none");
        get().next();
      };
      el.onerror = (e) => {
        if (myToken !== playToken) return;
        console.error("[Player] Audio error:", e);
        
        // Se o erro for de decodificação ou rede em background, o blob pode ter expirado.
        // Tentamos tocar novamente o que forçará um novo fetch do stream.
        get().recoverCurrentTrack("audio-error");
      };

      const armStallRecovery = (reason: string) => {
        if (!shouldResumePlayback && !get().isPlaying) return;
        if (stallTimer) clearTimeout(stallTimer);
        stallTimer = setTimeout(() => {
          if (myToken !== playToken || el.paused || el.ended) return;
          get().recoverCurrentTrack(reason);
        }, STALL_TIMEOUT_MS);
      };
      el.onwaiting = () => armStallRecovery("waiting-timeout");
      el.onstalled = () => armStallRecovery("stalled-timeout");
      el.oncanplay = () => {
        if (stallTimer) clearTimeout(stallTimer);
        stallTimer = null;
      };

      el.onpause = () => {
        if (myToken !== playToken) return;
        // Only sync state if not caused by track change
        if (!el.ended && get().currentTrack?.id === track.id) {
          set({ isPlaying: false });
          setMediaSessionPlaybackState("paused");
          releaseWakeLock();
        }
      };
      el.onplay = () => {
        if (myToken !== playToken) return;
        set({ isPlaying: true });
        shouldResumePlayback = true;
        setPlaybackActive(true);
        setMediaSessionPlaybackState("playing");
        requestWakeLock();
      };


      // Bind Media Session BEFORE play() so the OS picks up the session
      bindMediaSessionHandlers({
        resume: () => get().resume(),
        pause: () => get().pause(),
        next: () => get().next(),
        previous: () => get().previous(),
      });
      setMediaSessionMetadata(track);

      await el.play();

      // Aborted while waiting for play() to start
      if (myToken !== playToken) {
        try { el.pause(); } catch {}
        return;
      }

      set({ isPlaying: true, isLoading: false, recoveryStatus: "idle" });
      shouldResumePlayback = true;
      setPlaybackActive(true);
      setMediaSessionPlaybackState("playing");
      updatePositionState(el);

      clearProgress();
      let lastPosSync = 0;
      let stablePlaybackConfirmed = false;
      progressInterval = setInterval(() => {
        if (myToken !== playToken) return;
        if (el && !el.paused) {
          const prog = el.duration ? (el.currentTime / el.duration) * 100 : 0;
          set({ progress: prog, currentTime: el.currentTime });
          if (!stablePlaybackConfirmed && el.currentTime >= resumeAtSeconds + 15) {
            stablePlaybackConfirmed = true;
            retryCountByTrack.delete(track.id);
          }
          const now = Date.now();
          if (now - lastPosSync > 1000) {
            lastPosSync = now;
            updatePositionState(el);
          }
        }
      }, 250);

    } catch (err: any) {
      if (myToken !== playToken) return;
      console.error("[Player] Play error:", err);
      if (err?.name === "NotAllowedError") {
        set({ isPlaying: false, isLoading: false, recoveryStatus: "idle" });
        shouldResumePlayback = false;
        setPlaybackActive(false);
        toast("Toque em ▶ para continuar a reprodução");
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("player:needs-gesture"));
        }
      } else if (forceRefresh) {
        get().recoverCurrentTrack("refresh-failed");
      } else {
        get().recoverCurrentTrack("play-failed");
      }
    }
  },

  recoverCurrentTrack: (reason) => {
    const state = get();
    const track = state.currentTrack;
    if (!track) return;
    const attempts = retryCountByTrack.get(track.id) || 0;
    if (attempts >= MAX_RECOVERY_ATTEMPTS) {
      set({ isPlaying: false, isLoading: false, recoveryStatus: "failed" });
      shouldResumePlayback = false;
      setPlaybackActive(false);
      setMediaSessionPlaybackState("paused");
      releaseWakeLock();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("player:recovery-failed", { detail: { trackId: track.id, reason, attempts } }));
      }
      return;
    }
    const resumeAtSeconds = audio?.currentTime || state.currentTime || 0;
    retryCountByTrack.set(track.id, attempts + 1);
    set({ recoveryStatus: "reconnecting", isLoading: true });
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("player:recovering", { detail: { trackId: track.id, reason, attempt: attempts + 1 } }));
    }
    const delay = Math.min(750 * 2 ** attempts, 4_000);
    window.setTimeout(() => {
      const latest = get();
      if (latest.currentTrack?.id !== track.id) return;
      latest.play(track, undefined, { forceRefresh: true, resumeAtSeconds });
    }, delay);
  },

  pause: () => {
    shouldResumePlayback = false;
    setPlaybackActive(false);
    audio?.pause();
    set({ isPlaying: false });
    setMediaSessionPlaybackState("paused");
    releaseWakeLock();
  },


  close: () => {
    destroyAudio();
    set({ currentTrack: null, isPlaying: false, progress: 0, duration: 0, currentTime: 0, isLoading: false, recoveryStatus: "idle" });
    releaseWakeLock();
    if (hasMediaSession()) {
      try {
        (navigator as any).mediaSession.metadata = null;
      } catch {}
      setMediaSessionPlaybackState("none");
    }
  },


  resume: () => {
    const state = get();
    if (state.recoveryStatus === "failed" && state.currentTrack) {
      retryCountByTrack.delete(state.currentTrack.id);
      state.play(state.currentTrack, undefined, {
        forceRefresh: true,
        resumeAtSeconds: state.currentTime,
      });
      return;
    }
    if (audio) {
      audio.play().then(() => {
        shouldResumePlayback = true;
        setPlaybackActive(true);
        set({ isPlaying: true });
        setMediaSessionPlaybackState("playing");
      }).catch(() => get().recoverCurrentTrack("resume-failed"));
    }
  },


  next: () => {
    const { queue, currentTrack, queuePage } = get();
    if (!currentTrack || queue.length === 0) return;
    const idx = queue.findIndex((t) => t.id === currentTrack.id);
    if (queuePage && idx === queue.length - 1) {
      void advanceQueuePage(queuePage, currentTrack.id, 1, get);
      return;
    }
    const nextTrack = queue[(idx + 1) % queue.length];
    get().play(nextTrack);
  },

  previous: () => {
    const { queue, currentTrack, queuePage } = get();
    if (!currentTrack || queue.length === 0) return;
    const idx = queue.findIndex((t) => t.id === currentTrack.id);
    if (queuePage && idx === 0) {
      void advanceQueuePage(queuePage, currentTrack.id, -1, get);
      return;
    }
    const prevTrack = queue[(idx - 1 + queue.length) % queue.length];
    get().play(prevTrack);
  },

  setQueue: (tracks) => set({ queue: tracks, queuePage: undefined }),
  addToQueue: (track) => {
    const { queue } = get();
    if (!queue.find((t) => t.id === track.id)) {
      set({ queue: [...queue, track] });
    }
  },

  removeFromQueue: (trackId) => {
    const { queue, currentTrack } = get();
    const newQueue = queue.filter((t) => t.id !== trackId);
    set({ queue: newQueue });

    if (currentTrack?.id === trackId) {
      if (newQueue.length > 0) {
        const idx = queue.findIndex(t => t.id === trackId);
        const nextTrack = newQueue[idx % newQueue.length];
        get().play(nextTrack);
      } else {
        get().close();
      }
    }
  },

  playNext: (track) => {
    const { queue, currentTrack } = get();
    const filteredQueue = queue.filter(t => t.id !== track.id);

    if (!currentTrack) {
      get().play(track);
      return;
    }

    const currentIndex = filteredQueue.findIndex(t => t.id === currentTrack.id);
    const newQueue = [...filteredQueue];
    newQueue.splice(currentIndex + 1, 0, track);

    set({ queue: newQueue });
    toast.success(`"${track.title}" será a próxima a tocar`);
  },

  clearQueue: () => {
    const { currentTrack } = get();
    set({ queue: currentTrack ? [currentTrack] : [], queuePage: undefined });
  },

  setVolume: (vol) => {
    if (audio) audio.volume = vol / 100;
    set({ volume: vol, muted: false });
  },

  toggleMute: () => {
    const { muted, volume } = get();
    if (audio) audio.volume = muted ? volume / 100 : 0;
    set({ muted: !muted });
  },

  setProgress: (p) => {
    get().seek(p);
  },

  seek: (percent) => {
    if (audio && audio.duration) {
      audio.currentTime = (percent / 100) * audio.duration;
      set({ progress: percent });
    }
  },

  setDuration: (d) => set({ duration: d }),
}));

// Resume playback silently when the tab returns to the foreground.
// Mobile browsers may pause background audio; on return, retry play()
// or reidratar (re-fetch blob) if the source was evicted.
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    const state = usePlayerStore.getState();
    if (shouldResumePlayback && audio && audio.paused) {
      console.log("[Player] Visibility change: retomando áudio em background...");
      audio.play().catch(err => {
        console.error("[Player] Falha ao retomar áudio:", err);
        // Se falhar drasticamente, tenta re-iniciar a track (novo stream)
        if (state.currentTrack) state.recoverCurrentTrack("visibility-resume-failed");
      });
      requestWakeLock();
    }
  });
}


