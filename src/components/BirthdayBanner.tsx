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
      } catch (e) {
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

  return (
    <div className="w-full bg-amber-200 text-amber-900 border-b border-amber-300 py-2">
      <div className="max-w-7xl mx-auto px-3">
        <marquee className="text-sm font-semibold" scrollamount={6}>
          🎉 Happy Birthday: {text}
        </marquee>
      </div>
    </div>
  );
}
