import { NextResponse } from "next/server";
import { getSearchIndex } from "@/lib/search-index";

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
    return NextResponse.json({ results: [] as Result[] });
  }

  const queryTokens = q.toLowerCase().split(/\s+/).filter(Boolean);
  const index = await getSearchIndex();

  const matches = index
    .map((item) => {
      const haystack = `${item.title} ${item.content}`.toLowerCase();
      const score = queryTokens.reduce((acc, token) => {
        if (item.title.toLowerCase().includes(token)) return acc + 4;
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

  return NextResponse.json({ results: matches });
}
