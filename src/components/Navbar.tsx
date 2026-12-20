"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import Logo from "./Logo";
import { useDarkMode } from "@/hooks/useDarkMode";

const links = [
  { href: "/articles", label: "Articles" },
  { href: "/content", label: "Content" },
  { href: "/gdrive", label: "Gdrive" },
  { href: "/feedback", label: "Feedback" },
  { href: "/about", label: "About" },
];

type SearchResult = {
  title: string;
  href: string;
  category: "Page" | "Article" | "Document";
  snippet: string;
};

export default function Navbar() {
  const pathname = usePathname();
  return <NavbarContent key={pathname} />;
}

function NavbarContent() {
  const router = useRouter();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const dark = useDarkMode();

  function toggleTheme() {
    const root = document.documentElement;
    const next = !root.classList.contains("dark");
    root.classList.add("theme-changing");
    root.classList.toggle("dark", next);
    window.setTimeout(() => root.classList.remove("theme-changing"), 260);
    try {
      localStorage.setItem("site-theme", next ? "dark" : "light");
    } catch {
      // The current tab still updates when storage is unavailable.
    }
  }

  const showSearchDropdown = useMemo(
    () => searchOpen && query.trim().length >= 2,
    [searchOpen, query]
  );

  const handleSearchInputChange = (value: string) => {
    setQuery(value);
    if (value.trim().length < 2) {
      setResults([]);
      setLoading(false);
    }
  };

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;

    let cancelled = false;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { cache: "no-store", signal: controller.signal });
        const data = (await res.json()) as { results?: SearchResult[] };
        if (!cancelled) {
          setResults(data.results ?? []);
        }
      } catch {
        if (!cancelled) {
          setResults([]);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }, 180);

    return () => {
      cancelled = true;
      controller.abort();
      clearTimeout(timer);
    };
  }, [query]);

  function openResult(href: string) {
    setSearchOpen(false);
    setMobileOpen(false);
    setQuery("");
    router.push(href);
  }

  return (
    <nav className="site-nav relative w-full px-4 py-3">
      <div className="site-nav-inner">
      <div className="flex items-center justify-between gap-3">
      <Link className="flex items-center gap-2.5 group" href="/">
        <Logo className="h-9 w-auto" />
        <span className="brand-name text-lg font-semibold tracking-tight">RajNiyam<span className="brand-kicker ml-2 hidden text-[10px] font-medium uppercase tracking-[.12em] sm:inline">Rajasthan accounts</span></span>
      </Link>

      <div className="relative hidden w-full max-w-md md:block">
        <input
          type="text"
          value={query}
          onFocus={() => setSearchOpen(true)}
          onChange={(e) => handleSearchInputChange(e.target.value)}
          placeholder="Search across website..."
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />

        {showSearchDropdown && (
          <div className="nav-search-results absolute left-0 right-0 top-full z-40 mt-1 max-h-96 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-950">
            {loading ? (
              <p className="search-status px-3 py-2 text-xs text-slate-500 dark:text-slate-400" role="status"><span className="search-pulse" aria-hidden="true" /> Searching…</p>
            ) : results.length === 0 ? (
              <p className="px-3 py-2 text-xs text-slate-500 dark:text-slate-400">No matches found.</p>
            ) : (
              results.map((result) => (
                <button
                  key={`${result.href}-${result.title}`}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => openResult(result.href)}
                  className="block w-full rounded-md px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-900"
                >
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{result.title}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{result.category} • {result.snippet}</p>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      <button type="button" onClick={toggleTheme} className="theme-toggle hidden h-9 w-9 items-center justify-center rounded-full border text-sm transition hover:-translate-y-0.5 md:flex" aria-label="Toggle color theme" title="Toggle color theme">
        <span className="theme-glyph" aria-hidden="true">{dark ? "☼" : "◐"}</span>
      </button>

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
            aria-current={pathname === href || (href !== "/" && pathname.startsWith(`${href}/`)) ? "page" : undefined}
            className="nav-link text-sm font-medium"
          >
            {label}
          </Link>
        ))}
      </div>
      </div>

      <div
        id="mobile-nav-links"
        aria-hidden={!mobileOpen}
        inert={!mobileOpen}
        className={`mobile-nav-panel md:hidden${mobileOpen ? " is-open" : ""}`}
      >
        <div className="mobile-nav-panel-inner mt-3 space-y-1 rounded-lg border border-slate-200 bg-white p-2 shadow-sm dark:border-slate-800 dark:bg-slate-950">
          <button type="button" onClick={toggleTheme} className="theme-toggle mb-2 flex min-h-10 w-full items-center justify-between rounded-md border px-3 text-sm" aria-label="Toggle color theme">Appearance <span className="theme-glyph" aria-hidden="true">{dark ? "☼ Light" : "◐ Dark"}</span></button>
          <div className="mb-2">
            <input
              type="text"
              value={query}
              onChange={(e) => handleSearchInputChange(e.target.value)}
              onFocus={() => setSearchOpen(true)}
              placeholder="Search across website..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          {showSearchDropdown && (
            <div className="nav-search-results mb-2 max-h-72 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-1 dark:border-slate-700">
              {loading ? (
                <p className="search-status px-3 py-2 text-xs text-slate-500 dark:text-slate-400" role="status"><span className="search-pulse" aria-hidden="true" /> Searching…</p>
              ) : results.length === 0 ? (
                <p className="px-3 py-2 text-xs text-slate-500 dark:text-slate-400">No matches found.</p>
              ) : (
                results.map((result) => (
                  <button
                    key={`${result.href}-${result.title}-mobile`}
                    type="button"
                    onClick={() => openResult(result.href)}
                    className="block w-full rounded-md px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-900"
                  >
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{result.title}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{result.category} • {result.snippet}</p>
                  </button>
                ))
              )}
            </div>
          )}

          {links.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              aria-current={pathname === href || (href !== "/" && pathname.startsWith(`${href}/`)) ? "page" : undefined}
              className="block rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-900"
            >
              {label}
            </Link>
          ))}
        </div>
      </div>
      </div>
    </nav>
  );
}
