"use client";

import { useEffect, useRef, useState } from "react";

interface ShakaPlayerProps {
  src: string;
  licenseServerUrl?: string;
  authCookie?: string;
  clearKeyId?: string;
  clearKey?: string;
  autoPlay?: boolean;
}

interface ShakaRequest {
  uris: string[];
  headers: Record<string, string>;
}

interface MinimalShakaPlayer {
  attach: (mediaElement: HTMLMediaElement) => Promise<void>;
  addEventListener: (type: "error", listener: (event: { detail?: ShakaErrorDetail }) => void) => void;
  configure: (config: unknown) => void;
  isLive?: () => boolean;
  seekRange?: () => { start: number; end: number };
  goToLive?: () => void;
  load: (manifestUri: string) => Promise<void>;
  destroy: () => Promise<void>;
  getNetworkingEngine: () => {
    registerRequestFilter: (callback: (_type: number, request: ShakaRequest) => void) => void;
  } | null;
}

interface MinimalShakaOverlay {
  configure: (config: unknown) => void;
  destroy: (forceDisconnect?: boolean) => Promise<unknown>;
  getControls?: () => MinimalShakaControls | null;
}

interface MinimalShakaControls {
  setEnabledNativeControls: (enabled: boolean) => void;
  setEnabledShakaControls: (enabled: boolean) => void;
}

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

interface ShakaErrorDetail {
  code?: number;
  message?: string;
}

interface MinimalShakaModule {
  polyfill: { installAll: () => void };
  Player: {
    isBrowserSupported: () => boolean;
    new (): MinimalShakaPlayer;
  };
  ui?: {
    Overlay: {
      new (
        player: MinimalShakaPlayer,
        videoContainer: HTMLElement,
        video: HTMLMediaElement,
        vrCanvas?: HTMLCanvasElement | null,
      ): MinimalShakaOverlay;
    };
  };
  net: {
    NetworkingEngine: {
      RequestType: {
        MANIFEST: number;
        SEGMENT: number;
      };
    };
  };
}

interface ShakaImportModule {
  default?: MinimalShakaModule;
  "module.exports"?: MinimalShakaModule;
}

const STARTUP_BANDWIDTH_ESTIMATE = 1_600_000;
const COMPACT_LAYOUT_BREAKPOINT = 760;

const CONTROL_PANEL_COMPACT = [
  "play_pause",
  "mute",
  "time_and_duration",
  "spacer",
  "overflow_menu",
  "fullscreen",
];

const CONTROL_PANEL_FULL = [
  "play_pause",
  "mute",
  "volume",
  "time_and_duration",
  "spacer",
  "overflow_menu",
  "quality",
  "fullscreen",
];

const OVERFLOW_MENU_COMPACT = ["quality", "captions", "language", "playback_rate", "picture_in_picture"];
const OVERFLOW_MENU_FULL = ["captions", "language", "playback_rate", "picture_in_picture"];

interface OverlayConfiguration {
  addSeekBar: boolean;
  controlPanelElements: string[];
  overflowMenuButtons: string[];
  documentPictureInPicture?: {
    enabled: boolean;
  };
}

function applyStartupPlayerConfiguration(player: MinimalShakaPlayer): void {
  // Startup profile: begin at a safer bitrate and smaller initial buffer,
  // then allow ABR to ramp up quickly as throughput is measured.
  player.configure({
    abr: {
      enabled: true,
      defaultBandwidthEstimate: STARTUP_BANDWIDTH_ESTIMATE,
      switchInterval: 4,
      bandwidthDowngradeTarget: 0.95,
      bandwidthUpgradeTarget: 0.85,
    },
    streaming: {
      lowLatencyMode: true,
      bufferingGoal: 8,
      rebufferingGoal: 1.2,
      bufferBehind: 20,
      segmentPrefetchLimit: 2,
      stallEnabled: true,
      stallThreshold: 1,
      retryParameters: {
        maxAttempts: 3,
        baseDelay: 250,
        backoffFactor: 2,
        fuzzFactor: 0.5,
        timeout: 12000,
      },
    },
  });
}

function createOverlayConfiguration(compactLayout: boolean): OverlayConfiguration {
  return {
    addSeekBar: true,
    controlPanelElements: compactLayout ? CONTROL_PANEL_COMPACT : CONTROL_PANEL_FULL,
    overflowMenuButtons: compactLayout ? OVERFLOW_MENU_COMPACT : OVERFLOW_MENU_FULL,
    // Native PiP is more stable on Android Chrome than Document PiP.
    documentPictureInPicture: {
      enabled: false,
    },
  };
}

