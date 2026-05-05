"use client";

import { useEffect, useState, useRef, useLayoutEffect } from "react";

type Birthday = {
  name: string;
  dob?: string;
  post?: string;
  presentPosting?: string;
  linkno?: string;
  mobile?: string;
};

type BirthdayCache = {
  istDate: string;
  cachedAt: number;
  birthdays: Birthday[];
};

const BIRTHDAY_CACHE_KEY = "birthday-banner-cache-v1";
const BIRTHDAY_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

function getIstDateKey(now = Date.now()): string {
  const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
  return new Date(now + IST_OFFSET_MS).toISOString().slice(0, 10);
}

function readBirthdayCache(): BirthdayCache | null {
  try {
    const raw = window.localStorage.getItem(BIRTHDAY_CACHE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<BirthdayCache>;
    if (
      !parsed ||
      typeof parsed.istDate !== "string" ||
      typeof parsed.cachedAt !== "number" ||
      !Array.isArray(parsed.birthdays)
    ) {
      return null;
    }

    if (parsed.istDate !== getIstDateKey()) return null;
    if (Date.now() - parsed.cachedAt > BIRTHDAY_CACHE_TTL_MS) return null;

    return {
      istDate: parsed.istDate,
      cachedAt: parsed.cachedAt,
      birthdays: parsed.birthdays as Birthday[],
    };
  } catch {
    return null;
  }
}

function writeBirthdayCache(birthdays: Birthday[]) {
  try {
    const payload: BirthdayCache = {
      istDate: getIstDateKey(),
      cachedAt: Date.now(),
      birthdays,
    };
    window.localStorage.setItem(BIRTHDAY_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage failures
  }
}

export default function BirthdayBanner() {
  const [birthdays, setBirthdays] = useState<Birthday[] | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const singleRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let mounted = true;
    let timeoutId: number | NodeJS.Timeout | null = null;
    let intervalId: number | NodeJS.Timeout | null = null;

    const fetchNow = async () => {
      try {
        const workerUrl = (process.env.NEXT_PUBLIC_GDRIVE_WORKER_URL || "").trim();
        const primaryUrl = workerUrl ? `${workerUrl}/api/rsacs/birthdays` : "/api/rsacs/birthdays";
        
        let res = await fetch(primaryUrl, { cache: "force-cache" });
        if (!res.ok && workerUrl) {
          res = await fetch("/api/rsacs/birthdays");
        }
        
        if (!res.ok) return;
        const json = await res.json();
        if (!mounted) return;
        const nextBirthdays = json.birthdays ?? [];
        setBirthdays(nextBirthdays);
        writeBirthdayCache(nextBirthdays);
      } catch {
        // silently ignore
      }
    };

    const cached = readBirthdayCache();
    if (cached) {
      setBirthdays(cached.birthdays);
    } else {
      fetchNow();
    }

    // Calculate milliseconds until next IST midnight
    const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
    const msUntilNextISTMidnight = () => {
      const now = Date.now();
      const nowIST = new Date(now + IST_OFFSET_MS);
      const year = nowIST.getFullYear();
      const month = nowIST.getMonth();
      const date = nowIST.getDate();
      const nextISTMidnightUTCms = Date.UTC(year, month, date + 1, 0, 0, 0) - IST_OFFSET_MS;
      let delay = nextISTMidnightUTCms - now;
      if (delay < 0) delay = 0;
      return delay;
    };

    const schedule = () => {
      const delay = msUntilNextISTMidnight();
      timeoutId = window.setTimeout(() => {
        fetchNow();
        intervalId = window.setInterval(fetchNow, 24 * 60 * 60 * 1000);
      }, delay);
    };

    schedule();

    const onVisibility = () => {
      if (document.visibilityState === "visible" && !readBirthdayCache()) {
        fetchNow();
      }
    };

    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      mounted = false;
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      if (intervalId !== null) window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  // Prepare display text early so hooks below can reference it unconditionally
  const text = birthdays && birthdays.length > 0 ? birthdays.map((b) => `${b.name}${b.post ? ` (${b.post})` : ""}`).join("  •  ") : "";

  // Small initial pause so the text is readable on load before scrolling
  const initialDelaySeconds = 1.5;

  // Compute and apply a seamless marquee animation using the measured width
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    const single = singleRef.current;
    const container = containerRef.current;
    if (!scroller || !single || !container) return;

    // Reset animation
    scroller.style.animation = "none";

    const singleWidth = single.offsetWidth;
    const containerWidth = container.offsetWidth;

    if (singleWidth <= containerWidth) {
      // Content fits: no animation
      scroller.style.setProperty("--marquee-distance", "0px");
      scroller.style.animation = "none";
      scroller.style.transform = "translateX(0)";
      return;
    }

    const speed = 90; // px per second
    let duration = singleWidth / speed;
    if (duration < 12) duration = 12;
    if (duration > 60) duration = 60;

    scroller.style.setProperty("--marquee-distance", `${singleWidth}px`);
    scroller.style.animation = `marquee ${duration}s linear ${initialDelaySeconds}s infinite`;

    return () => {
      scroller.style.animation = "none";
    };
  }, [text]);

  // If no birthdays, render nothing
  if (!birthdays || birthdays.length === 0) return null;

  return (
    <div className="w-full py-2">
      <div className="max-w-7xl mx-auto px-3">
        <div className="rounded-md border px-3 py-2 bg-amber-50/60 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200">
          <div
            className="relative overflow-hidden"
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            <div ref={containerRef} className="w-full" style={{ overflow: "hidden" }}>
              <div
                ref={scrollerRef}
                className="inline-flex items-center"
                style={{ display: "inline-flex", whiteSpace: "nowrap", animationFillMode: "forwards" }}
              >
                <div ref={singleRef} className="text-sm" style={{ paddingRight: "2rem", display: "inline-block" }}>
                  <strong className="font-semibold mr-2 text-amber-900 dark:text-amber-200">Birthdays Today:</strong>
                  <span className="font-medium text-amber-900 dark:text-amber-200">{text}</span>
                </div>
                <div className="text-sm" style={{ paddingRight: "2rem", display: "inline-block" }}>
                  <strong className="font-semibold mr-2 text-amber-900 dark:text-amber-200">Birthdays Today:</strong>
                  <span className="font-medium text-amber-900 dark:text-amber-200">{text}</span>
                </div>
              </div>
            </div>

            <style>{`
              @keyframes marquee {
                from { transform: translateX(0); }
                to { transform: translateX(calc(-1 * var(--marquee-distance))); }
              }
              @media (prefers-reduced-motion: reduce) {
                .inline-flex { animation: none !important; }
              }
            `}</style>
          </div>
        </div>
      </div>
    </div>
  );
}
