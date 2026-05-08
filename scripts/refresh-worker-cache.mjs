#!/usr/bin/env node

/**
 * Refresh Cloudflare worker cache on-demand after base snapshot rebuild.
 * Call this after `npm run rebuild:rsacs-base-snapshot` to clear worker cache.
 */

const WORKER_BASE_URL = process.env.NEXT_PUBLIC_WORKER_BASE_URL || '';
const REFRESH_SECRET = process.env.RSACS_WORKER_REFRESH_SECRET || process.env.INTERNAL_REFRESH_SECRET || '';

if (!WORKER_BASE_URL || !REFRESH_SECRET) {
  console.log('[refresh-worker-cache] Skipping: NEXT_PUBLIC_WORKER_BASE_URL or RSACS_WORKER_REFRESH_SECRET not configured');
  process.exit(0);
}

const refreshUrl = `${WORKER_BASE_URL.replace(/\/+$/, '')}/internal/rsacs/refresh`;

console.log(`[refresh-worker-cache] Clearing Cloudflare worker cache via ${refreshUrl}...`);

fetch(refreshUrl, {
  method: 'POST',
  headers: {
    'x-rsacs-refresh-secret': REFRESH_SECRET,
    'Accept': 'application/json',
  },
  cache: 'no-store',
})
  .then((res) => {
    if (!res.ok) {
      throw new Error(`Worker returned ${res.status}`);
    }
    return res.json();
  })
  .then((data) => {
    console.log(`[refresh-worker-cache] ✓ Cache cleared:`, data);
    process.exit(0);
  })
  .catch((error) => {
    console.warn(`[refresh-worker-cache] ⚠ Warning: Failed to clear worker cache:`, error.message);
    // Don't fail the build - worker cache refresh is non-critical
    process.exit(0);
  });
