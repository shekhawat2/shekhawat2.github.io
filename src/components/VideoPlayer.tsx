"use client";

import { useRef, useEffect, useState } from "react";
import Hls from "hls.js";

interface VideoPlayerProps {
  src: string;
  autoPlay?: boolean;
}

type Teardown = () => void;
type TimerHandle = number;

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
    const { pathname } = parsed;
    const lowerPath = pathname.toLowerCase();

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

    const upstreamUrl = parsed.searchParams.get("url")?.trim() || "";
    if (!upstreamUrl) {
      return "";
    }

    const upstreamPath = new URL(upstreamUrl, "https://player.local").pathname.toLowerCase();
    if (
      upstreamPath.endsWith(".m3u8") ||
      upstreamPath.endsWith(".m3u") ||
      upstreamPath.endsWith(".m38u")
    ) {
      return upstreamUrl;
    }

    return "";
  } catch {
    return "";
  }
}

function seekMediaElementToLiveEdge(mediaElement: HTMLVideoElement): void {
  const duration = mediaElement.duration;
  const isLikelyLive = duration === Number.POSITIVE_INFINITY;

  if (!isLikelyLive || mediaElement.seekable.length === 0) {
    return;
  }

  const liveEdge = mediaElement.seekable.end(mediaElement.seekable.length - 1);
  if (!Number.isFinite(liveEdge)) {
    return;
  }

  const targetTime = Math.max(0, liveEdge - 0.2);
  if (Math.abs(mediaElement.currentTime - targetTime) > 0.1) {
    mediaElement.currentTime = targetTime;
  }
}

function setupResumeToLiveOnForeground(mediaElement: HTMLVideoElement): Teardown {
  const seekToLive = () => {
    seekMediaElementToLiveEdge(mediaElement);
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
  const videoNode = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const [error, setError] = useState<string | null>(null);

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

    const isNativeHlsSupported = (): boolean => {
      if (typeof mediaElement.canPlayType !== "function") {
        return false;
      }

      return Boolean(
        mediaElement.canPlayType("application/vnd.apple.mpegurl") ||
        mediaElement.canPlayType("application/x-mpegURL"),
      );
    };

    const loadSource = (nextSourceUrl: string) => {
      activeSourceUrl = nextSourceUrl;
      clearVideoProbeTimer();
      setError(null);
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

    const scheduleVideoPresenceProbe = () => {
      if (!directHlsFallbackUrl || switchedToDirectFallback || !isLikelyHlsUrl(activeSourceUrl)) {
        return;
      }

      clearVideoProbeTimer();

      videoPresenceProbeTimer = window.setTimeout(() => {
        // Some proxy/HLS combinations can play audio while reporting no decoded video frames.
        const hasDecodedVideo = mediaElement.videoWidth > 0 && mediaElement.videoHeight > 0;
        if (!hasDecodedVideo) {
          const switched = switchToDirectHlsFallback();
          if (!switched) {
            setError("Stream is playing audio but video track did not initialize.");
          }
        }
      }, 2200);
    };

    const handlePlaying = () => {
      setError(null);
      scheduleVideoPresenceProbe();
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
      scheduleVideoPresenceProbe();
    };

    resumeToLiveCleanup = setupResumeToLiveOnForeground(mediaElement);
    mediaElement.addEventListener("playing", handlePlaying);
    mediaElement.addEventListener("error", handleError);
    mediaElement.addEventListener("loadedmetadata", handleLoadedMetadata);

    loadSource(src);

    return () => {
      clearVideoProbeTimer();
      mediaElement.removeEventListener("playing", handlePlaying);
      mediaElement.removeEventListener("error", handleError);
      mediaElement.removeEventListener("loadedmetadata", handleLoadedMetadata);
      resumeToLiveCleanup?.();
      teardownHls();
    };
  }, [src, autoPlay]);

  return (
    <div className="relative w-full aspect-video bg-black overflow-hidden rounded-md">
      <video
        ref={videoNode}
        className="w-full h-full pip-safe-video"
        controls
        autoPlay={autoPlay}
        playsInline
        crossOrigin="anonymous"
        preload="auto"
      />
      {error && (
        <div className="absolute inset-0 flex items-center justify-center text-white text-center p-4 pointer-events-none">
          Stream failed to play.<br />
          {error}
        </div>
      )}
    </div>
  );
}
