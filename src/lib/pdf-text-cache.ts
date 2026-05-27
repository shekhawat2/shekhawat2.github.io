import fs from "node:fs";
import { execFileSync } from "node:child_process";

type CachedPdfText = {
  signature: string;
  text: string;
};

const pdfTextCache = new Map<string, CachedPdfText>();

export function getFileMtimeSignature(absoluteFilePath: string): string {
  try {
    return String(fs.statSync(absoluteFilePath).mtimeMs);
  } catch {
    return "missing";
  }
}

export function extractCachedPdfPagesText(absoluteFilePath: string, from: number, to: number): string {
  const cacheKey = `${absoluteFilePath}:${from}:${to}`;
  const signature = `${getFileMtimeSignature(absoluteFilePath)}:${from}:${to}`;
  const cached = pdfTextCache.get(cacheKey);
  if (cached && cached.signature === signature) {
    return cached.text;
  }
  // Prefer a sidecar .txt created by offline OCR helpers (scripts/redo-macp-ocr.mjs)
  try {
    const sidecar = `${absoluteFilePath}.txt`;
    if (fs.existsSync(sidecar)) {
      const sidecarSig = String(fs.statSync(sidecar).mtimeMs);
      const text = fs.readFileSync(sidecar, 'utf8');
      const combinedSignature = `${getFileMtimeSignature(absoluteFilePath)}:${sidecarSig}:${from}:${to}`;
      pdfTextCache.set(cacheKey, { signature: combinedSignature, text });
      return text;
    }
  } catch {
    // ignore sidecar failures and fall back to pdftotext
  }

  try {
    const text = execFileSync(
      "pdftotext",
      ["-f", String(from), "-l", String(to), "-layout", absoluteFilePath, "-"],
      {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }
    );

    pdfTextCache.set(cacheKey, { signature, text });
    return text;
  } catch {
    return "";
  }
}
