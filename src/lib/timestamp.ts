import { readFileSync, statSync } from "fs";
import path from "path";
import matter from "gray-matter";
import { execSync } from "child_process";

function formatTimestamp(input: string | Date): string {
  const date = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) {
    return typeof input === "string" ? input : new Date().toLocaleString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  }
  return date.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

function getGitTimestamp(fullPath: string): string | undefined {
  try {
    const relativePath = path.relative(process.cwd(), fullPath);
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

export function getPageTimestamp(filePath: string): string {
  try {
    const fullPath = path.join(process.cwd(), filePath);
    const content = readFileSync(fullPath, "utf-8");

    if (filePath.endsWith(".mdx")) {
      const { data } = matter(content);
      const frontmatterDate = data.lastUpdated || data.date;
      if (frontmatterDate) {
        return formatTimestamp(frontmatterDate);
      }
    } else {
      const match = content.match(/export\s+const\s+lastUpdated\s*=\s*['"](.+?)['"]/);
      if (match?.[1]) {
        return formatTimestamp(match[1]);
      }
    }

    const gitDate = getGitTimestamp(fullPath);
    if (gitDate) {
      return gitDate;
    }

    const stat = statSync(fullPath);
    return formatTimestamp(stat.mtime);
  } catch {
    return formatTimestamp(new Date());
  }
}
