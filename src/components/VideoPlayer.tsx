"use client";

import { useRef, useEffect, useState } from "react";
import videojs from "video.js";
import "video.js/dist/video-js.css";

interface VideoPlayerProps {
  src: string;
}

export default function VideoPlayer({ src }: VideoPlayerProps) {
  const videoNode = useRef<HTMLVideoElement | null>(null);
  const playerRef = useRef<ReturnType<typeof videojs> | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!videoNode.current) return;

    // Initialize Video.js
    playerRef.current = videojs(videoNode.current, {
      controls: true,
      autoplay: false,
      preload: "auto",
      fluid: true,
      html5: { hls: { overrideNative: true } },
    });

    // Load HLS stream
    playerRef.current.src({ src, type: "application/x-mpegURL" });

    // Handle errors
    playerRef.current.on("error", () => {
      setError(true);
    });

    return () => {
      playerRef.current?.dispose();
    };
  }, [src]);

  return (
    <div className="relative w-full">
      <video
        ref={videoNode}
        className="video-js vjs-big-play-centered w-full"
      />
      {error && (
        <div className="absolute inset-0 flex items-center justify-center text-white text-center p-4 pointer-events-none">
          Live stream not supported in browser.<br />
          Playing fallback test stream.
        </div>
      )}
    </div>
  );
}
