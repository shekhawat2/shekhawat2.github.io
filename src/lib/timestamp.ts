import { statSync } from "fs";
import path from "path";

export function getPageTimestamp(filePath: string): string {
  try {
    const fullPath = path.join(process.cwd(), filePath);
    const stat = statSync(fullPath);
    return new Date(stat.mtime).toLocaleString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return new Date().toLocaleString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  }
}
