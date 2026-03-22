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
    <div className="flex-grow p-2">
      <h1 className="mb-6 text-center bg-gradient-to-r from-cyan-600 via-sky-500 to-blue-600 bg-clip-text text-3xl font-extrabold text-transparent dark:from-cyan-300 dark:via-sky-200 dark:to-blue-300 sm:text-4xl max-[1024px]:landscape:text-3xl">
        Link Bypass Resolver
      </h1>

      <section className="w-full rounded-2xl border border-cyan-200 bg-gradient-to-br from-cyan-50 via-white to-sky-50 p-5 shadow-lg shadow-cyan-100 dark:border-cyan-900/70 dark:from-cyan-950 dark:via-slate-950 dark:to-sky-950 dark:shadow-black/30 sm:p-6">
        <p className="mb-4 text-sm text-slate-700 dark:text-slate-300">
          Resolve final destination URLs from bypass links (check.ozolinks.rest, etc). Paste one or more input URLs to extract the final target.
        </p>

        <form className="space-y-4" onSubmit={handleSubmit}>
          <label className="block space-y-2">
            <span className="text-sm font-semibold text-cyan-800 dark:text-cyan-300">Input URLs (one per line)</span>
            <textarea
              rows={8}
              value={rawUrls}
              onChange={(event) => setRawUrls(event.target.value)}
              placeholder="https://check.ozolinks.rest/?id=..."
              className="w-full rounded-xl border border-cyan-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-cyan-500 dark:border-cyan-900/70 dark:bg-slate-900 dark:text-slate-100"
            />
          </label>

          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={showPrevious}
                onChange={(event) => setShowPrevious(event.target.checked)}
                className="h-4 w-4 rounded border-cyan-300 text-cyan-600 focus:ring-cyan-500"
              />
              Include previous redirect step
            </label>

            <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={timing}
                onChange={(event) => setTiming(event.target.checked)}
                className="h-4 w-4 rounded border-cyan-300 text-cyan-600 focus:ring-cyan-500"
              />
              Include timing debug info
            </label>

            <span className="rounded-md bg-cyan-100 px-2 py-1 text-xs font-semibold text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300">
              {urlCount} URL{urlCount === 1 ? "" : "s"}
            </span>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="rounded-md bg-cyan-600 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-70 dark:bg-cyan-500 dark:hover:bg-cyan-400"
          >
            {loading ? "Resolving..." : "Resolve Final URLs"}
          </button>
        </form>

        {apiError && (
          <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300">
            {apiError}
          </p>
        )}
      </section>

      {response && (
        <section className="mt-6 space-y-3">
          <div className="rounded-xl border border-slate-200 bg-white/80 p-3 text-sm text-slate-700 shadow-sm dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300">
            Total time: <strong>{response.totalTimeSeconds.toFixed(3)}s</strong>
            {response.failed ? " (some URLs failed)" : " (all URLs resolved)"}
          </div>

          {response.results.map((item, index) => (
            <article
              key={`${item.inputUrl}-${index}`}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <p className="mb-2 break-all text-xs text-slate-500 dark:text-slate-400">Input: {item.inputUrl}</p>

              {isFailure(item) ? (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300">
                  ERROR: {item.error}
                </p>
              ) : (
                <div className="space-y-2 text-sm text-slate-700 dark:text-slate-200">
                  <p className="break-all">
                    Final URL:{" "}
                    <a href={item.finalUrl} target="_blank" rel="noreferrer" className="font-semibold text-cyan-700 underline underline-offset-2 dark:text-cyan-300">
                      {item.finalUrl}
                    </a>
                  </p>

                  {showPrevious && (
                    <p className="break-all text-xs text-slate-600 dark:text-slate-300">Previous step URL: {item.previousUrl ?? "N/A"}</p>
                  )}

                  {timing && item.explain && (
                    <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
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
