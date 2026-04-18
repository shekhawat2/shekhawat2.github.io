"use client";

import { useRef, useEffect, useState } from "react";
import videojs from "video.js";
import "@videojs/http-streaming";
import "video.js/dist/video-js.css";

interface VideoPlayerProps {
  src: string;
  autoPlay?: boolean;
}

type VideoJsPlayer = NonNullable<ReturnType<typeof videojs>>;
type Teardown = () => void;

interface PictureInPictureWindowLike {
  width?: number;
  height?: number;
  addEventListener: (type: "resize", listener: () => void) => void;
  removeEventListener: (type: "resize", listener: () => void) => void;
}

interface EnterPictureInPictureEventLike extends Event {
  pictureInPictureWindow?: PictureInPictureWindowLike;
}

async function tryAutoPlayUnmuted(player: VideoJsPlayer | null): Promise<void> {
  if (!player) {
    return;
  }

  const setMuted = player.muted;
  const play = player.play;

  if (typeof setMuted !== "function" || typeof play !== "function") {
    return;
  }

  setMuted.call(player, false);

  try {
    const maybePromise = play.call(player);
    if (maybePromise && typeof (maybePromise as Promise<void>).then === "function") {
      await maybePromise;
    }
  } catch {
    // Browser autoplay policy may block playback without a direct user gesture.
  }
}

function getSources(streamUrl: string): Array<{ src: string; type?: string }> {
  try {
    const parsed =
      typeof window !== "undefined"
        ? new URL(streamUrl, window.location.origin)
        : new URL(streamUrl, "http://localhost");
    const { pathname } = parsed;
    const lowerPath = pathname.toLowerCase();

    // Local proxy URLs may not include an extension, so provide fallback type hints.
    if (lowerPath.startsWith("/api/player/stream/")) {
      return [
        { src: streamUrl, type: "application/x-mpegURL" },
        { src: streamUrl, type: "video/mp4" },
        { src: streamUrl },
      ];
    }

    if (lowerPath.endsWith(".m3u8")) {
      return [{ src: streamUrl, type: "application/x-mpegURL" }];
    }

    if (lowerPath.endsWith(".mpd")) {
      return [{ src: streamUrl, type: "application/dash+xml" }];
    }

    if (lowerPath.endsWith(".dash")) {
      return [
        { src: streamUrl, type: "video/mp4" },
        { src: streamUrl, type: "application/dash+xml" },
      ];
    }

    if (lowerPath.endsWith(".mp4")) {
      return [{ src: streamUrl, type: "video/mp4" }];
    }
  } catch {
    // Fall back to source sniffing when URL parsing fails.
  }

  return [{ src: streamUrl }];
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

function setupPictureInPictureSizing(mediaElement: HTMLVideoElement): Teardown {
  const trackedStyleProps = [
    "width",
    "height",
    "min-width",
    "min-height",
    "max-width",
    "max-height",
    "aspect-ratio",
    "object-fit",
    "object-position",
    "background-color",
    "display",
  ] as const;

  const originalStyles = trackedStyleProps.map((prop) => ({
    prop,
    value: mediaElement.style.getPropertyValue(prop),
    priority: mediaElement.style.getPropertyPriority(prop),
  }));
  const originalWidthAttr = mediaElement.width;
  const originalHeightAttr = mediaElement.height;

  let pipWindow: PictureInPictureWindowLike | null = null;

  const getPiPWindowSize = () => {
    if (!pipWindow) {
      return null;
    }

    const width = Number(pipWindow.width);
    const height = Number(pipWindow.height);
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      return null;
    }

    return {
      width: Math.round(width),
      height: Math.round(height),
    };
  };

  const applyPiPSizing = () => {
    // Android Chromium can keep the old render box after PiP window resize.
    // Lock to exact PiP-window pixels so browser compositor cannot keep stale bounds.
    const pipSize = getPiPWindowSize();
    const width = pipSize ? `${pipSize.width}px` : "100vw";
    const height = pipSize ? `${pipSize.height}px` : "100vh";

    mediaElement.style.setProperty("display", "block", "important");
    mediaElement.style.setProperty("width", width, "important");
    mediaElement.style.setProperty("height", height, "important");
    mediaElement.style.setProperty("min-width", width, "important");
    mediaElement.style.setProperty("min-height", height, "important");
    mediaElement.style.setProperty("max-width", width, "important");
    mediaElement.style.setProperty("max-height", height, "important");
    mediaElement.style.setProperty("aspect-ratio", "auto", "important");
    mediaElement.style.setProperty("object-fit", "fill", "important");
    mediaElement.style.setProperty("object-position", "center center", "important");
    mediaElement.style.setProperty("background-color", "#000", "important");

    if (pipSize) {
      mediaElement.width = pipSize.width;
      mediaElement.height = pipSize.height;
    }
  };

  const restoreStyles = () => {
    originalStyles.forEach(({ prop, value, priority }) => {
      if (!value) {
        mediaElement.style.removeProperty(prop);
        return;
      }

      mediaElement.style.setProperty(prop, value, priority);
    });
    mediaElement.width = originalWidthAttr;
    mediaElement.height = originalHeightAttr;
  };

  const handlePiPResize = () => {
    applyPiPSizing();
  };

  const handleEnterPictureInPicture = (event: Event) => {
    const pipEvent = event as EnterPictureInPictureEventLike;
    pipWindow = pipEvent.pictureInPictureWindow || null;
    applyPiPSizing();
    pipWindow?.addEventListener("resize", handlePiPResize);

    // Re-apply after enter/resize settle; some Android builds update PiP size asynchronously.
    window.requestAnimationFrame(() => {
      applyPiPSizing();
    });
    window.setTimeout(() => {
      applyPiPSizing();
    }, 80);
  };

  const handleLeavePictureInPicture = () => {
    pipWindow?.removeEventListener("resize", handlePiPResize);
    pipWindow = null;
    restoreStyles();
  };

  mediaElement.addEventListener("enterpictureinpicture", handleEnterPictureInPicture);
  mediaElement.addEventListener("leavepictureinpicture", handleLeavePictureInPicture);

  return () => {
    pipWindow?.removeEventListener("resize", handlePiPResize);
    mediaElement.removeEventListener("enterpictureinpicture", handleEnterPictureInPicture);
    mediaElement.removeEventListener("leavepictureinpicture", handleLeavePictureInPicture);
    restoreStyles();
  };
}

