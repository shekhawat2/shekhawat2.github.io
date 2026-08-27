import "server-only";

import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { cache } from "react";

function formatTimestamp(input: string | Date): string {
  const date = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) {
    return new Date().toISOString();
  }
  return date.toISOString();
}

function getLatestTimestamp(
  timestamp1: string | undefined,
  timestamp2: string | undefined
): string | undefined {
  if (!timestamp1) return timestamp2;
  if (!timestamp2) return timestamp1;
  const date1 = new Date(timestamp1);
  const date2 = new Date(timestamp2);
  return date1 > date2 ? timestamp1 : timestamp2;
}

function getGitTimestamp(relativePath: string): string | undefined {
  try {
    const output = execSync(`git log -1 --format=%cI -- "${relativePath}"`, {
      cwd: process.cwd(),
      stdio: ["ignore", "pipe", "ignore"],
    })
      .toString()
      .trim();

    return output ? formatTimestamp(output) : undefined;
  } catch {
    return undefined;
  }
}

function getDirectoryLatestTimestamp(dirPath: string): string | undefined {
  try {
    if (!fs.existsSync(dirPath)) return undefined;

    const files = fs.readdirSync(dirPath);
    let latestTimestamp: string | undefined;

    for (const file of files) {
      const filePath = path.join(dirPath, file);
      const relativeFilePath = path.relative(process.cwd(), filePath);
      const gitDate = getGitTimestamp(relativeFilePath);
      if (gitDate) {
        latestTimestamp = getLatestTimestamp(latestTimestamp, gitDate);
      }
    }

    return latestTimestamp;
  } catch {
    return undefined;
  }
}

function getPageTimestamp(filePath: string): string {
  try {
    const fullPath = path.join(process.cwd(), filePath);
    const content = fs.readFileSync(fullPath, "utf-8");

    if (filePath.endsWith(".mdx")) {
      const { data } = matter(content);
      const frontmatterDate = (data.lastUpdated || data.date) as string | undefined;
      if (frontmatterDate) {
        return formatTimestamp(frontmatterDate);
      }
    } else {
      const match = content.match(/export\s+const\s+lastUpdated\s*=\s*['"](.+?)['"]/);
      if (match?.[1]) {
        return formatTimestamp(match[1]);
      }
    }

    const gitDate = getGitTimestamp(filePath);
    if (gitDate) {
      return gitDate;
    }

    const stat = fs.statSync(fullPath);
    return formatTimestamp(stat.mtime);
  } catch {
    return formatTimestamp(new Date());
  }
}

export const getAllPageTimestamps = cache((): Record<string, string> => {
  const timestamps: Record<string, string> = {
    "/": getPageTimestamp("src/app/page.tsx"),
    "/about": getPageTimestamp("src/app/about/page.tsx"),
    "/articles": getPageTimestamp("src/app/articles/page.tsx"),
    "/content": (() => {
      const pageTime = getPageTimestamp("src/app/content/page.tsx");
      const booksTime = getDirectoryLatestTimestamp(path.join(process.cwd(), "public/files/books"));
      const formatsTime = getDirectoryLatestTimestamp(path.join(process.cwd(), "public/files/formats"));
      let latest = pageTime;
      latest = getLatestTimestamp(latest, booksTime) || latest;
      latest = getLatestTimestamp(latest, formatsTime) || latest;
      return latest;
    })(),
    "/gdrive": getPageTimestamp("src/app/gdrive/page.tsx"),
    "/guidelines": getPageTimestamp("src/app/guidelines/page.tsx"),
    "/player": getPageTimestamp("src/app/player/page.tsx"),
    "/sna2025": getPageTimestamp("src/app/sna2025/page.tsx"),
    "/feedback": getPageTimestamp("src/app/feedback/page.tsx"),
  };

  const articlesDir = path.join(process.cwd(), "src/app/articles");
  if (fs.existsSync(articlesDir)) {
    const articleFiles = fs.readdirSync(articlesDir).filter((file) => file.endsWith(".mdx"));
    for (const file of articleFiles) {
      const slug = file.replace(/\.mdx$/, "");
      timestamps[`/articles/${slug}`] = getPageTimestamp(`src/app/articles/${file}`);
    }
  }

  const articleSubdirs = [
    "fifth-pay-commission-calculator",
    "pay-commission-1989-calculator",
    "sixth-pay-commission-calculator",
    "probation-fixed-pay-calculator",
    "seventh-pay-commission-calculator",
    "pay-fixation-increment-calculator",
    "gratuity-and-pension-calculator",
    "service-length-calculator",
    "sas-list",
    "pension-rules",
  ];

  for (const subdir of articleSubdirs) {
    const pagePath = `src/app/articles/${subdir}/page.tsx`;
    if (fs.existsSync(path.join(process.cwd(), pagePath))) {
      timestamps[`/articles/${subdir}`] = getPageTimestamp(pagePath);
    }
  }

  return timestamps;
});
