"use client";

import { useEffect, useState } from "react";

type Birthday = {
  name: string;
  dob?: string;
  post?: string;
  presentPosting?: string;
  linkno?: string;
  mobile?: string;
};

export default function BirthdayBanner() {
  const [birthdays, setBirthdays] = useState<Birthday[] | null>(null);

  useEffect(() => {
    let mounted = true;
    let timeoutId: number | null = null;
    let intervalId: number | null = null;

    const fetchNow = async () => {
      try {
        const res = await fetch("/api/rsacs/birthdays");
        if (!res.ok) return;
        const json = await res.json();
        if (!mounted) return;
        setBirthdays(json.birthdays ?? []);
      } catch {
        // silently ignore
      }
    };

    fetchNow();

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
      }, delay) as unknown as number;
    };

    schedule();

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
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

  if (!birthdays || birthdays.length === 0) return null;

  const text = birthdays.map((b) => `${b.name}${b.post ? ` (${b.post})` : ""}`).join("  •  ");

  // Determine animation duration based on text length (seconds)
  const durationSeconds = Math.max(12, Math.min(40, Math.round(text.length * 0.12)));
  // Small initial pause so the text is readable on load before scrolling
  const initialDelaySeconds = 1.5;

  return (
    <div className="w-full bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 border-b border-slate-200 dark:border-slate-700 py-2">
      <div className="max-w-7xl mx-auto px-3">
        <div
          className="relative overflow-hidden"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          <div
            className="inline-flex whitespace-nowrap"
            style={{
              display: "inline-flex",
              whiteSpace: "nowrap",
              gap: "2rem",
              animation: `marquee ${durationSeconds}s linear ${initialDelaySeconds}s infinite`,
            }}
          >
            <span className="text-sm">
              <strong className="font-semibold mr-2 text-slate-800 dark:text-slate-100">Birthdays Today:</strong>
              <span className="font-medium text-slate-800 dark:text-slate-100">{text}</span>
            </span>
            <span className="text-sm">
              <strong className="font-semibold mr-2 text-slate-800 dark:text-slate-100">Birthdays Today:</strong>
              <span className="font-medium text-slate-800 dark:text-slate-100">{text}</span>
            </span>
          </div>

          <style>{`
            @keyframes marquee {
              from { transform: translateX(0%); }
              to { transform: translateX(-50%); }
            }
          `}</style>
        </div>
      </div>
    </div>
  );
}
