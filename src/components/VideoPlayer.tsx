"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import Hls from "hls.js";

interface VideoPlayerProps {
  src: string;
  autoPlay?: boolean;
}

type Teardown = () => void;
type TimerHandle = number;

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

interface IconProps {
  className?: string;
}

function PlayIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M8 5.5v13l10.5-6.5L8 5.5Z" />
    </svg>
  );
}

function PauseIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M7 5.5h4v13H7v-13Zm6 0h4v13h-4v-13Z" />
    </svg>
  );
}

function SkipBackIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M11.5 6 5 12l6.5 6V6Zm8 0-6.5 6 6.5 6V6Z" />
    </svg>
  );
}

function SkipForwardIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M12.5 6v12L19 12l-6.5-6ZM5 6v12l6.5-6L5 6Z" />
    </svg>
  );
}

function VolumeOnIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path d="M11 6.5 7.5 9.5H5v5h2.5L11 17.5v-11Z" fill="currentColor" />
      <path
        d="M15.5 10a3 3 0 0 1 0 4m2.5-6a6 6 0 0 1 0 8"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function VolumeOffIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path d="M11 6.5 7.5 9.5H5v5h2.5L11 17.5v-11Z" fill="currentColor" />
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

function PipIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <rect x="3.5" y="5" width="17" height="14" rx="1.8" fill="none" stroke="currentColor" strokeWidth="2" />
      <rect x="13" y="12" width="5" height="4" rx="0.8" fill="currentColor" />
    </svg>
  );
}

function ExitPipIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <rect x="3.5" y="5" width="17" height="14" rx="1.8" fill="none" stroke="currentColor" strokeWidth="2" />
      <rect x="12.5" y="11.5" width="5.5" height="4.8" rx="0.8" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="m13.7 12.8 3.1 3.1m0-3.1-3.1 3.1" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function FullscreenIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path d="M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function ExitFullscreenIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path d="M9 4.5V9H4.5M15 4.5V9h4.5M9 19.5V15H4.5M15 19.5V15h4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function LiveDotIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <circle cx="12" cy="12" r="4" fill="currentColor" />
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

  const handleKeyboardShortcuts = async (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const tagName = target.tagName.toLowerCase();
    if (tagName === "input" || tagName === "select" || target.isContentEditable) {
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
      seekBySeconds(-10);
      return;
    }

    if (key === "l") {
      event.preventDefault();
      seekBySeconds(10);
      return;
    }

    if (key === "arrowleft") {
      event.preventDefault();
      seekBySeconds(-5);
      return;
    }

    if (key === "arrowright") {
      event.preventDefault();
      seekBySeconds(5);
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
  };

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
      }, 2200);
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

  const iconButtonClass =
    "inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/30 bg-white/10 text-white transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40";
  const materialSelectStyle = {
    backgroundColor: "#263238",
    borderColor: "#64B5F6",
    color: "#E3F2FD",
  };
  const materialOptionStyle = {
    backgroundColor: "#102027",
    color: "#E3F2FD",
  };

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
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-white/30 border-t-sky-400" />
        </div>
      )}

      <div className="pointer-events-none absolute inset-0 flex flex-col justify-end">
        <div className="pointer-events-auto bg-gradient-to-t from-black/86 via-black/48 to-transparent px-2.5 pb-2 pt-2">
          <div className="relative h-1.5 overflow-hidden rounded bg-white/20">
            <div
              className="absolute inset-y-0 left-0 bg-white/35"
              style={{ width: `${bufferedPercent}%` }}
            />
            <div
              className="absolute inset-y-0 left-0 bg-sky-400"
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
                onClick={() => seekBySeconds(-10)}
                disabled={!canSeek}
                aria-label="Back 10 seconds"
                title="Back 10 seconds"
                className={iconButtonClass}
              >
                <SkipBackIcon />
              </button>

              <button
                type="button"
                onClick={() => seekBySeconds(10)}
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
                      ? "border-red-300/70 bg-red-500/25"
                      : "border-white/30 bg-white/10"
                  }`}
                >
                  <LiveDotIcon className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="rounded-md bg-black/35 px-2 py-1 text-[10px] font-semibold tracking-wide text-slate-200">
              <span>{currentTimeLabel}</span>
              <span className="mx-1 text-slate-400">/</span>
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
                className="h-1.5 w-16 cursor-pointer accent-[#64B5F6]"
              />

              <label className="sr-only" htmlFor="speed-select">Playback speed</label>
              <select
                id="speed-select"
                value={String(playbackRate)}
                onChange={(event) => {
                  setPlaybackSpeed(Number(event.target.value));
                }}
                className="h-8 min-w-[74px] rounded-md border px-2 text-[11px] font-semibold outline-none focus:ring-2 focus:ring-[#64B5F6]/60"
                style={materialSelectStyle}
              >
                <option value="0.5" style={materialOptionStyle}>0.5x</option>
                <option value="0.75" style={materialOptionStyle}>0.75x</option>
                <option value="1" style={materialOptionStyle}>1x</option>
                <option value="1.25" style={materialOptionStyle}>1.25x</option>
                <option value="1.5" style={materialOptionStyle}>1.5x</option>
                <option value="2" style={materialOptionStyle}>2x</option>
              </select>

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
