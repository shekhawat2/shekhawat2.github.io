# RSACS Rows Worker

Cloudflare Worker to serve `GET /api/rsacs/rows` for SAS list search/pagination.

This worker executes the same filtering model as the Next.js route and returns the same JSON shape expected by the UI:

- `name`
- `headers`
- `rows`
- `totalRows`
- `matchedRows`
- `counts` (`aao1`, `aao2`, `jra`)

## 1) Configure snapshot source

Set `RSACS_BASE_SNAPSHOT_URL` and either `RSACS_PUBLISHED_EDITS_URL` or `RSACS_ACCEPTED_SNAPSHOT_URL` in `wrangler.toml` (or via environment overrides).

The base snapshot URL must return RSACS JSON with `rows`, `headers`, `searchableRows`, and `searchTokenIndex`. The published-edits URL should return the live accepted-edit array.

Recommended sources from this Next.js app:

- `https://<your-vercel-domain>/api/rsacs/base-snapshot` (build-time base RSACS snapshot)
- `https://<your-vercel-domain>/api/rsacs/published-edits` (live published edits, updated immediately)
- `https://<your-vercel-domain>/api/rsacs/accepted-snapshot` (accepted/merged snapshot served by the app)
- Fallback: `https://<your-vercel-domain>/api/rsacs/snapshot` (merged snapshot)

## 2) Install and deploy

```bash
cd cloudflare/rsacs-rows-worker
npm i -D wrangler typescript @cloudflare/workers-types
npx wrangler login
npx wrangler deploy
```

After deploy, your worker URL should support:

- `https://<worker>.workers.dev/api/rsacs/rows?offset=0&limit=24`
- `https://<worker>.workers.dev/api/rsacs/rows?q=sharma&offset=0&limit=24`
- `https://<worker>.workers.dev/api/rsacs/rows?all=1`

## 3) Wire app to worker

In your Vercel environment variables, set:

```bash
NEXT_PUBLIC_WORKER_BASE_URL=https://<worker>.workers.dev
```

The app code already supports this variable and will send SAS RSACS reads directly from browser to this worker.

## Notes

- CORS: set `ALLOWED_ORIGIN` to your site origin in `wrangler.toml`.
- Cache behavior: tune `SNAPSHOT_CACHE_TTL_MS`, `SEARCH_CACHE_TTL_MS`, `ALL_ROWS_MAX_AGE`, and `PARTIAL_ROWS_MAX_AGE`.
- No Oracle dependency is required.