export default function VideoPlayer({ src, autoPlay = true }: VideoPlayerProps) {
  const videoNode = useRef<HTMLVideoElement | null>(null);
  const playerRef = useRef<VideoJsPlayer | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!videoNode.current) return;

    const mediaElement = videoNode.current;
    let resumeToLiveCleanup: Teardown | null = null;
    let pipSizingCleanup: Teardown | null = null;

    // Initialize Video.js
    const initializedPlayer = videojs(mediaElement, {
      controls: true,
      autoplay: autoPlay,
      preload: "auto",
      fluid: true,
      liveui: true,
      html5: {
        vhs: { withCredentials: false },
      },
    });

    if (!initializedPlayer) {
      setError("Unable to initialize player.");
      return;
    }

    resumeToLiveCleanup = setupResumeToLiveOnForeground(mediaElement);
    pipSizingCleanup = setupPictureInPictureSizing(mediaElement);

    playerRef.current = initializedPlayer;

    // Load stream using type hints inferred from the URL.
    initializedPlayer.src(getSources(src));
    initializedPlayer.load();

    if (autoPlay) {
      void tryAutoPlayUnmuted(initializedPlayer);
    }

    // Handle errors
    initializedPlayer.on("error", () => {
      const details = initializedPlayer.error();

      if (details?.code === 4 && src.startsWith("/api/player/stream/")) {
        setError(
          "Proxy stream is unavailable (often expired token). Paste a fresh auth token in Advanced Fields and apply.",
        );
        return;
      }

      if (details?.code === 4 && src.toLowerCase().includes(".mpd")) {
        setError(
          "DASH stream is not playable as-is. It may require DRM (Widevine) license configuration.",
        );
        return;
      }

      setError(details?.message || "Unable to play stream.");
    });

    initializedPlayer.on("playing", () => {
      setError(null);
    });

    return () => {
      pipSizingCleanup?.();
      resumeToLiveCleanup?.();
      initializedPlayer.dispose();
      playerRef.current = null;
    };
  }, [src, autoPlay]);

  return (
    <div className="relative w-full">
      <video
        ref={videoNode}
        className="video-js vjs-big-play-centered w-full pip-safe-video"
        autoPlay={autoPlay}
        playsInline
        crossOrigin="anonymous"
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