function isCompactLayout(containerElement: HTMLElement): boolean {
  return containerElement.clientWidth < COMPACT_LAYOUT_BREAKPOINT;
}

function cleanupOverlayTimeArtifacts(containerElement: HTMLElement): void {
  const currentTimeElements = Array.from(containerElement.querySelectorAll<HTMLElement>(".shaka-current-time"));

  if (currentTimeElements.length > 1) {
    currentTimeElements.slice(0, -1).forEach((element) => {
      element.remove();
    });
  }

  // Shaka auto-injects ad-time widgets with time_and_duration. In this player,
  // they can overlap the live/current-time label, so remove them.
  const adInfoElements = Array.from(containerElement.querySelectorAll<HTMLElement>(".shaka-ad-info"));
  adInfoElements.forEach((element) => {
    element.remove();
  });
}

function attachAuthFiltersAndResolveStreamUrl(
  player: MinimalShakaPlayer,
  shaka: MinimalShakaModule,
  sourceUrl: string,
  rawAuthCookie?: string,
): string {
  const cookiePair = parseCookiePair(rawAuthCookie);
  if (!cookiePair) {
    return sourceUrl;
  }

  const networkingEngine = player.getNetworkingEngine();
  const manifestType = shaka.net.NetworkingEngine.RequestType.MANIFEST;
  const segmentType = shaka.net.NetworkingEngine.RequestType.SEGMENT;

  if (isLocalPlayerProxyUrl(sourceUrl)) {
    networkingEngine?.registerRequestFilter((type, request) => {
      if (type !== manifestType && type !== segmentType) {
        return;
      }

      request.headers["x-player-auth"] = `${cookiePair.name}=${cookiePair.value}`;
    });

    return sourceUrl;
  }

  const streamUrl = appendQueryIfMissing(sourceUrl, cookiePair.name, cookiePair.value);

  networkingEngine?.registerRequestFilter((type, request) => {
    if (type !== manifestType && type !== segmentType) {
      return;
    }

    request.uris = request.uris.map((uri) => appendQueryIfMissing(uri, cookiePair.name, cookiePair.value));
  });

  return streamUrl;
}

function applyDrmConfiguration(
  player: MinimalShakaPlayer,
  options: Pick<ShakaPlayerProps, "clearKeyId" | "clearKey" | "licenseServerUrl">,
): void {
  const normalizedClearKeyId = normalizeHex(options.clearKeyId);
  const normalizedClearKey = normalizeHex(options.clearKey);
  const normalizedLicenseServerUrl = options.licenseServerUrl?.trim();

  const drmConfig: {
    drm?: {
      clearKeys?: Record<string, string>;
      servers?: Record<string, string>;
    };
  } = {};

  if (normalizedClearKeyId && normalizedClearKey) {
    drmConfig.drm = {
      ...drmConfig.drm,
      clearKeys: {
        [normalizedClearKeyId]: normalizedClearKey,
      },
    };
  }

  if (normalizedLicenseServerUrl) {
    drmConfig.drm = {
      ...drmConfig.drm,
      servers: {
        "com.widevine.alpha": normalizedLicenseServerUrl,
      },
    };
  }

  if (drmConfig.drm) {
    player.configure(drmConfig);
  }
}

