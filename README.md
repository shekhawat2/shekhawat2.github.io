This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Admin Feedback Access

To enable the protected admin feedback page, set these environment variables:

```bash
ADMIN_PASSWORD=your-strong-password
ADMIN_SESSION_SALT=any-random-long-secret
```

Then open:

- `/admin/login` to sign in
- `/admin/feedback` to view submissions

## Feedback Storage on Vercel

This app stores feedback in Vercel KV/Redis when deployed.

Configure these environment variables in Vercel (added automatically if you install KV/Redis integration):

```bash
KV_REST_API_URL=...
KV_REST_API_TOKEN=...
```

Without these variables, production feedback submit/delete/highlight actions cannot persist data.

## Direct RSACS Search On Cloudflare Workers

If you want SAS search requests to bypass Vercel entirely, point client-side RSACS requests directly to your Cloudflare Worker.

Set this public environment variable:

```bash
NEXT_PUBLIC_RSACS_ROWS_API_BASE=https://your-worker-subdomain.workers.dev
```

Expected worker route:

- `GET /api/rsacs/rows`

Examples:

- `https://your-worker-subdomain.workers.dev/api/rsacs/rows?offset=0&limit=24`
- `https://your-worker-subdomain.workers.dev/api/rsacs/rows?q=sharma&offset=0&limit=24`
- `https://your-worker-subdomain.workers.dev/api/rsacs/rows?all=1`

Notes:

- When `NEXT_PUBLIC_RSACS_ROWS_API_BASE` is set, SAS list RSACS reads are sent directly from browser to Cloudflare Worker.
- When it is not set, the app falls back to local `/api/rsacs/rows`.
- Keep CORS enabled on the Worker if it is on a different origin.

This repo includes a ready worker package at `cloudflare/rsacs-rows-worker`.

## RSACS Snapshot For Cloudflare

This repo now supports a snapshot flow designed for Cloudflare Workers:

- Build time: `prebuild` generates `data/rsacs-base-snapshot.json` and syncs the static base snapshot fallback.
- Publish edit time: when accepted edits are published, the live published-edits feed updates immediately and the worker merges it with the base snapshot.

Public URLs you can use:

- Base snapshot: `/api/rsacs/base-snapshot`
- Live published edits: `/api/rsacs/published-edits`
- Merged snapshot fallback: `/api/rsacs/snapshot`

For the Cloudflare Worker, set:

```bash
RSACS_BASE_SNAPSHOT_URL=https://your-vercel-domain.example/api/rsacs/base-snapshot
RSACS_PUBLISHED_EDITS_URL=https://your-vercel-domain.example/api/rsacs/published-edits
RSACS_SNAPSHOT_URL=https://your-vercel-domain.example/api/rsacs/snapshot
```

Then keep app-side RSACS search requests pointed to the worker:

```bash
NEXT_PUBLIC_RSACS_ROWS_API_BASE=https://your-worker-subdomain.workers.dev
```

To refresh worker cache immediately when edits are published/deleted from admin, set:

```bash
RSACS_WORKER_BASE_URL=https://your-worker-subdomain.workers.dev
RSACS_WORKER_REFRESH_SECRET=<same-secret-as-worker-INTERNAL_REFRESH_SECRET>
```

## On-Demand GDrive Refresh

The GDrive list now stays cached until you explicitly invalidate it. Use the secret-protected refresh endpoint when a file is added or removed:

```bash
POST /api/gdrive/refresh
x-rsacs-refresh-secret: <same-secret-as-worker-INTERNAL_REFRESH_SECRET>
```

This invalidates the cached `/gdrive` page, the tagged GDrive data fetches, and the Cloudflare worker cache in one call.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
