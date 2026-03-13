"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import Logo from "./Logo";

const links = [
  { href: "/articles", label: "Articles" },
  { href: "/content", label: "Content" },
  { href: "/gdrive", label: "Gdrive" },
  { href: "/feedback", label: "Feedback" },
  { href: "/about", label: "About" },
];

export default function Navbar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  return (
    <nav className="relative w-full bg-white px-4 py-3 shadow-md dark:bg-black">
      <div className="flex items-center justify-between">
      <Link className="flex items-center gap-2.5 group" href="/">
        <Logo size={34} />
        <span className="text-xl font-bold tracking-tight">Anand</span>
      </Link>

      <button
        type="button"
        onClick={() => setMobileOpen((prev) => !prev)}
        className="rounded-md border border-slate-300 px-2 py-1 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200 md:hidden"
        aria-expanded={mobileOpen}
        aria-controls="mobile-nav-links"
        aria-label="Toggle navigation menu"
      >
        {mobileOpen ? "Close" : "Menu"}
      </button>

      <div className="hidden items-center gap-4 md:flex">
        {links.map(({ href, label }) => (
          <Link
            key={href}
            href={href}
            className="text-sm font-medium text-slate-700 hover:text-slate-900 dark:text-slate-200 dark:hover:text-white"
          >
            {label}
          </Link>
        ))}
      </div>
      </div>

      {mobileOpen && (
        <div
          id="mobile-nav-links"
          className="mt-3 space-y-1 rounded-lg border border-slate-200 bg-white p-2 shadow-sm dark:border-slate-800 dark:bg-slate-950 md:hidden"
        >
          {links.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className="block rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-900"
            >
              {label}
            </Link>
          ))}
        </div>
      )}
    </nav>
  );
}
