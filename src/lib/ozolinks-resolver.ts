import { kv } from "@vercel/kv";

const KNOWN_RELAY_ROOTS = [
  "https://blog.finzoox.com/",
  "https://ww2.dizztips.com/",
  "https://box.tech-news.app/",
  "https://web.sidexfee.com/",
] as const;

const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125 Safari/537.36";

const FETCH_TIMEOUT_MS = 15000; // 15s timeout per request
const TOKEN_CACHE_MAX_AGE_MS = 6 * 60 * 60 * 1000;
const TOKEN_CACHE_MAX_ITEMS = 200;
const MAX_REDIRECT_HOPS = 12;
const FINAL_RETRIES = 0;
const KV_CACHE_KEY = "ozolinks:token_cache";

type TokenCacheEntry = {
  final_url: string;
  previous_url?: string;
  ts: number;
};

type ResolverCache = {
  updated_at?: number;
  preferred_relay?: string;
  token_cache?: Record<string, TokenCacheEntry>;
};

type StepTimingRow = {
  step: string;
  seconds: number;
  [key: string]: unknown;
};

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
  relay_attempts?: Array<{
    relay: string;
    status: string;
    seconds: number;
  }>;
  step_timings?: StepTimingRow[];
};

export type ResolveManyOptions = {
  showPrevious?: boolean;
  timing?: boolean;
};

export type ResolveSuccess = {
  inputUrl: string;
  finalUrl: string;
  previousUrl?: string;
  explain?: Explain;
};

export type ResolveFailure = {
  inputUrl: string;
  error: string;
};

export type ResolveManyResult = {
  results: Array<ResolveSuccess | ResolveFailure>;
  totalTimeSeconds: number;
  failed: boolean;
};

let memoryCache: ResolverCache | null = null;
let cacheLoadPromise: Promise<ResolverCache> | null = null;
let kvAvailable = true;

// Test KV availability on first load
if (typeof process !== "undefined" && !process.env.KV_REST_API_URL) {
  kvAvailable = false;
}

function hasError(result: ResolveSuccess | ResolveFailure): result is ResolveFailure {
  return "error" in result;
}

function addStepTiming(explain: Explain | undefined, step: string, startedAt: number, details?: Record<string, unknown>) {
  if (!explain) return;
  const row: StepTimingRow = {
    step,
    seconds: Number(((performance.now() - startedAt) / 1000).toFixed(6)),
  };
  if (details) {
    Object.assign(row, details);
  }
  if (!explain.step_timings) {
    explain.step_timings = [];
  }
  explain.step_timings.push(row);
}

function extractId(inputUrl: string): string {
  const parsed = new URL(inputUrl);
  const id = parsed.searchParams.get("id")?.trim();
  if (!id) {
    throw new Error("No id parameter found in input URL");
  }
  return id;
}

function pruneTokenCache(cache: ResolverCache) {
  const tokenCache = cache.token_cache;
  if (!tokenCache || typeof tokenCache !== "object") {
    cache.token_cache = {};
    return;
  }

  const now = Date.now();
  const freshEntries = Object.entries(tokenCache)
    .filter(([, entry]) => {
      if (!entry || typeof entry !== "object") return false;
      if (typeof entry.ts !== "number") return false;
      if (typeof entry.final_url !== "string") return false;
      return now - entry.ts <= TOKEN_CACHE_MAX_AGE_MS;
    })
    .sort((a, b) => b[1].ts - a[1].ts)
    .slice(0, TOKEN_CACHE_MAX_ITEMS);

  cache.token_cache = Object.fromEntries(freshEntries);
}

function getTokenCachedResult(cache: ResolverCache, token: string): { finalUrl: string; previousUrl?: string } | null {
  const tokenCache = cache.token_cache;
  if (!tokenCache || typeof tokenCache !== "object") {
    return null;
  }

  const entry = tokenCache[token];
  if (!entry || typeof entry !== "object") {
    return null;
  }

  if (typeof entry.ts !== "number" || typeof entry.final_url !== "string") {
    return null;
  }

  if (Date.now() - entry.ts > TOKEN_CACHE_MAX_AGE_MS) {
    return null;
  }

  return {
    finalUrl: entry.final_url,
    previousUrl: typeof entry.previous_url === "string" ? entry.previous_url : undefined,
  };
}

