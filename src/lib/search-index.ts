import "server-only";

import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { cache } from "react";
import { getAllArticles } from "@/lib/mdx";

export type SearchItem = {
  title: string;
  href: string;
  category: "Page" | "Article" | "Document";
  content: string;
};

export type SearchEngine = {
  items: SearchItem[];
  tokenToItemIndexes: Map<string, number[]>;
};

type DriveFile = {
  id: string;
  name: string;
};

function normalizeText(input: string): string {
  return input
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/[>#*_~|\-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function toWebPath(relativePath: string): string {
  const normalized = relativePath.split(path.sep).join("/");
  return `/${normalized.split("/").map((segment) => encodeURIComponent(segment)).join("/")}`;
}

function listPublicFileItems(rootDirPath: string): SearchItem[] {
  try {
    if (!fs.existsSync(rootDirPath)) return [];

    const stack = [rootDirPath];
    const items: SearchItem[] = [];
    const allowedExtensions = new Set([".pdf", ".doc", ".docx", ".xls", ".xlsx", ".json", ".txt"]);

    while (stack.length > 0) {
      const currentDir = stack.pop();
      if (!currentDir) continue;

      const entries = fs.readdirSync(currentDir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(currentDir, entry.name);
        if (entry.isDirectory()) {
          stack.push(fullPath);
          continue;
        }

        const ext = path.extname(entry.name).toLowerCase();
        if (!allowedExtensions.has(ext)) continue;

        const relativeToPublic = path.relative(path.join(process.cwd(), "public"), fullPath);
        const baseName = entry.name.replace(new RegExp(`${ext}$`, "i"), "");
        const displayName = baseName.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
        const relativeText = relativeToPublic.split(path.sep).join(" ");

        items.push({
          title: displayName || baseName,
          href: toWebPath(relativeToPublic),
          category: "Document",
          content: `${displayName || baseName} ${relativeText}`,
        });
      }
    }

    return items.sort((a, b) => a.href.localeCompare(b.href));
  } catch {
    return [];
  }
}

function tokenize(input: string): string[] {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097F\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 2)
    .slice(0, 300);
}

async function getDriveSearchItems(): Promise<SearchItem[]> {
  const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID ?? "13vw9Eu6maUy7eYXwV435K9_xOV4VZzg9";
  const apiKey = process.env.GOOGLE_DRIVE_API_KEY ?? "AIzaSyA3gXvb7c2ea6Pyk-7u4YUinKbOzI5t12M";

  try {
    const params = new URLSearchParams({
      q: `'${folderId}' in parents and trashed = false`,
      fields: "files(id,name)",
      orderBy: "createdTime desc",
      pageSize: "200",
      key: apiKey,
    });

    const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
      next: { revalidate: 900 },
    });

    if (!res.ok) {
      return [];
    }

    const data = (await res.json()) as { files?: DriveFile[] };
    const files = data.files ?? [];

    return files.map((file) => ({
      title: file.name,
      href: "/gdrive",
      category: "Document",
      content: `${file.name} google drive file`,
    }));
  } catch {
    return [];
  }
}

export const getSearchIndex = cache(async (): Promise<SearchItem[]> => {
  const items: SearchItem[] = [
    { title: "Home", href: "/", category: "Page", content: "Featured home page" },
    { title: "Articles", href: "/articles", category: "Page", content: "All rules and tools" },
    { title: "Content Library", href: "/content", category: "Page", content: "Books and formats" },
    { title: "Google Drive Files", href: "/gdrive", category: "Page", content: "Drive documents" },
    { title: "Guidelines", href: "/guidelines", category: "Page", content: "Samagra Shiksha guidelines" },
    { title: "SNA Orders", href: "/sna2025", category: "Page", content: "SNA 2025-26 orders" },
    { title: "Feedback", href: "/feedback", category: "Page", content: "Feedback and suggestions" },
    { title: "About", href: "/about", category: "Page", content: "Profile and website details" },
  ];

  for (const article of getAllArticles()) {
    if (article.hidden) continue;

    let content = `${article.title} ${(article.titleHindi as string | undefined) || ""}`;

    if (article.type === "mdx") {
      const filePath = path.join(process.cwd(), "src/app/articles", `${article.slug}.mdx`);
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, "utf-8");
        const { content: mdxBody } = matter(raw);
        content += ` ${normalizeText(mdxBody).slice(0, 8000)}`;
      }
    }

    items.push({
      title: `${article.title}${(article.titleHindi as string | undefined) ? ` (${article.titleHindi})` : ""}`,
      href: `/articles/${article.slug}`,
      category: "Article",
      content,
    });
  }

  items.push(...listPublicFileItems(path.join(process.cwd(), "public/files")));

  items.push(...(await getDriveSearchItems()));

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
