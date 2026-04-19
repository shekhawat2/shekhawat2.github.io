"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import Hls from "hls.js";

interface VideoPlayerProps {
  src: string;
  autoPlay?: boolean;
}

type Teardown = () => void;
type TimerHandle = number;

const SEEK_STEP_SHORT_SECONDS = 5;
const SEEK_STEP_LONG_SECONDS = 10;
const PLAYBACK_SPEED_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
const VIDEO_PRESENCE_PROBE_DELAY_MS = 2200;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function formatClock(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) {
    return "--:--";
  }

  const rounded = Math.floor(totalSeconds);
  const hours = Math.floor(rounded / 3600);
  const minutes = Math.floor((rounded % 3600) / 60);
  const seconds = rounded % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function isInputTargetElement(target: HTMLElement): boolean {
  const tagName = target.tagName.toLowerCase();
  return tagName === "input" || tagName === "select" || target.isContentEditable;
}

interface IconProps {
  className?: string;
}

function PlayIcon({ className = "h-[20px] w-[20px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M8 5v14l11-7z" />
    </svg>
  );
}

function PauseIcon({ className = "h-[20px] w-[20px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
    </svg>
  );
}

function SkipBackIcon({ className = "h-[20px] w-[20px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M6 6h2v12H6V6zm3.5 6L18 18V6l-8.5 6z" />
    </svg>
  );
}

function SkipForwardIcon({ className = "h-[20px] w-[20px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M16 6h2v12h-2V6zM6 18l8.5-6L6 6v12z" />
    </svg>
  );
}

function VolumeOnIcon({ className = "h-[20px] w-[20px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path d="M3 9v6h4l5 5V4L7 9H3z" fill="currentColor" />
      <path d="M14 7.77v8.46c1.73-.82 3-2.58 3-4.23s-1.27-3.41-3-4.23z" fill="currentColor" />
      <path
        d="M14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"
        fill="currentColor"
      />
    </svg>
  );
}

