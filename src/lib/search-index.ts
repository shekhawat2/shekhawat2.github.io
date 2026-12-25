import "server-only";

import { cache } from "react";
import publicFilesSearch from "../../data/public-files-search.json";
import { getAllArticles } from "@/lib/mdx";

export type SearchItem = {
  title: string;
  href: string;
  category: "Page" | "Article" | "Document";
  content: string;
  titleLower: string;
  contentLower: string;
};

export type SearchEngine = {
  items: SearchItem[];
  tokenToItemIndexes: Map<string, number[]>;
};

type DriveFile = {
  id: string;
  name: string;
};

function tokenize(input: string): string[] {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097F\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 2)
    .slice(0, 300);
}

function createSearchItem(item: Omit<SearchItem, "titleLower" | "contentLower">): SearchItem {
  return {
    ...item,
    titleLower: item.title.toLowerCase(),
    contentLower: item.content.toLowerCase(),
  };
}

async function getDriveSearchItems(): Promise<SearchItem[]> {
  const workerUrl = process.env.NEXT_PUBLIC_WORKER_BASE_URL || "";
  const gdriveCacheTag = "gdrive-files";

  try {
    // Try Worker first
    if (workerUrl) {
      const res = await fetch(`${workerUrl}/api/gdrive-files`, {
        next: { revalidate: 900, tags: [gdriveCacheTag] },
      });

      if (res.ok) {
        const data = (await res.json()) as { files?: DriveFile[] };
        const files = data.files ?? [];
        return files.map((file) =>
          createSearchItem({
            title: file.name,
            href: "/gdrive",
            category: "Document",
            content: file.name,
          })
        );
      }
    }

    // Fallback to Google Drive API
    const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID;
    const apiKey = process.env.GOOGLE_DRIVE_API_KEY;
    if (!folderId || !apiKey) {
      throw new Error("GOOGLE_DRIVE_FOLDER_ID and GOOGLE_DRIVE_API_KEY must be set.");
    }

    const params = new URLSearchParams({
      q: `'${folderId}' in parents and trashed = false`,
      fields: "files(id,name)",
      orderBy: "createdTime desc",
      pageSize: "200",
      key: apiKey,
    });

    const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
      next: { revalidate: 900, tags: [gdriveCacheTag] },
    });

    if (!res.ok) {
      return [];
    }

    const data = (await res.json()) as { files?: DriveFile[] };
    const files = data.files ?? [];

    return files.map((file) =>
      createSearchItem({
        title: file.name,
        href: "/gdrive",
        category: "Document",
        content: `${file.name} google drive file`,
      })
    );
  } catch {
    return [];
  }
}

export const getSearchIndex = cache(async (): Promise<SearchItem[]> => {
  const items: SearchItem[] = [
    createSearchItem({ title: "Home", href: "/", category: "Page", content: "Featured home page" }),
    createSearchItem({ title: "Articles", href: "/articles", category: "Page", content: "All rules and tools" }),
    createSearchItem({ title: "Content Library", href: "/content", category: "Page", content: "Books and formats" }),
    createSearchItem({ title: "Google Drive Files", href: "/gdrive", category: "Page", content: "Drive documents" }),
    createSearchItem({ title: "Guidelines", href: "/guidelines", category: "Page", content: "Samagra Shiksha guidelines" }),
    createSearchItem({ title: "SNA Orders", href: "/sna2025", category: "Page", content: "SNA 2025-26 orders" }),
    createSearchItem({ title: "School Grants 2026-27", href: "/articles/sna-grants", category: "Page", content: "Search school grants, block allocations, sanctions, and guidelines" }),
    createSearchItem({ title: "Feedback", href: "/feedback", category: "Page", content: "Feedback and suggestions" }),
    createSearchItem({ title: "About", href: "/about", category: "Page", content: "Profile and website details" }),
  ];

  for (const article of getAllArticles()) {
    if (article.hidden) continue;
    const content = `${article.title} ${(article.titleHindi as string | undefined) || ""}`;

    items.push(createSearchItem({
      title: `${article.title}${(article.titleHindi as string | undefined) ? ` (${article.titleHindi})` : ""}`,
      href: `/articles/${article.slug}`,
      category: "Article",
      content,
    }));
  }

  items.push(
    ...(publicFilesSearch as Array<{ title: string; href: string; content: string }>).map((entry) =>
      createSearchItem({
        title: entry.title,
        href: entry.href,
        category: "Document" as const,
        content: entry.content,
      })
    )
  );

  items.push(...(await getDriveSearchItems()).map((item) => createSearchItem(item)));

  // Keep the first occurrence of title+href to avoid duplicate search entries.
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.href}::${item.title}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
});

export const getSearchEngine = cache(async (): Promise<SearchEngine> => {
  const items = await getSearchIndex();
  const tokenToItemIndexes = new Map<string, number[]>();

  items.forEach((item, index) => {
    const uniqueTokens = new Set(tokenize(`${item.title} ${item.content}`));
    for (const token of uniqueTokens) {
      const list = tokenToItemIndexes.get(token);
      if (!list) {
        tokenToItemIndexes.set(token, [index]);
      } else {
        list.push(index);
      }
    }
  });

  return {
    items,
    tokenToItemIndexes,
  };
});