function putTokenCachedResult(cache: ResolverCache, token: string, finalUrl: string, previousUrl?: string) {
  if (!cache.token_cache || typeof cache.token_cache !== "object") {
    cache.token_cache = {};
  }

  cache.token_cache[token] = {
    final_url: finalUrl,
    previous_url: previousUrl,
    ts: Date.now(),
  };

  pruneTokenCache(cache);
}

async function loadCache(): Promise<ResolverCache> {
  if (memoryCache) {
    return memoryCache;
  }

  if (!cacheLoadPromise) {
    cacheLoadPromise = (async () => {
      try {
        if (kvAvailable) {
          const kvData = await kv.get<Record<string, TokenCacheEntry>>(KV_CACHE_KEY);
          const tokenCache = kvData && typeof kvData === "object" ? kvData : {};
          memoryCache = {
            token_cache: tokenCache,
            updated_at: Date.now(),
          };
        } else {
          memoryCache = {};
        }
      } catch (err) {
        console.warn("Failed to load KV cache:", err);
        memoryCache = {};
      }

      if (memoryCache.token_cache) {
        pruneTokenCache(memoryCache);
      }
      return memoryCache;
    })();
  }

  return cacheLoadPromise;
}

async function saveCache(cache: ResolverCache) {
  if (!kvAvailable) {
    return; // Skip save if KV not available (e.g., localhost without KV configured)
  }

  try {
    cache.updated_at = Date.now();
    if (cache.token_cache && Object.keys(cache.token_cache).length > 0) {
      await kv.set(KV_CACHE_KEY, cache.token_cache, {
        ex: Math.floor(TOKEN_CACHE_MAX_AGE_MS / 1000),
      });
    }
  } catch (err) {
    console.warn("Failed to save to KV cache:", err);
    // Best-effort cache only.
  }
}

function decodeHtmlEntities(input: string): string {
  return input
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"')
    .replaceAll("&#x27;", "'")
    .replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&sol;", "/");
}

function decodeB64Maybe(input: string): string {
  const unescaped = decodeHtmlEntities(input).replaceAll("\\/", "/");
  const pad = (4 - (unescaped.length % 4)) % 4;
  const padded = `${unescaped}${"=".repeat(pad)}`;
  return Buffer.from(padded, "base64").toString("utf-8");
}

function extractEmbeddedLink(pageHtml: string): string | null {
  const primary = /"link"\s*:\s*"([^"]+)"/.exec(pageHtml);
  if (primary?.[1]) {
    return primary[1];
  }

  const blobs = pageHtml.match(/\{[\s\S]{0,4000}?\}/g) ?? [];
  for (const blob of blobs) {
    if (!blob.includes('"link"')) {
      continue;
    }

    try {
      const parsed = JSON.parse(blob) as { link?: unknown };
      if (typeof parsed.link === "string") {
        return parsed.link;
      }
    } catch {
      // Ignore malformed blobs.
    }
  }

  return null;
}

function gdflixEquivalent(url: string): string {
  const parsed = new URL(url);
  if (parsed.hostname === "new16.gdflix.net" && parsed.pathname.startsWith("/file/")) {
    return `https://gdflix.dev${parsed.pathname}`;
  }
  return url;
}

function toAbsoluteLocation(baseUrl: string, location: string): string {
  return new URL(location, baseUrl).toString();
}

