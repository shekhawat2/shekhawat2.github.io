import { Suspense } from "react";
import PostSanctionedClient from "./PostSanctionedClient";

// Pure client-component shell: all data is fetched client-side from the static JSON
// snapshot (public/postsanctioned/), so prerender at build time. Visits are then served
// from the CDN edge without invoking the serverless function on every request.
// Suspense is required because the client reads URL search params (?oi= / ?q=).
export const dynamic = "force-static";

export default async function Page() {
  return (
    <Suspense fallback={null}>
      <PostSanctionedClient />
    </Suspense>
  );
}