function setupOverlayResizeHandling(containerElement: HTMLElement, onLayoutChange: () => void): Teardown {
  if (typeof ResizeObserver !== "undefined") {
    const observer = new ResizeObserver(() => {
      onLayoutChange();
    });

    observer.observe(containerElement);

    return () => {
      observer.disconnect();
    };
  }

  const handleResize = () => {
    onLayoutChange();
  };

  window.addEventListener("resize", handleResize);

  return () => {
    window.removeEventListener("resize", handleResize);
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

function seekMediaElementToLiveEdge(player: MinimalShakaPlayer, mediaElement: HTMLVideoElement): void {
  const isLiveStream =
    (typeof player.isLive === "function" && player.isLive()) ||
    mediaElement.duration === Number.POSITIVE_INFINITY;

  if (!isLiveStream) {
    return;
  }

  if (typeof player.goToLive === "function") {
    player.goToLive();
    return;
  }

  let liveEdge = Number.NaN;

  if (typeof player.seekRange === "function") {
    const range = player.seekRange();
    if (range && Number.isFinite(range.end)) {
      liveEdge = range.end;
    }
  }

  if (!Number.isFinite(liveEdge) && mediaElement.seekable.length > 0) {
    liveEdge = mediaElement.seekable.end(mediaElement.seekable.length - 1);
  }

  if (!Number.isFinite(liveEdge)) {
    return;
  }

  const targetTime = Math.max(0, liveEdge - 0.2);
  if (Math.abs(mediaElement.currentTime - targetTime) > 0.1) {
    mediaElement.currentTime = targetTime;
  }
}

function setupResumeToLiveOnForeground(
  player: MinimalShakaPlayer,
  mediaElement: HTMLVideoElement,
): Teardown {
  const seekToLive = () => {
    seekMediaElementToLiveEdge(player, mediaElement);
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

function formatShakaError(detail?: ShakaErrorDetail): string {
  if (!detail) {
    return "Unable to play stream.";
  }

  if (detail.code === 6001 || detail.code === 6007) {
    return "DRM license request failed. Verify the Widevine license URL and token.";
  }

  if (detail.code === 6012 || detail.code === 6015 || detail.code === 6016) {
    return "Encrypted stream detected. Provide Widevine license URL or valid ClearKey KID/KEY.";
  }

  if (typeof detail.code === "number") {
    return `Playback failed (Shaka error ${detail.code}).`;
  }

  return "Unable to play stream. Check stream and DRM settings.";
}

function isLocalPlayerProxyUrl(rawUrl: string): boolean {
  return rawUrl.startsWith("/api/player/stream/");
}

function parseCookiePair(rawCookie?: string): { name: string; value: string } | null {
  if (!rawCookie) return null;

  const normalized = rawCookie.replace(/^cookie\s*:\s*/i, "").trim();
  if (!normalized) return null;

  const firstPair = normalized
    .split(";")
    .map((part) => part.trim())
    .find(Boolean);

  if (!firstPair) return null;

  const eqIndex = firstPair.indexOf("=");
  if (eqIndex <= 0 || eqIndex === firstPair.length - 1) return null;

  return {
    name: firstPair.slice(0, eqIndex).trim(),
    value: firstPair.slice(eqIndex + 1).trim(),
  };
}

function appendQueryIfMissing(urlString: string, name: string, value: string): string {
  if (urlString.includes(`${name}=`)) {
    return urlString;
  }

  const hashIndex = urlString.indexOf("#");
  const beforeHash = hashIndex >= 0 ? urlString.slice(0, hashIndex) : urlString;
  const hashPart = hashIndex >= 0 ? urlString.slice(hashIndex) : "";
  const separator = beforeHash.includes("?") ? "&" : "?";

  // Keep the original token text unencoded to avoid breaking signed URLs.
  return `${beforeHash}${separator}${name}=${value}${hashPart}`;
}

function normalizeHex(value?: string): string {
  if (!value) return "";
  return value.replace(/[^0-9a-fA-F]/g, "").toLowerCase();
}

function formatLoadError(caughtError: unknown): string {
  if (caughtError && typeof caughtError === "object") {
    const maybeDetail = caughtError as ShakaErrorDetail;
    if (typeof maybeDetail.code === "number") {
      return formatShakaError(maybeDetail);
    }
  }

  return "Unable to initialize DASH player.";
}

async function tryAutoPlayUnmuted(video: HTMLVideoElement): Promise<void> {
  video.muted = false;

  try {
    await video.play();
  } catch {
    // Browser autoplay policy may block playback without a direct user gesture.
  }
}

export default function ShakaPlayer({
  src,
  licenseServerUrl,
  authCookie,
  clearKeyId,
  clearKey,
  autoPlay = true,
}: ShakaPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const playerRef = useRef<MinimalShakaPlayer | null>(null);
  const overlayRef = useRef<MinimalShakaOverlay | null>(null);
  const resizeCleanupRef = useRef<Teardown | null>(null);
  const resumeToLiveCleanupRef = useRef<Teardown | null>(null);
  const pipSizingCleanupRef = useRef<Teardown | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const destroyInstances = async () => {
      if (resizeCleanupRef.current) {
        resizeCleanupRef.current();
        resizeCleanupRef.current = null;
      }

      if (resumeToLiveCleanupRef.current) {
        resumeToLiveCleanupRef.current();
        resumeToLiveCleanupRef.current = null;
      }

      if (pipSizingCleanupRef.current) {
        pipSizingCleanupRef.current();
        pipSizingCleanupRef.current = null;
      }

      if (overlayRef.current) {
        try {
          await overlayRef.current.destroy();
        } finally {
          overlayRef.current = null;
        }
      }

      if (!playerRef.current) return;

      try {
        await playerRef.current.destroy();
      } finally {
        playerRef.current = null;
      }
    };

    const initialize = async () => {
      if (!videoRef.current) return;

      setLoading(true);
      setError(null);

      await destroyInstances();

      try {
        const imported = (await import("shaka-player/dist/shaka-player.ui.js")) as unknown as ShakaImportModule;
        const shaka = imported.default || imported["module.exports"];

        if (!shaka?.Player || !shaka?.polyfill || !shaka?.ui?.Overlay) {
          throw new Error("Failed to load Shaka runtime module.");
        }

        shaka.polyfill.installAll();

        if (!shaka.Player.isBrowserSupported()) {
          setError("Browser does not support required media capabilities for DASH playback.");
          setLoading(false);
          return;
        }

        const mediaElement = videoRef.current;
        const containerElement = containerRef.current;

        if (!mediaElement || !containerElement) {
          setLoading(false);
          setError("Unable to initialize player element.");
          return;
        }

        const player = new shaka.Player();
        playerRef.current = player;
        applyStartupPlayerConfiguration(player);

        const overlay = new shaka.ui.Overlay(player, containerElement, mediaElement);
        overlayRef.current = overlay;

        mediaElement.controls = false;
        mediaElement.removeAttribute("controls");

        let lastCompactLayout: boolean | null = null;

        const configureOverlayControls = () => {
          const compactLayout = isCompactLayout(containerElement);

          if (lastCompactLayout === compactLayout) {
            return;
          }

          lastCompactLayout = compactLayout;
          overlay.configure(createOverlayConfiguration(compactLayout));
          window.requestAnimationFrame(() => cleanupOverlayTimeArtifacts(containerElement));
        };

        configureOverlayControls();
        resizeCleanupRef.current = setupOverlayResizeHandling(containerElement, configureOverlayControls);

        const controls = overlay.getControls?.();
        controls?.setEnabledNativeControls(false);
        controls?.setEnabledShakaControls(true);

        await player.attach(mediaElement);
        pipSizingCleanupRef.current = setupPictureInPictureSizing(mediaElement);

        const streamUrl = attachAuthFiltersAndResolveStreamUrl(player, shaka, src, authCookie);

        player.addEventListener("error", (event) => {
          if (!cancelled) {
            setError(formatShakaError(event.detail));
          }
        });

        applyDrmConfiguration(player, {
          clearKeyId,
          clearKey,
          licenseServerUrl,
        });

        await player.load(streamUrl);

        resumeToLiveCleanupRef.current = setupResumeToLiveOnForeground(player, mediaElement);

        cleanupOverlayTimeArtifacts(containerElement);

        if (autoPlay) {
          await tryAutoPlayUnmuted(mediaElement);
        }

        if (cancelled) {
          return;
        }

        setLoading(false);
        setError(null);
      } catch (caughtError) {
        if (cancelled) return;

        const message = formatLoadError(caughtError);

        setLoading(false);
        setError(message);
      }
    };

    void initialize();

    return () => {
      cancelled = true;
      void destroyInstances();
    };
  }, [src, licenseServerUrl, authCookie, clearKeyId, clearKey, autoPlay]);

  return (
    <div ref={containerRef} className="relative w-full bg-black rounded-lg overflow-hidden">
      <video
        ref={videoRef}
        className="w-full aspect-video block shaka-no-native-controls pip-safe-video"
        controls={false}
        preload="auto"
        playsInline
        autoPlay={autoPlay}
        crossOrigin="anonymous"
      />

      {loading && (
        <div className="absolute inset-0 flex items-center justify-center text-sm text-white/90 pointer-events-none">
          Loading stream...
        </div>
      )}

      {error && (
        <div className="absolute inset-0 flex items-center justify-center text-white text-center p-4 pointer-events-none">
          Stream failed to play.<br />
          {error}
        </div>
      )}
    </div>
  );
}