async function followRedirects(
  startUrl: string,
  method: "HEAD" | "GET",
  explain: Explain | undefined,
  stepName: string,
  attempt: number,
) {
  let current = startUrl;
  let previous: string | undefined;

  for (let hop = 0; hop < MAX_REDIRECT_HOPS; hop += 1) {
    const stepStart = performance.now();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const response = await fetch(current, {
        method,
        redirect: "manual",
        headers: {
          "User-Agent": USER_AGENT,
        },
        cache: "no-store",
        signal: controller.signal,
      });

    addStepTiming(explain, stepName, stepStart, {
      candidate: current,
      attempt,
      status_code: response.status,
      hop,
    });

      const location = response.headers.get("location");
      const isRedirect = response.status >= 300 && response.status < 400 && Boolean(location);

      if (isRedirect && location) {
        previous = current;
        current = toAbsoluteLocation(current, location);
        if (method === "GET") {
          await response.body?.cancel();
        }
        continue;
      }

      if (method === "GET") {
        await response.body?.cancel();
      }

      return { finalUrl: current, previousUrl: previous, statusCode: response.status };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  throw new Error("Too many redirects");
}

async function extractDecodedLinkViaRelay(relayRoot: string, token: string, explain?: Explain): Promise<string | null> {
  const startedAt = performance.now();
  const relayUrl = `${relayRoot}?${new URLSearchParams({ id: token }).toString()}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(relayUrl, {
      method: "GET",
      headers: {
        "User-Agent": USER_AGENT,
      },
      cache: "no-store",
      signal: controller.signal,
    });

  addStepTiming(explain, "relay_fetch", startedAt, {
    relay: relayRoot,
    status_code: response.status,
  });

  if (response.status !== 200) {
    if (explain) {
      explain.relay_attempts ??= [];
      explain.relay_attempts.push({
        relay: relayRoot,
        status: `http_${response.status}`,
        seconds: Number(((performance.now() - startedAt) / 1000).toFixed(6)),
      });
    }
    return null;
  }

  const body = await response.text();
  const encodedLink = extractEmbeddedLink(body);
  addStepTiming(explain, "relay_extract_embedded_link", startedAt, {
    relay: relayRoot,
    found: Boolean(encodedLink),
  });

  if (!encodedLink) {
    if (explain) {
      explain.relay_attempts ??= [];
      explain.relay_attempts.push({
        relay: relayRoot,
        status: "no_embedded_link",
        seconds: Number(((performance.now() - startedAt) / 1000).toFixed(6)),
      });
    }
    return null;
  }

  const decodedLink = decodeB64Maybe(encodedLink);
  addStepTiming(explain, "relay_decode_link", startedAt, {
    relay: relayRoot,
  });

    if (!decodedLink.startsWith("http")) {
      if (explain) {
        explain.relay_attempts ??= [];
        explain.relay_attempts.push({
          relay: relayRoot,
          status: "invalid_decoded_link",
          seconds: Number(((performance.now() - startedAt) / 1000).toFixed(6)),
        });
      }
      return null;
    }

    if (explain) {
      explain.relay_attempts ??= [];
      explain.relay_attempts.push({
        relay: relayRoot,
        status: "decoded_link_ok",
        seconds: Number(((performance.now() - startedAt) / 1000).toFixed(6)),
      });
    }

    return decodedLink;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function resolveFromDecodedLink(decodedLink: string, explain?: Explain): Promise<{ finalUrl: string; previousUrl?: string }> {
  const startedAt = performance.now();
  const parsed = new URL(decodedLink);

  if (parsed.hostname === "gdflix.dev" && parsed.pathname.startsWith("/file/")) {
    if (explain) {
      explain.final_resolution = {
        method: "DIRECT_GDFLIX",
        candidate: decodedLink,
        attempt: 0,
        seconds: Number(((performance.now() - startedAt) / 1000).toFixed(6)),
      };
    }
    addStepTiming(explain, "final_direct_gdflix", startedAt, { candidate: decodedLink });
    return { finalUrl: decodedLink };
  }

  if (parsed.hostname === "fxlinks.rest" && parsed.pathname.startsWith("/elinks/")) {
    if (explain) {
      explain.final_resolution = {
        method: "DIRECT_FXLINKS",
        candidate: decodedLink,
        attempt: 0,
        seconds: Number(((performance.now() - startedAt) / 1000).toFixed(6)),
      };
    }
    addStepTiming(explain, "final_direct_fxlinks", startedAt, { candidate: decodedLink });
    return { finalUrl: decodedLink };
  }

  const candidateHost = parsed.hostname;
  if (candidateHost === "fastdlserver.life") {
    const quickStart = performance.now();
    try {
      const controller1 = new AbortController();
      const timeoutId1 = setTimeout(() => controller1.abort(), FETCH_TIMEOUT_MS);

      try {
        const hop1 = await fetch(decodedLink, {
          method: "GET",
          redirect: "manual",
          headers: {
            "User-Agent": USER_AGENT,
          },
          cache: "no-store",
          signal: controller1.signal,
        });

        const loc1Raw = hop1.headers.get("location");
        await hop1.body?.cancel();

        if (loc1Raw) {
          const loc1 = toAbsoluteLocation(decodedLink, loc1Raw);
          const parsedLoc1 = new URL(loc1);
          if (parsedLoc1.hostname === "gdflix.dev" && parsedLoc1.pathname.startsWith("/file/")) {
            if (explain) {
              explain.final_resolution = {
                method: "FAST_REDIRECT_GDFLIX",
                candidate: decodedLink,
                attempt: 0,
                seconds: Number(((performance.now() - quickStart) / 1000).toFixed(6)),
              };
            }
            addStepTiming(explain, "final_fast_redirect_gdflix", quickStart, {
              from: candidateHost,
              to: parsedLoc1.hostname,
            });
            return { finalUrl: loc1, previousUrl: decodedLink };
          }

          const controller2 = new AbortController();
          const timeoutId2 = setTimeout(() => controller2.abort(), FETCH_TIMEOUT_MS);

          try {
            const hop2 = await fetch(loc1, {
              method: "GET",
              redirect: "manual",
              headers: {
                "User-Agent": USER_AGENT,
              },
              cache: "no-store",
              signal: controller2.signal,
            });
            const loc2Raw = hop2.headers.get("location");
            await hop2.body?.cancel();
            if (loc2Raw) {
              let loc2 = toAbsoluteLocation(loc1, loc2Raw);
              const parsedLoc2 = new URL(loc2);
              if (parsedLoc2.hostname === "new16.gdflix.net" && parsedLoc2.pathname.startsWith("/file/")) {
                loc2 = `https://gdflix.dev${parsedLoc2.pathname}`;
              }
              if (explain) {
                explain.final_resolution = {
                  method: "FAST_REDIRECT_2HOP",
                  candidate: decodedLink,
                  attempt: 0,
                  seconds: Number(((performance.now() - quickStart) / 1000).toFixed(6)),
                };
              }
              addStepTiming(explain, "final_fast_redirect_2hop", quickStart, {
                hop1: loc1,
                hop2: loc2,
              });
              return { finalUrl: loc2, previousUrl: loc1 };
            }
          } finally {
            clearTimeout(timeoutId2);
          }
        }
      } finally {
        clearTimeout(timeoutId1);
      }
    } catch {
      // Fast path should not block generic fallback.
    }
  }

  let lastError: unknown;
  for (let attempt = 0; attempt <= FINAL_RETRIES; attempt += 1) {
    try {
      const headResult = await followRedirects(decodedLink, "HEAD", explain, "final_head", attempt);
      const finalUrl = gdflixEquivalent(headResult.finalUrl);
      const previousUrl = finalUrl === headResult.finalUrl ? headResult.previousUrl : headResult.previousUrl ?? decodedLink;
      if (explain) {
        explain.final_resolution = {
          method: "HEAD",
          candidate: decodedLink,
          attempt,
          seconds: Number(((performance.now() - startedAt) / 1000).toFixed(6)),
        };
      }
      return {
        finalUrl,
        previousUrl,
      };
    } catch (error) {
      lastError = error;
    }

    try {
      const getResult = await followRedirects(decodedLink, "GET", explain, "final_get_stream", attempt);
      const finalUrl = gdflixEquivalent(getResult.finalUrl);
      const previousUrl = finalUrl === getResult.finalUrl ? getResult.previousUrl : getResult.previousUrl ?? decodedLink;
      if (explain) {
        explain.final_resolution = {
          method: "GET_STREAM",
          candidate: decodedLink,
          attempt,
          seconds: Number(((performance.now() - startedAt) / 1000).toFixed(6)),
        };
      }
      return {
        finalUrl,
        previousUrl,
      };
    } catch (error) {
      lastError = error;
    }
  }

  if (lastError instanceof Error) {
    throw lastError;
  }
  throw new Error("Unable to resolve final URL from decoded link");
}

