import { NextResponse } from "next/server";
import { getSearchEngine } from "@/lib/search-index";

export const revalidate = 3600;

type Result = {
  title: string;
  href: string;
  category: "Page" | "Article" | "Document";
  snippet: string;
};

function makeSnippet(content: string, query: string): string {
  const lower = content.toLowerCase();
  const idx = lower.indexOf(query.toLowerCase());
  if (idx === -1) return content.slice(0, 120);

  const start = Math.max(0, idx - 50);
  const end = Math.min(content.length, idx + 90);
  return content.slice(start, end).trim();
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim();

  if (q.length < 2) {
    return NextResponse.json(
      { results: [] as Result[] },
      {
        headers: {
          "Cache-Control": "public, max-age=30, s-maxage=300, stale-while-revalidate=1800",
          "Vercel-CDN-Cache-Control": "public, s-maxage=300, stale-while-revalidate=1800",
        },
      }
    );
  }

  const queryTokens = q.toLowerCase().split(/\s+/).filter(Boolean);
  const { items, tokenToItemIndexes } = await getSearchEngine();

  const candidateIndexes = new Set<number>();
  for (const token of queryTokens) {
    const candidates = tokenToItemIndexes.get(token);
    if (!candidates) continue;
    for (const idx of candidates) candidateIndexes.add(idx);
  }

  const matches = Array.from(candidateIndexes)
    .map((idx) => {
      const item = items[idx];
      const haystack = `${item.titleLower} ${item.contentLower}`;
      const score = queryTokens.reduce((acc, token) => {
        if (item.titleLower.includes(token)) return acc + 4;
        if (haystack.includes(token)) return acc + 1;
        return acc;
      }, 0);

      return {
        item,
        score,
      };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 12)
    .map(({ item }) => ({
      title: item.title,
      href: item.href,
      category: item.category,
      snippet: makeSnippet(item.content, q),
    }));

  return NextResponse.json(
    { results: matches },
    {
      headers: {
        "Cache-Control": "public, max-age=30, s-maxage=120, stale-while-revalidate=900",
        "Vercel-CDN-Cache-Control": "public, s-maxage=120, stale-while-revalidate=900",
      },
    }
  );
}
