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

Set `RSACS_BASE_SNAPSHOT_URL` and `RSACS_ACCEPTED_SNAPSHOT_URL` in `wrangler.toml` (or via environment overrides).

The base snapshot URL must return RSACS JSON with `rows`, `headers`, `searchableRows`, and `searchTokenIndex`. The accepted-snapshot URL should return the live accepted-edit array or a small JSON object with an `acceptedEdits` array.

Recommended sources from this Next.js app:

- `https://<your-vercel-domain>/api/rsacs/base-snapshot` (build-time base RSACS snapshot)
- `https://<your-vercel-domain>/api/rsacs/accepted-snapshot` (accepted/merged snapshot served by the app)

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

In your Vercel environment variables, set the Worker's base URL once:

```bash
RSACS_WORKER_BASE_URL=https://<worker>.workers.dev
```

The app uses this setting for its browser-side RSACS calls and for file redirects to `/assets` on the same Worker. `next.config.ts` maps it to the browser-visible variable used by existing client code. Configure only `RSACS_WORKER_BASE_URL` in Vercel.

## 4) Move public downloads to R2

The Worker serves PDF, DOCX, and XLSX files from the `shekhawat2` R2 bucket at `/assets/<path>`. Existing app URLs remain `/files/<path>`. A Vercel middleware reads `R2_TRAFFIC_FRACTION` (0-1, default `0.5`) and, for the requests it selects, answers with a `307` redirect to `<worker>/assets/<path>` so the browser fetches the bytes directly from Cloudflare instead of relaying them through Vercel. `1` sends every PDF/DOCX/XLSX request to the Worker; `0` sends every request to Vercel. Extensions are matched case-insensitively and the query string (e.g. `?download=1`) is forwarded. JSON tables stay on Vercel so calculator data does not make unnecessary R2 reads. If `RSACS_WORKER_BASE_URL` is unset, all `/files` requests fall back to Vercel and the middleware logs a warning.

Install the Worker-only dependencies and authenticate Wrangler. These packages are kept out of the root project so Vercel does not install Wrangler when building the website. Create the `shekhawat2` bucket in Cloudflare R2 if it does not already exist:

```bash
cd cloudflare/rsacs-rows-worker
npm install
npx wrangler login
npx wrangler r2 bucket create shekhawat2
npm run deploy
```

After deployment, set `RSACS_WORKER_BASE_URL` in your shell using the hostname printed by Wrangler, then upload the files:

```bash
export RSACS_WORKER_BASE_URL=https://<deployed-worker-host>
cd ../..
node scripts/upload-r2-assets.mjs
```

The uploader checks each object with `HEAD`, compares its ETag with the local file's MD5, and skips unchanged files. Missing or changed files are uploaded. Set `R2_FORCE_UPLOAD=1` to upload every file regardless of its ETag. Verify that a known file works at `https://<deployed-worker-host>/assets/books/RSR%20Book.pdf`.

Set `RSACS_WORKER_BASE_URL=https://<deployed-worker-host>` and `R2_TRAFFIC_FRACTION=1` in Vercel (Production) and redeploy to activate the redirects and the browser-side Worker calls. The middleware reads `RSACS_WORKER_BASE_URL` at runtime, and `next.config.ts` also exposes it to the browser as `NEXT_PUBLIC_WORKER_BASE_URL` at build time, so set it for the environments where you want offloading. If the Worker URL is missing or the fraction is invalid, files fall back to Vercel (an unparseable fraction falls back to `0`/no R2), and the middleware logs a warning when the Worker URL is missing. The 307 redirects are `no-store` and the middleware runs before Vercel's CDN cache, so changing the fraction or Worker URL takes effect immediately. The Worker supports `GET`, `HEAD`, conditional requests, and single byte ranges for PDF viewing and seeking. It also returns CORS headers on `/assets` so browser-side PDF fetches (the PDF viewer/print flow) work across the redirect, and `?download=1` sets `Content-Disposition: attachment` (the app's download links include it).

The uploader copies PDF, DOCX, and XLSX files under `public/files`, preserving paths and MIME types. Rerunning skips unchanged files and uploads new or changed files; use `R2_FORCE_UPLOAD=1` to replace everything. It does not delete objects removed from the project.

The scheduled handler runs twice daily at 18:25 and 18:30 UTC (23:55 and midnight IST) to prewarm birthday data and refresh the daily page cache.

## Notes

- CORS: set `ALLOWED_ORIGIN` to your site origin(s) in `wrangler.toml`. `/assets` responses now include CORS headers so browser-side PDF fetches work after the redirect.
- Cache behavior: tune `SNAPSHOT_CACHE_TTL_MS`, `SEARCH_CACHE_TTL_MS`, `ALL_ROWS_MAX_AGE`, and `PARTIAL_ROWS_MAX_AGE`.
- No Oracle dependency is required.