async function resolveFinalUrl(inputUrl: string, cache: ResolverCache, explain?: Explain): Promise<{ finalUrl: string; previousUrl?: string }> {
  const startedAt = performance.now();
  const token = extractId(inputUrl);

  const tokenHit = getTokenCachedResult(cache, token);
  addStepTiming(explain, "token_cache_lookup", startedAt, {
    hit: Boolean(tokenHit),
  });

  if (tokenHit) {
    if (explain) {
      explain.source = "token_cache";
      explain.resolve_seconds = Number(((performance.now() - startedAt) / 1000).toFixed(6));
    }
    return tokenHit;
  }

  const relayTasks = KNOWN_RELAY_ROOTS.map(async (relayRoot) => {
    const decodedLink = await extractDecodedLinkViaRelay(relayRoot, token, explain);
    if (!decodedLink) {
      throw new Error("No embedded link payload");
    }

    const { finalUrl, previousUrl } = await resolveFromDecodedLink(decodedLink, explain);
    return { relayRoot, finalUrl, previousUrl };
  });

  try {
    const winner = await Promise.any(relayTasks);
    cache.preferred_relay = winner.relayRoot;
    putTokenCachedResult(cache, token, winner.finalUrl, winner.previousUrl);
    if (explain) {
      explain.source = "relay_probe";
      explain.relay_used = winner.relayRoot;
      explain.resolve_seconds = Number(((performance.now() - startedAt) / 1000).toFixed(6));
    }
    addStepTiming(explain, "relay_probe_path", startedAt, {
      relay: winner.relayRoot,
      success: true,
    });
    return {
      finalUrl: winner.finalUrl,
      previousUrl: winner.previousUrl,
    };
  } catch {
    const settled = await Promise.allSettled(relayTasks);
    const errors = settled
      .map((entry, index) => {
        if (entry.status === "fulfilled") {
          return null;
        }
        addStepTiming(explain, "relay_probe_path", startedAt, {
          relay: KNOWN_RELAY_ROOTS[index],
          success: false,
          error: entry.reason instanceof Error ? entry.reason.message : String(entry.reason),
        });
        const reason = entry.reason instanceof Error ? entry.reason.message : String(entry.reason);
        return `${KNOWN_RELAY_ROOTS[index]}: ${reason}`;
      })
      .filter((value): value is string => Boolean(value));

    throw new Error(`Could not resolve final URL.\n${errors.join("\n") || "No relay produced an embedded link payload."}`);
  }
}

