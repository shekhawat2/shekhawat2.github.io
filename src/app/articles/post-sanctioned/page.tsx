import PostSanctionedClient from "./PostSanctionedClient";

// Pure client-component shell: all data is fetched client-side from the static JSON
// snapshot (public/postsanctioned/), so prerender at build time. Visits are then served
// from the CDN edge without invoking the serverless function on every request.
export const dynamic = "force-static";

export default async function Page() {
  return <PostSanctionedClient />;
}