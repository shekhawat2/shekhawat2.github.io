"use client";

import { useRef, useEffect, useState } from "react";
import videojs from "video.js";
import "@videojs/http-streaming";
import "video.js/dist/video-js.css";

interface VideoPlayerProps {
  src: string;
  autoPlay?: boolean;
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

export default function VideoPlayer({ src, autoPlay = true }: VideoPlayerProps) {
  const videoNode = useRef<HTMLVideoElement | null>(null);
  const playerRef = useRef<ReturnType<typeof videojs> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!videoNode.current) return;

    // Initialize Video.js
    playerRef.current = videojs(videoNode.current, {
      controls: true,
      autoplay: autoPlay,
      preload: "auto",
      fluid: true,
      liveui: true,
      html5: {
        vhs: { withCredentials: false },
      },
    });

    // Load stream using type hints inferred from the URL.
    playerRef.current.src(getSources(src));
    playerRef.current.load();

    if (autoPlay) {
      void playerRef.current.play().catch(() => {
        // Browser may block autoplay with audio until user interaction.
      });
    }

    // Handle errors
    playerRef.current.on("error", () => {
      const details = playerRef.current?.error();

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

    playerRef.current.on("playing", () => {
      setError(null);
    });

    return () => {
      playerRef.current?.dispose();
    };
  }, [src, autoPlay]);

  return (
    <div className="relative w-full">
      <video
        ref={videoNode}
        className="video-js vjs-big-play-centered w-full"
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