export async function resolveManyUrls(inputUrls: string[], options: ResolveManyOptions = {}): Promise<ResolveManyResult> {
  const overallStart = performance.now();
  const cache = await loadCache();
  pruneTokenCache(cache);

  const perRunTokenResults = new Map<string, { finalUrl: string; previousUrl?: string }>();
  const results: Array<ResolveSuccess | ResolveFailure> = [];

  for (const rawInput of inputUrls) {
    const inputUrl = rawInput.trim();
    if (!inputUrl) {
      continue;
    }

    try {
      const token = extractId(inputUrl);
      if (perRunTokenResults.has(token)) {
        const cached = perRunTokenResults.get(token)!;
        results.push({
          inputUrl,
          finalUrl: cached.finalUrl,
          previousUrl: options.showPrevious ? cached.previousUrl : undefined,
          explain: options.timing
            ? {
                source: "run_dedup",
                resolve_seconds: 0,
              }
            : undefined,
        });
        continue;
      }

      const explain = options.timing ? ({} as Explain) : undefined;
      const resolved = await resolveFinalUrl(inputUrl, cache, explain);
      perRunTokenResults.set(token, resolved);

      results.push({
        inputUrl,
        finalUrl: resolved.finalUrl,
        previousUrl: options.showPrevious ? resolved.previousUrl : undefined,
        explain,
      });
    } catch (error) {
      results.push({
        inputUrl,
        error: error instanceof Error ? error.message : "Unknown error",
      });
    }
  }

  await saveCache(cache);

  return {
    results,
    totalTimeSeconds: Number(((performance.now() - overallStart) / 1000).toFixed(3)),
    failed: results.some(hasError),
  };
}
