import "server-only";

import { cache } from "react";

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

const SEARCH_ARTICLES: Array<{
  slug: string;
  title: string;
  titleHindi?: string;
}> = [
  {
    slug: "rajasthan-travel-allowance-rules",
    title: "Rajasthan Travel Allowance Rules, 1971",
    titleHindi: "राजस्थान यात्रा भत्ता नियम, 1971",
  },
  {
    slug: "rajasthan-joining-time-rules",
    title: "Rajasthan Civil Services (Joining Time) Rules, 1981",
    titleHindi: "राजस्थान सिविल सेवा (कार्यग्रहण काल) नियम, 1981",
  },
  {
    slug: "pension-rules",
    title: "Rajasthan Civil Services (Pension) Rules, 1996",
    titleHindi: "राजस्थान सिविल सेवा (पेंशन) नियम, 1996",
  },
  {
    slug: "rajasthan-service-rules",
    title: "Rajasthan Service Rules",
    titleHindi: "राजस्थान सेवा नियम",
  },
  {
    slug: "service-length-calculator",
    title: "Service Length Calculator",
    titleHindi: "सेवा अवधि कैलकुलेटर",
  },
  {
    slug: "gratuity-calculator",
    title: "Gratuity and Pension Calculator",
    titleHindi: "उपदान एवं पेंशन कैलकुलेटर",
  },
  {
    slug: "sas-list",
    title: "RSACS Cadre List (AAO-I, AAO-II, JRA)",
    titleHindi: "आरएसएसीएस कैडर सूची (एएओ-1, एएओ-2, जेआरए)",
  },
  {
    slug: "pay-commission-1989-calculator",
    title: "1989 Pay Commission Calculator",
    titleHindi: "1989 वेतन आयोग कैलकुलेटर",
  },
  {
    slug: "fifth-pay-commission-calculator",
    title: "Fifth Pay Commission Calculator",
    titleHindi: "पाँचवाँ वेतन आयोग कैलकुलेटर",
  },
  {
    slug: "sixth-pay-commission-calculator",
    title: "Sixth Pay Commission Calculator",
    titleHindi: "छठा वेतन आयोग कैलकुलेटर",
  },
  {
    slug: "seventh-pay-commission-calculator",
    title: "Seventh Pay Commission Calculator",
    titleHindi: "सातवाँ वेतन आयोग कैलकुलेटर",
  },
  {
    slug: "pay-fixation-increment-calculator",
    title: "Automatic Pay Fixation and Increment Calculator",
    titleHindi: "स्वचालित वेतन निर्धारण एवं वेतनवृद्धि कैलकुलेटर",
  },
];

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

  for (const article of SEARCH_ARTICLES) {
    const content = `${article.title} ${article.titleHindi || ""}`.trim();
    items.push({
      title: `${article.title}${article.titleHindi ? ` (${article.titleHindi})` : ""}`,
      href: `/articles/${article.slug}`,
      category: "Article",
      content,
    });
  }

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
