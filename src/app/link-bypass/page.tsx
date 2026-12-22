"use client";

import { FormEvent, useMemo, useState } from "react";

type Explain = {
  source?: string;
  relay_used?: string;
  resolve_seconds?: number;
  final_resolution?: {
    method: string;
    candidate: string;
    attempt: number;
    seconds: number;
  };
  step_timings?: Array<Record<string, unknown>>;
};

type ResolveSuccess = {
  inputUrl: string;
  finalUrl: string;
  previousUrl?: string;
  explain?: Explain;
};

type ResolveFailure = {
  inputUrl: string;
  error: string;
};

type ApiResponse = {
  results: Array<ResolveSuccess | ResolveFailure>;
  totalTimeSeconds: number;
  failed: boolean;
  error?: string;
};

function isFailure(item: ResolveSuccess | ResolveFailure): item is ResolveFailure {
  return "error" in item;
}

export default function LinkBypassResolverPage() {
  const [rawUrls, setRawUrls] = useState("");
  const [showPrevious, setShowPrevious] = useState(false);
  const [timing, setTiming] = useState(false);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState("");
  const [response, setResponse] = useState<ApiResponse | null>(null);

  const urlCount = useMemo(
    () =>
      rawUrls
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean).length,
    [rawUrls]
  );

  const cardStyle = {
    borderColor: 'color-mix(in srgb, var(--route-accent, var(--accent)) 24%, var(--line))',
    backgroundColor: 'var(--surface)',
  };

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setApiError("");
    setResponse(null);

    const urls = rawUrls
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    if (urls.length === 0) {
      setApiError("Please enter at least one check.ozolinks.rest URL.");
      setLoading(false);
      return;
    }

    try {
      const res = await fetch("/api/ozolinks/resolve", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          urls,
          showPrevious,
          timing,
        }),
        cache: "no-store",
      });

      const body = (await res.json()) as ApiResponse;
      if (!res.ok && !body.results) {
        setApiError(body.error ?? "Could not resolve URLs right now.");
        return;
      }
      setResponse(body);
    } catch {
      setApiError("Network error while resolving URLs.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="resource-page">
      <header className="resource-page-heading">
        <span className="eyebrow">TOOLS · LINK BYPASS RESOLVER</span>
        <h1>Link Bypass <em>resolver.</em></h1>
        <p>Resolve final destination URLs from bypass links. Paste one or more input URLs to extract the final target.</p>
      </header>

      <section className={`w-full rounded-2xl border p-3 sm:p-4`} style={cardStyle}>
        <p className="mb-4 text-sm text-slate-700 dark:text-slate-300">
          Resolve final destination URLs from bypass links (check.ozolinks.rest, etc). Paste one or more input URLs to extract the final target.
        </p>

        <form className="space-y-4" onSubmit={handleSubmit}>
          <label className="block space-y-2">
            <span className="text-sm font-semibold text-slate-800 dark:text-slate-300">Input URLs (one per line)</span>
            <textarea
              rows={8}
              value={rawUrls}
              onChange={(event) => setRawUrls(event.target.value)}
              placeholder="https://check.ozolinks.rest/?id=..."
              className="w-full rounded-lg border px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-2 focus-visible:ring-2"
              style={{
                borderColor: 'var(--line)',
                backgroundColor: 'var(--surface-raised)',
                color: 'var(--foreground)',
              }}
            />
          </label>

          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={showPrevious}
                onChange={(event) => setShowPrevious(event.target.checked)}
                className="h-4 w-4 rounded border"
              />
              Include previous redirect step
            </label>

            <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={timing}
                onChange={(event) => setTiming(event.target.checked)}
                className="h-4 w-4 rounded border"
              />
              Include timing debug info
            </label>

            <span className="rounded-md border px-2 py-1 text-xs font-semibold" style={{
              borderColor: 'color-mix(in srgb, var(--route-accent, var(--accent)) 40%, var(--line))',
              backgroundColor: 'color-mix(in srgb, var(--route-accent, var(--accent)) 8%, var(--surface))',
              color: 'var(--route-accent, var(--accent))',
            }}>
              {urlCount} URL{urlCount === 1 ? "" : "s"}
            </span>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="rounded-md px-4 py-2 text-sm font-semibold text-white transition hover:opacity-95 disabled:opacity-70 disabled:cursor-not-allowed"
            style={{ backgroundColor: 'var(--route-accent, var(--accent))' }}
          >
            {loading ? "Resolving..." : "Resolve Final URLs"}
          </button>
        </form>

        {apiError && (
          <p className="mt-4 rounded-lg border px-3 py-2 text-sm" style={{
            borderColor: '#c84646',
            backgroundColor: 'color-mix(in srgb, rgb(200 70 70) 8%, var(--surface))',
            color: '#c84646',
          }}>
            {apiError}
          </p>
        )}
      </section>

      {response && (
        <section className="mt-6 space-y-3">
          <div className="rounded-lg border px-3 py-2 text-sm" style={{
            borderColor: 'color-mix(in srgb, var(--route-accent, var(--accent)) 30%, var(--line))',
            backgroundColor: 'color-mix(in srgb, var(--route-accent, var(--accent)) 8%, var(--surface))',
            color: 'var(--foreground)',
          }}>
            Total time: <strong>{response.totalTimeSeconds.toFixed(3)}s</strong>
            {response.failed ? " (some URLs failed)" : " (all URLs resolved)"}
          </div>

          {response.results.map((item, index) => (
            <article
              key={`${item.inputUrl}-${index}`}
              className="rounded-lg border px-3 py-3 shadow-sm"
              style={{
                borderColor: 'color-mix(in srgb, var(--line) 70%, transparent)',
                backgroundColor: 'var(--surface-raised)',
              }}
            >
              <p className="mb-2 break-all text-xs text-slate-600 dark:text-slate-400">Input: {item.inputUrl}</p>

              {isFailure(item) ? (
                <p className="rounded-lg border px-3 py-2 text-sm" style={{
                  borderColor: '#c84646',
                  backgroundColor: 'color-mix(in srgb, rgb(200 70 70) 8%, var(--surface))',
                  color: '#c84646',
                }}>
                  ERROR: {item.error}
                </p>
              ) : (
                <div className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
                  <p className="break-all">
                    Final URL:{" "}
                    <a href={item.finalUrl} target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-2" style={{ color: 'var(--route-accent, var(--accent))' }}>
                      {item.finalUrl}
                    </a>
                  </p>

                  {showPrevious && (
                    <p className="break-all text-xs text-slate-600 dark:text-slate-400">Previous step URL: {item.previousUrl ?? "N/A"}</p>
                  )}

                  {timing && item.explain && (
                    <pre className="overflow-x-auto rounded-lg border px-3 py-3 text-xs" style={{
                      borderColor: 'color-mix(in srgb, var(--line) 70%, transparent)',
                      backgroundColor: 'var(--surface)',
                      color: 'var(--foreground)',
                    }}>
                      {JSON.stringify(item.explain, null, 2)}
                    </pre>
                  )}
                </div>
              )}
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
