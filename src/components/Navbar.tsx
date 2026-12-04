"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import Logo from "./Logo";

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
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [loading, setLoading] = useState(false);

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
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { cache: "no-store" });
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
    <nav className="relative w-full bg-white px-4 py-3 shadow-md dark:bg-black">
      <div className="flex items-center justify-between gap-3">
      <Link className="flex items-center gap-2.5 group" href="/">
        <Logo className="h-9 w-auto" />
        <span className="text-xl font-bold tracking-tight">Accountant</span>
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
          <div className="absolute left-0 right-0 top-full z-40 mt-1 max-h-96 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-950">
            {loading ? (
              <p className="px-3 py-2 text-xs text-slate-500 dark:text-slate-400">Searching...</p>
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
            <div className="mb-2 max-h-72 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-1 dark:border-slate-700">
              {loading ? (
                <p className="px-3 py-2 text-xs text-slate-500 dark:text-slate-400">Searching...</p>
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
