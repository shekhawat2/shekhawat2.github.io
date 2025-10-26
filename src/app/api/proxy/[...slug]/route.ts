import { NextResponse } from "next/server";

const BASE_URL =
  "https://bitdash-a.akamaihd.net/content/sintel/hls/";

// This is your server-side proxy
export async function GET(req: Request) {
  const { pathname, search } = new URL(req.url);
  const path = pathname.replace("/api/proxy/", ""); // remove prefix
  const targetUrl = `${BASE_URL}${path}${search}`;

  const res = await fetch(targetUrl, {
    headers: {
      "User-Agent": "Mozilla/5.0",
    },
  });

  if (!res.ok) {
    return new NextResponse("Upstream error", { status: res.status });
  }

  const contentType = res.headers.get("content-type") || "application/octet-stream";

  // If it's a playlist, rewrite URLs
  if (contentType.includes("application/vnd.apple.mpegurl") || path.endsWith(".m3u8")) {
    let body = await res.text();
    const basePath = targetUrl.substring(0, targetUrl.lastIndexOf("/") + 1);

    body = body.replace(/^(?!#)(.*)$/gm, (line) => {
      if (!line.trim()) return line;
      if (line.startsWith("http")) {
        return "/api/proxy/" + line.replace(BASE_URL, "");
      }
      const absoluteLine = basePath + line;
      const relativePath = absoluteLine.replace(BASE_URL, "");
      return "/api/proxy/" + relativePath;
    });

    return new NextResponse(body, {
      headers: {
        "Content-Type": "application/vnd.apple.mpegurl",
        "Access-Control-Allow-Origin": "*",
      },
    });
  }

  // Otherwise, stream binary (ts segments)
  const buffer = Buffer.from(await res.arrayBuffer());
  return new NextResponse(buffer, {
    headers: {
      "Content-Type": contentType.includes("video/") ? contentType : "video/mp2t",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
