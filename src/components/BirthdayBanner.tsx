"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { buildRsacsWorkerApiUrl } from "@/lib/rsacs-client";

type Birthday = {
  name: string;
  dob?: string;
  post?: string;
  presentPosting?: string;
  linkno?: string;
  mobile?: string;
};

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function getIstDateKey(now = Date.now()): string {
  return new Date(now + IST_OFFSET_MS).toISOString().slice(0, 10);
}

function getMsUntilNextIstMidnight(now = Date.now()): number {
  const istNow = new Date(now + IST_OFFSET_MS);
  const nextMidnightUtcMs = Date.UTC(
    istNow.getUTCFullYear(),
    istNow.getUTCMonth(),
    istNow.getUTCDate() + 1,
    0,
    0,
    0,
    0
  ) - IST_OFFSET_MS;
  return Math.max(0, nextMidnightUtcMs - now);
}

async function fetchWorkerBirthdays(dateKey: string, signal?: AbortSignal): Promise<Birthday[]> {
  const response = await fetch(
    buildRsacsWorkerApiUrl("/api/rsacs/birthdays", new URLSearchParams({ date: dateKey })),
    {
      cache: "no-store",
      signal,
      headers: { Accept: "application/json" },
    }
  );

  if (!response.ok) {
    return [];
  }

  const data = (await response.json()) as { birthdays?: Birthday[] };
  return Array.isArray(data.birthdays) ? data.birthdays : [];
}

export default function BirthdayBanner() {
  const [birthdays, setBirthdays] = useState<Birthday[] | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const singleRef = useRef<HTMLDivElement | null>(null);

  const text = useMemo(
    () => (birthdays && birthdays.length > 0 ? birthdays.map((b) => `${b.name}${b.post ? ` (${b.post})` : ""}`).join("  •  ") : ""),
    [birthdays]
  );

  // Small initial pause so the text is readable on load before scrolling
  const initialDelaySeconds = 1.5;

  useEffect(() => {
    const abortController = new AbortController();
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const loadBirthdays = async () => {
      const dateKey = getIstDateKey();
      const nextBirthdays = await fetchWorkerBirthdays(dateKey, abortController.signal);
      if (!cancelled) {
        setBirthdays(nextBirthdays);
      }
    };

    void loadBirthdays();

    const scheduleMidnightRefresh = () => {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }

      timeoutId = setTimeout(() => {
        void loadBirthdays();
        scheduleMidnightRefresh();
      }, getMsUntilNextIstMidnight());
    };

    scheduleMidnightRefresh();

    return () => {
      cancelled = true;
      abortController.abort();
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    };
  }, []);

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
  if (birthdays === null || birthdays.length === 0) return null;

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