function VolumeOffIcon({ className = "h-[20px] w-[20px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path d="M3 9v6h4l5 5V4L7 9H3z" fill="currentColor" />
      <path
        d="m16 9 5 5m0-5-5 5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function PipIcon({ className = "h-[20px] w-[20px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path
        d="M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <rect x="12.5" y="11.5" width="6" height="4.5" rx="0.8" fill="currentColor" />
    </svg>
  );
}

function ExitPipIcon({ className = "h-[20px] w-[20px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path
        d="M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <rect x="12.2" y="11.3" width="6.3" height="4.9" rx="0.8" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="m13.8 12.8 3 3m0-3-3 3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function FullscreenIcon({ className = "h-[20px] w-[20px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M7 14H5v5h5v-2H7v-3zm0-4h2V7h3V5H5v5h2V7zm10 7h-3v2h5v-5h-2v3zm0-12h-3v2h3v3h2V5h-2z" />
    </svg>
  );
}

function ExitFullscreenIcon({ className = "h-[20px] w-[20px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z" />
    </svg>
  );
}

function LiveDotIcon({ className = "h-[20px] w-[20px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="1.6" opacity="0.7" />
      <circle cx="12" cy="12" r="4" fill="currentColor" />
    </svg>
  );
}

function MenuIcon({ className = "h-[20px] w-[20px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M12 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm0 6a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm0 6a2 2 0 1 0 0-4 2 2 0 0 0 0 4z" />
    </svg>
  );
}

function isMediaProxyUrl(streamUrl: string): boolean {
  try {
    const parsed = new URL(streamUrl, "https://player.local");
    return parsed.pathname.toLowerCase() === "/api/media";
  } catch {
    return false;
  }
}

function toMediaProxyUrl(streamUrl: string): string {
  return `/api/media?url=${encodeURIComponent(streamUrl)}`;
}

function buildProxyMediaFallbackUrl(streamUrl: string): string {
  const trimmedUrl = streamUrl.trim();
  if (!trimmedUrl || isLikelyHlsUrl(trimmedUrl) || isMediaProxyUrl(trimmedUrl)) {
    return "";
  }

  try {
    const parsed = new URL(trimmedUrl, "https://player.local");
    const isLocalPath = parsed.origin === "https://player.local";
    if (isLocalPath) {
      return "";
    }

    return toMediaProxyUrl(parsed.toString());
  } catch {
    return "";
  }
}

async function tryAutoPlayUnmuted(mediaElement: HTMLVideoElement | null): Promise<void> {
  if (!mediaElement) {
    return;
  }

  try {
    mediaElement.muted = false;
    const maybePromise = mediaElement.play();
    if (maybePromise && typeof (maybePromise as Promise<void>).then === "function") {
      await maybePromise;
    }
  } catch {
    // Browser autoplay policy may block playback without a direct user gesture.
  }
}

function isLikelyHlsUrl(streamUrl: string): boolean {
  try {
    const parsed = new URL(streamUrl, "https://player.local");
    const lowerPath = parsed.pathname.toLowerCase();

    if (lowerPath.startsWith("/api/player/stream/")) {
      return true;
    }

    if (lowerPath === "/api/media") {
      const upstreamUrl = parsed.searchParams.get("url")?.trim();
      if (upstreamUrl) {
        const upstreamPath = new URL(upstreamUrl, "https://player.local").pathname.toLowerCase();
        return (
          upstreamPath.endsWith(".m3u8") ||
          upstreamPath.endsWith(".m3u") ||
          upstreamPath.endsWith(".m38u")
        );
      }

      return false;
    }

    return (
      lowerPath.endsWith(".m3u8") ||
      lowerPath.endsWith(".m3u") ||
      lowerPath.endsWith(".m38u")
    );
  } catch {
    return /\.(?:m3u8|m3u|m38u)(\?|$)/i.test(streamUrl);
  }
}

function extractDirectHlsUrlFromMediaProxy(streamUrl: string): string {
  try {
    const parsed = new URL(streamUrl, "https://player.local");

    if (parsed.pathname.toLowerCase() !== "/api/media") {
      return "";
    }

    const upstreamUrl = parsed.searchParams.get("url")?.trim();
    if (!upstreamUrl || !isLikelyHlsUrl(upstreamUrl)) {
      return "";
    }

    return upstreamUrl;
  } catch {
    return "";
  }
}

function setupResumeToLiveOnForeground(mediaElement: HTMLVideoElement): Teardown {
  const seekToLive = () => {
    if (!Number.isFinite(mediaElement.duration) && mediaElement.seekable.length > 0) {
      const seekableEnd = mediaElement.seekable.end(mediaElement.seekable.length - 1);
      const seekableStart = mediaElement.seekable.start(0);
      if (Number.isFinite(seekableEnd)) {
        mediaElement.currentTime = Math.max(seekableStart, seekableEnd - 0.15);
      }
    }
  };

  const handleLeavePictureInPicture = () => {
    seekToLive();
  };

  const handleVisibilityChange = () => {
    if (document.visibilityState === "visible") {
      seekToLive();
    }
  };

  window.addEventListener("focus", seekToLive);
  window.addEventListener("pageshow", seekToLive);
  document.addEventListener("visibilitychange", handleVisibilityChange);
  mediaElement.addEventListener("leavepictureinpicture", handleLeavePictureInPicture);

  return () => {
    window.removeEventListener("focus", seekToLive);
    window.removeEventListener("pageshow", seekToLive);
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    mediaElement.removeEventListener("leavepictureinpicture", handleLeavePictureInPicture);
  };
}

export default function VideoPlayer({ src, autoPlay = true }: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const videoNode = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [seekWindowStart, setSeekWindowStart] = useState(0);
  const [seekWindowEnd, setSeekWindowEnd] = useState(0);
  const [bufferedTime, setBufferedTime] = useState(0);
  const [isPictureInPicture, setIsPictureInPicture] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isControlsMenuOpen, setIsControlsMenuOpen] = useState(false);
  const [isSystemDarkTheme, setIsSystemDarkTheme] = useState(true);

  const seekSpan = useMemo(
    () => Math.max(0, seekWindowEnd - seekWindowStart),
    [seekWindowEnd, seekWindowStart],
  );
  const canSeek = seekSpan > 0.25;

  const progressPercent = useMemo(() => {
    if (!canSeek) {
      return 0;
    }

    return clamp(((currentTime - seekWindowStart) / seekSpan) * 100, 0, 100);
  }, [canSeek, currentTime, seekWindowStart, seekSpan]);

  const bufferedPercent = useMemo(() => {
    if (!canSeek) {
      return 0;
    }

    return clamp(((bufferedTime - seekWindowStart) / seekSpan) * 100, 0, 100);
  }, [bufferedTime, canSeek, seekWindowStart, seekSpan]);

  const isLive = !Number.isFinite(duration) && seekWindowEnd > 0;
  const liveLagSeconds = Math.max(0, seekWindowEnd - currentTime);
  const isNearLiveEdge = liveLagSeconds < 2;
  const showJumpToLiveMenuAction = isLive && !isNearLiveEdge;
  const hasMenuActions = showJumpToLiveMenuAction;
  const currentTimeLabel = formatClock(currentTime);
  const durationLabel = Number.isFinite(duration)
    ? formatClock(duration)
    : formatClock(Math.max(0, seekWindowEnd - seekWindowStart));

  const seekTo = (targetTime: number) => {
    const mediaElement = videoNode.current;
    if (!mediaElement || !canSeek) {
      return;
    }

    const boundedTarget = clamp(targetTime, seekWindowStart, seekWindowEnd);
    mediaElement.currentTime = boundedTarget;
    setCurrentTime(boundedTarget);
  };

  const seekBySeconds = (deltaSeconds: number) => {
    const mediaElement = videoNode.current;
    if (!mediaElement || !canSeek) {
      return;
    }

    seekTo(mediaElement.currentTime + deltaSeconds);
  };

  const seekFromSlider = (sliderValue: number) => {
    if (!canSeek) {
      return;
    }

    const ratio = clamp(sliderValue, 0, 1000) / 1000;
    const target = seekWindowStart + ratio * seekSpan;
    seekTo(target);
  };

  const togglePlayPause = async () => {
    const mediaElement = videoNode.current;
    if (!mediaElement) {
      return;
    }

    try {
      if (mediaElement.paused) {
        await mediaElement.play();
      } else {
        mediaElement.pause();
      }
    } catch {
      setError("Unable to change playback state.");
    }
  };

  const toggleMute = () => {
    const mediaElement = videoNode.current;
    if (!mediaElement) {
      return;
    }

    mediaElement.muted = !mediaElement.muted;
    setIsMuted(mediaElement.muted);
    setVolume(mediaElement.muted ? 0 : mediaElement.volume);
  };

  const setVolumeFromSlider = (nextVolumePercent: number) => {
    const mediaElement = videoNode.current;
    if (!mediaElement) {
      return;
    }

    const nextVolume = clamp(nextVolumePercent / 100, 0, 1);
    mediaElement.volume = nextVolume;
    mediaElement.muted = nextVolume === 0;
    setVolume(nextVolume);
    setIsMuted(mediaElement.muted);
  };

  const setPlaybackSpeed = (nextRate: number) => {
    const mediaElement = videoNode.current;
    if (!mediaElement) {
      return;
    }

    const boundedRate = clamp(nextRate, 0.25, 4);
    mediaElement.playbackRate = boundedRate;
    setPlaybackRate(boundedRate);
  };

  const cyclePlaybackSpeed = () => {
    const currentIndex = PLAYBACK_SPEED_STEPS.findIndex((step) => Math.abs(step - playbackRate) < 0.001);
    const nextRate = PLAYBACK_SPEED_STEPS[
      (currentIndex + 1 + PLAYBACK_SPEED_STEPS.length) % PLAYBACK_SPEED_STEPS.length
    ] || 1;
    setPlaybackSpeed(nextRate);
  };

  const playbackRateLabel = `${String(playbackRate).replace(/\.0+$/, "")}x`;

  const goToLiveEdge = () => {
    if (!canSeek) {
      return;
    }

    seekTo(Math.max(seekWindowStart, seekWindowEnd - 0.2));
  };

  const togglePictureInPicture = async () => {
    const mediaElement = videoNode.current;
    if (!mediaElement || typeof document === "undefined") {
      return;
    }

    const mediaWithPiP = mediaElement as HTMLVideoElement & {
      requestPictureInPicture?: () => Promise<PictureInPictureWindow>;
      disablePictureInPicture?: boolean;
    };

    const docWithPiP = document as Document & {
      pictureInPictureEnabled?: boolean;
      pictureInPictureElement?: Element | null;
      exitPictureInPicture?: () => Promise<void>;
    };

    if (!docWithPiP.pictureInPictureEnabled || mediaWithPiP.disablePictureInPicture) {
      return;
    }

    try {
      if (docWithPiP.pictureInPictureElement) {
        await docWithPiP.exitPictureInPicture?.();
      } else {
        await mediaWithPiP.requestPictureInPicture?.();
      }
    } catch {
      // Ignore PiP toggle failure.
    }
  };

  const toggleFullscreen = async () => {
    const container = containerRef.current;
    if (!container || typeof document === "undefined") {
      return;
    }

    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        return;
      }

      await container.requestFullscreen();
    } catch {
      // Ignore fullscreen toggle failure.
    }
  };

  const handleKeyboardShortcuts = async (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (isInputTargetElement(target)) {
      return;
    }

    const key = event.key.toLowerCase();

    if (key === " " || key === "k") {
      event.preventDefault();
      await togglePlayPause();
      return;
    }

    if (key === "j") {
      event.preventDefault();
      seekBySeconds(-SEEK_STEP_LONG_SECONDS);
      return;
    }

    if (key === "l") {
      event.preventDefault();
      seekBySeconds(SEEK_STEP_LONG_SECONDS);
      return;
    }

    if (key === "arrowleft") {
      event.preventDefault();
      seekBySeconds(-SEEK_STEP_SHORT_SECONDS);
      return;
    }

    if (key === "arrowright") {
      event.preventDefault();
      seekBySeconds(SEEK_STEP_SHORT_SECONDS);
      return;
    }

    if (key === "m") {
      event.preventDefault();
      toggleMute();
      return;
    }

    if (key === "f") {
      event.preventDefault();
      await toggleFullscreen();
      return;
    }

    if (key === "p") {
      event.preventDefault();
      await togglePictureInPicture();
    }

    if (key === "escape") {
      setIsControlsMenuOpen(false);
    }
  };

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const syncTheme = () => {
      setIsSystemDarkTheme(mediaQuery.matches);
    };

    syncTheme();

    if (typeof mediaQuery.addEventListener === "function") {
      const handleChange = (event: MediaQueryListEvent) => {
        setIsSystemDarkTheme(event.matches);
      };

      mediaQuery.addEventListener("change", handleChange);
      return () => {
        mediaQuery.removeEventListener("change", handleChange);
      };
    }

    const legacyChangeHandler = () => {
      setIsSystemDarkTheme(mediaQuery.matches);
    };

    mediaQuery.addListener(legacyChangeHandler);
    return () => {
      mediaQuery.removeListener(legacyChangeHandler);
    };
  }, []);

  useEffect(() => {
    if (!isControlsMenuOpen || typeof document === "undefined") {
      return;
    }

    const handlePointerDown = (event: MouseEvent) => {
      const targetNode = event.target as Node;
      if (!menuRef.current?.contains(targetNode)) {
        setIsControlsMenuOpen(false);
      }
    };

    const handleEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsControlsMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isControlsMenuOpen]);

  useEffect(() => {
    if (!hasMenuActions && isControlsMenuOpen) {
      setIsControlsMenuOpen(false);
    }
  }, [hasMenuActions, isControlsMenuOpen]);

  useEffect(() => {
    if (!videoNode.current) return;

    const mediaElement = videoNode.current;
    const directHlsFallbackUrl = extractDirectHlsUrlFromMediaProxy(src);
    const proxyMediaFallbackUrl = buildProxyMediaFallbackUrl(src);
    let resumeToLiveCleanup: Teardown | null = null;
    let videoPresenceProbeTimer: TimerHandle | null = null;
    let switchedToDirectFallback = false;
    let switchedToProxyMediaFallback = false;
    let activeSourceUrl = src;

    const teardownHls = () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };

    const clearVideoProbeTimer = () => {
      if (videoPresenceProbeTimer !== null) {
        window.clearTimeout(videoPresenceProbeTimer);
        videoPresenceProbeTimer = null;
      }
    };

    const syncPlaybackSnapshot = () => {
      const nextCurrentTime = Number.isFinite(mediaElement.currentTime) ? mediaElement.currentTime : 0;
      const hasFiniteDuration = Number.isFinite(mediaElement.duration) && mediaElement.duration > 0;

      let nextSeekStart = 0;
      let nextSeekEnd = hasFiniteDuration ? mediaElement.duration : nextCurrentTime;

      if (mediaElement.seekable.length > 0) {
        try {
          nextSeekStart = mediaElement.seekable.start(0);
          nextSeekEnd = mediaElement.seekable.end(mediaElement.seekable.length - 1);
        } catch {
          nextSeekStart = 0;
        }
      }

      if (hasFiniteDuration) {
        nextSeekStart = 0;
        nextSeekEnd = mediaElement.duration;
      }

      let nextBufferedTime = nextCurrentTime;
      if (mediaElement.buffered.length > 0) {
        try {
          for (let index = 0; index < mediaElement.buffered.length; index += 1) {
            const start = mediaElement.buffered.start(index);
            const end = mediaElement.buffered.end(index);

            if (nextCurrentTime >= start - 0.25 && nextCurrentTime <= end + 0.25) {
              nextBufferedTime = end;
              break;
            }

            if (end > nextBufferedTime) {
              nextBufferedTime = end;
            }
          }
        } catch {
          nextBufferedTime = nextCurrentTime;
        }
      }

      setCurrentTime(nextCurrentTime);
      setDuration(hasFiniteDuration ? mediaElement.duration : Number.POSITIVE_INFINITY);
      setSeekWindowStart(nextSeekStart);
      setSeekWindowEnd(Math.max(nextSeekStart, nextSeekEnd));
      setBufferedTime(nextBufferedTime);
      setVolume(mediaElement.muted ? 0 : mediaElement.volume);
      setIsMuted(mediaElement.muted);
      setPlaybackRate(mediaElement.playbackRate || 1);
      setIsPlaying(!mediaElement.paused && !mediaElement.ended);
    };

    const isNativeHlsSupported = (): boolean => {
      if (typeof mediaElement.canPlayType !== "function") {
        return false;
      }

      return Boolean(
        mediaElement.canPlayType("application/vnd.apple.mpegurl") ||
          mediaElement.canPlayType("application/x-mpegURL"),
      );
    };

    const switchToDirectHlsFallback = (): boolean => {
      if (
        switchedToDirectFallback ||
        !directHlsFallbackUrl ||
        activeSourceUrl === directHlsFallbackUrl
      ) {
        return false;
      }

      switchedToDirectFallback = true;
      setError("Proxy playback looked audio-only. Retrying direct stream URL...");
      loadSource(directHlsFallbackUrl);

      return true;
    };

    const switchToProxyMediaFallback = (): boolean => {
      if (
        switchedToProxyMediaFallback ||
        !proxyMediaFallbackUrl ||
        activeSourceUrl === proxyMediaFallbackUrl
      ) {
        return false;
      }

      switchedToProxyMediaFallback = true;
      setError("Direct playback failed. Retrying via proxy...");
      loadSource(proxyMediaFallbackUrl);
      return true;
    };

    const loadSource = (nextSourceUrl: string) => {
      activeSourceUrl = nextSourceUrl;
      clearVideoProbeTimer();
      setError(null);
      setIsBuffering(true);
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      setSeekWindowStart(0);
      setSeekWindowEnd(0);
      setBufferedTime(0);
      teardownHls();

      mediaElement.pause();
      mediaElement.removeAttribute("src");
      mediaElement.load();

      if (isLikelyHlsUrl(nextSourceUrl)) {
        if (Hls.isSupported()) {
          const hls = new Hls({
            enableWorker: true,
            lowLatencyMode: true,
            backBufferLength: 90,
            maxBufferLength: 30,
            maxMaxBufferLength: 60,
          });

          hlsRef.current = hls;

          hls.on(Hls.Events.MEDIA_ATTACHED, () => {
            hls.loadSource(nextSourceUrl);
          });

          hls.on(Hls.Events.ERROR, (_event, data) => {
            if (!data.fatal) {
              return;
            }

            if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
              hls.recoverMediaError();
              return;
            }

            if (switchToDirectHlsFallback()) {
              return;
            }

            setError(`HLS playback error: ${data.details}`);
          });

          hls.attachMedia(mediaElement);
        } else if (isNativeHlsSupported()) {
          mediaElement.src = nextSourceUrl;
          mediaElement.load();
        } else {
          setError("HLS is not supported in this browser.");
          return;
        }
      } else {
        mediaElement.src = nextSourceUrl;
        mediaElement.load();
      }

      if (autoPlay) {
        void tryAutoPlayUnmuted(mediaElement);
      }
    };

    const scheduleVideoPresenceProbe = () => {
      if (!directHlsFallbackUrl || switchedToDirectFallback || !isLikelyHlsUrl(activeSourceUrl)) {
        return;
      }

      clearVideoProbeTimer();

      videoPresenceProbeTimer = window.setTimeout(() => {
        const hasDecodedVideo = mediaElement.videoWidth > 0 && mediaElement.videoHeight > 0;
        if (!hasDecodedVideo) {
          const switched = switchToDirectHlsFallback();
          if (!switched) {
            setError("Stream is playing audio but video track did not initialize.");
          }
        }
      }, VIDEO_PRESENCE_PROBE_DELAY_MS);
    };

    const handlePlay = () => {
      setIsPlaying(true);
      setIsBuffering(false);
      setError(null);
      syncPlaybackSnapshot();
      scheduleVideoPresenceProbe();
    };

    const handlePause = () => {
      setIsPlaying(false);
      syncPlaybackSnapshot();
    };

    const handleWaiting = () => {
      setIsBuffering(true);
    };

    const handleCanPlay = () => {
      setIsBuffering(false);
      syncPlaybackSnapshot();
    };

    const handleError = () => {
      if (switchToDirectHlsFallback()) {
        return;
      }

      if (switchToProxyMediaFallback()) {
        return;
      }

      setError("Unable to play stream.");
    };

    const handleLoadedMetadata = () => {
      syncPlaybackSnapshot();
      scheduleVideoPresenceProbe();
    };

    const handleTimeOrProgressUpdate = () => {
      syncPlaybackSnapshot();
    };

    const handleEnterPictureInPicture = () => {
      setIsPictureInPicture(true);
    };

    const handleLeavePictureInPicture = () => {
      setIsPictureInPicture(false);
    };

    const handleFullscreenChange = () => {
      const container = containerRef.current;
      if (!container || typeof document === "undefined") {
        setIsFullscreen(false);
        return;
      }

      setIsFullscreen(document.fullscreenElement === container);
    };

    resumeToLiveCleanup = setupResumeToLiveOnForeground(mediaElement);

    mediaElement.addEventListener("play", handlePlay);
    mediaElement.addEventListener("playing", handlePlay);
    mediaElement.addEventListener("pause", handlePause);
    mediaElement.addEventListener("waiting", handleWaiting);
    mediaElement.addEventListener("stalled", handleWaiting);
    mediaElement.addEventListener("canplay", handleCanPlay);
    mediaElement.addEventListener("canplaythrough", handleCanPlay);
    mediaElement.addEventListener("error", handleError);
    mediaElement.addEventListener("loadedmetadata", handleLoadedMetadata);
    mediaElement.addEventListener("timeupdate", handleTimeOrProgressUpdate);
    mediaElement.addEventListener("durationchange", handleTimeOrProgressUpdate);
    mediaElement.addEventListener("progress", handleTimeOrProgressUpdate);
    mediaElement.addEventListener("volumechange", handleTimeOrProgressUpdate);
    mediaElement.addEventListener("ratechange", handleTimeOrProgressUpdate);
    mediaElement.addEventListener("enterpictureinpicture", handleEnterPictureInPicture as EventListener);
    mediaElement.addEventListener("leavepictureinpicture", handleLeavePictureInPicture as EventListener);
    document.addEventListener("fullscreenchange", handleFullscreenChange);

    loadSource(src);

    return () => {
      clearVideoProbeTimer();
      mediaElement.removeEventListener("play", handlePlay);
      mediaElement.removeEventListener("playing", handlePlay);
      mediaElement.removeEventListener("pause", handlePause);
      mediaElement.removeEventListener("waiting", handleWaiting);
      mediaElement.removeEventListener("stalled", handleWaiting);
      mediaElement.removeEventListener("canplay", handleCanPlay);
      mediaElement.removeEventListener("canplaythrough", handleCanPlay);
      mediaElement.removeEventListener("error", handleError);
      mediaElement.removeEventListener("loadedmetadata", handleLoadedMetadata);
      mediaElement.removeEventListener("timeupdate", handleTimeOrProgressUpdate);
      mediaElement.removeEventListener("durationchange", handleTimeOrProgressUpdate);
      mediaElement.removeEventListener("progress", handleTimeOrProgressUpdate);
      mediaElement.removeEventListener("volumechange", handleTimeOrProgressUpdate);
      mediaElement.removeEventListener("ratechange", handleTimeOrProgressUpdate);
      mediaElement.removeEventListener(
        "enterpictureinpicture",
        handleEnterPictureInPicture as EventListener,
      );
      mediaElement.removeEventListener(
        "leavepictureinpicture",
        handleLeavePictureInPicture as EventListener,
      );
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      resumeToLiveCleanup?.();
      teardownHls();
    };
  }, [src, autoPlay]);

  const panelGradientClass = isSystemDarkTheme
    ? "bg-gradient-to-t from-black/84 via-black/46 to-transparent"
    : "bg-gradient-to-t from-white/90 via-white/56 to-transparent";
  const iconColorClass = isSystemDarkTheme ? "text-slate-100" : "text-slate-900";
  const iconButtonClass = `inline-flex h-9 w-9 items-center justify-center rounded-full ${iconColorClass} transition disabled:cursor-not-allowed disabled:opacity-45 ${
    isSystemDarkTheme ? "hover:bg-white/18 active:bg-white/24" : "hover:bg-slate-900/14 active:bg-slate-900/24"
  }`;
  const speedButtonClass = `inline-flex h-9 min-w-[52px] items-center justify-center rounded-full px-2 text-xs font-semibold ${iconColorClass} transition ${
    isSystemDarkTheme ? "hover:bg-white/18 active:bg-white/24" : "hover:bg-slate-900/14 active:bg-slate-900/24"
  }`;
  const timelineTrackClass = isSystemDarkTheme ? "bg-white/20" : "bg-slate-900/20";
  const timelineBufferedClass = isSystemDarkTheme ? "bg-white/35" : "bg-slate-900/35";
  const timelineProgressClass = isSystemDarkTheme ? "bg-sky-400" : "bg-blue-600";
  const timePillClass = isSystemDarkTheme
    ? "rounded-full bg-black/45 px-2 py-1 text-[10px] font-semibold tracking-wide text-slate-100"
    : "rounded-full bg-white/80 px-2 py-1 text-[10px] font-semibold tracking-wide text-slate-900";
  const volumeSliderClass = `h-1.5 w-16 cursor-pointer ${
    isSystemDarkTheme ? "accent-sky-300" : "accent-blue-600"
  }`;
  const menuPanelClass = isSystemDarkTheme
    ? "absolute bottom-10 right-0 z-20 w-52 rounded-xl border border-slate-600/70 bg-slate-900/95 p-2.5 shadow-xl"
    : "absolute bottom-10 right-0 z-20 w-52 rounded-xl border border-slate-300/80 bg-slate-50/95 p-2.5 shadow-xl";
  const menuHeadingClass = isSystemDarkTheme
    ? "mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-300"
    : "mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-600";
  const menuButtonClass = isSystemDarkTheme
    ? "w-full rounded-md px-2 py-1.5 text-left text-[11px] font-medium text-slate-100 transition hover:bg-white/12"
    : "w-full rounded-md px-2 py-1.5 text-left text-[11px] font-medium text-slate-900 transition hover:bg-slate-900/10";

  return (
    <div
      ref={containerRef}
      className="relative w-full aspect-video overflow-hidden rounded-md bg-black outline-none"
      tabIndex={0}
      onMouseDown={() => {
        containerRef.current?.focus();
      }}
      onKeyDown={(event) => {
        void handleKeyboardShortcuts(event);
      }}
      onDoubleClick={() => {
        void toggleFullscreen();
      }}
    >
      <video
        ref={videoNode}
        className="h-full w-full pip-safe-video"
        controls={false}
        autoPlay={autoPlay}
        playsInline
        crossOrigin="anonymous"
        preload="auto"
        onClick={() => {
          void togglePlayPause();
        }}
      />

      {isBuffering && !error && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div
            className={`h-10 w-10 animate-spin rounded-full border-2 ${
              isSystemDarkTheme ? "border-white/30 border-t-sky-300" : "border-slate-900/25 border-t-blue-600"
            }`}
          />
        </div>
      )}

      <div className="pointer-events-none absolute inset-0 flex flex-col justify-end">
        <div className={`pointer-events-auto px-2.5 pb-2 pt-2 ${panelGradientClass}`}>
          <div className={`relative h-1.5 overflow-hidden rounded ${timelineTrackClass}`}>
            <div
              className={`absolute inset-y-0 left-0 ${timelineBufferedClass}`}
              style={{ width: `${bufferedPercent}%` }}
            />
            <div
              className={`absolute inset-y-0 left-0 ${timelineProgressClass}`}
              style={{ width: `${progressPercent}%` }}
            />
            <input
              type="range"
              min={0}
              max={1000}
              step={1}
              value={Math.round(progressPercent * 10)}
              onChange={(event) => {
                seekFromSlider(Number(event.target.value));
              }}
              disabled={!canSeek}
              aria-label="Seek"
              className="absolute inset-0 h-3 w-full -translate-y-[25%] cursor-pointer opacity-0 disabled:cursor-not-allowed"
            />
          </div>

          <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <div className="flex items-center justify-start gap-1.5">
              <button
                type="button"
                onClick={() => {
                  void togglePlayPause();
                }}
                aria-label={isPlaying ? "Pause" : "Play"}
                title={isPlaying ? "Pause" : "Play"}
                className={iconButtonClass}
              >
                {isPlaying ? <PauseIcon /> : <PlayIcon />}
              </button>

              <button
                type="button"
                onClick={() => seekBySeconds(-SEEK_STEP_LONG_SECONDS)}
                disabled={!canSeek}
                aria-label="Back 10 seconds"
                title="Back 10 seconds"
                className={iconButtonClass}
              >
                <SkipBackIcon />
              </button>

              <button
                type="button"
                onClick={() => seekBySeconds(SEEK_STEP_LONG_SECONDS)}
                disabled={!canSeek}
                aria-label="Forward 10 seconds"
                title="Forward 10 seconds"
                className={iconButtonClass}
              >
                <SkipForwardIcon />
              </button>

              {isLive && (
                <button
                  type="button"
                  onClick={goToLiveEdge}
                  aria-label={isNearLiveEdge ? "At live edge" : "Go to live edge"}
                  title={isNearLiveEdge ? "At live edge" : "Go to live edge"}
                  className={`${iconButtonClass} ${
                    isNearLiveEdge
                      ? (isSystemDarkTheme ? "bg-red-500/28 text-red-100" : "bg-red-600/20 text-red-700")
                      : ""
                  }`}
                >
                  <LiveDotIcon className="h-[18px] w-[18px]" />
                </button>
              )}
            </div>

            <div className={timePillClass}>
              <span>{currentTimeLabel}</span>
              <span className={`mx-1 ${isSystemDarkTheme ? "text-slate-400" : "text-slate-600"}`}>/</span>
              <span>
                {isLive
                  ? isNearLiveEdge
                    ? "LIVE"
                    : `LIVE-${Math.round(liveLagSeconds)}s`
                  : durationLabel}
              </span>
            </div>

            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted || volume === 0 ? "Unmute" : "Mute"}
                title={isMuted || volume === 0 ? "Unmute" : "Mute"}
                className={iconButtonClass}
              >
                {isMuted || volume === 0 ? <VolumeOffIcon /> : <VolumeOnIcon />}
              </button>

              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={Math.round((isMuted ? 0 : volume) * 100)}
                onChange={(event) => {
                  setVolumeFromSlider(Number(event.target.value));
                }}
                aria-label="Volume"
                className={volumeSliderClass}
              />

              <button
                type="button"
                onClick={cyclePlaybackSpeed}
                aria-label={`Playback speed ${playbackRateLabel}. Click to cycle speed.`}
                title={`Speed ${playbackRateLabel}`}
                className={speedButtonClass}
              >
                {playbackRateLabel}
              </button>

              <button
                type="button"
                onClick={() => {
                  void togglePictureInPicture();
                }}
                aria-label={isPictureInPicture ? "Exit picture in picture" : "Picture in picture"}
                title={isPictureInPicture ? "Exit picture in picture" : "Picture in picture"}
                className={iconButtonClass}
              >
                {isPictureInPicture ? <ExitPipIcon /> : <PipIcon />}
              </button>

              <button
                type="button"
                onClick={() => {
                  void toggleFullscreen();
                }}
                aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
                title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
                className={iconButtonClass}
              >
                {isFullscreen ? <ExitFullscreenIcon /> : <FullscreenIcon />}
              </button>

              {hasMenuActions && (
                <div ref={menuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setIsControlsMenuOpen((current) => !current);
                    }}
                    aria-label="Open player menu"
                    title="Player menu"
                    aria-expanded={isControlsMenuOpen}
                    className={iconButtonClass}
                  >
                    <MenuIcon />
                  </button>

                  {isControlsMenuOpen && (
                    <div className={menuPanelClass}>
                      <p className={menuHeadingClass}>Playback Menu</p>
                      {showJumpToLiveMenuAction && (
                        <button
                          type="button"
                          className={menuButtonClass}
                          onClick={() => {
                            goToLiveEdge();
                            setIsControlsMenuOpen(false);
                          }}
                        >
                          Jump to live edge
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4 text-center text-white">
          Stream failed to play.
          <br />
          {error}
        </div>
      )}
    </div>
  );
}
