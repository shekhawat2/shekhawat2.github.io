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
    (async () => {
      try {
        const res = await fetch("/api/rsacs/birthdays");
        if (!res.ok) return;
        const json = await res.json();
        if (!mounted) return;
        setBirthdays(json.birthdays ?? []);
      } catch (e) {
        // silently ignore
      }
    })();

    return () => {
      mounted = false;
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
