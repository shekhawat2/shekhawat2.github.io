const LOCAL_FILES_PREFIX = "/files/";
const URL_BASE = "https://local-file.invalid";

export function getFileDownloadHref(href: string): string {
  if (!href.startsWith(LOCAL_FILES_PREFIX)) return href;

  const url = new URL(href, URL_BASE);
  url.searchParams.set("download", "1");
  return `${url.pathname}${url.search}${url.hash}`;
}

export function getFileDownloadName(href: string, fallback: string): string {
  try {
    const fileName = new URL(href, URL_BASE).pathname.split("/").at(-1);
    return fileName ? decodeURIComponent(fileName) : fallback;
  } catch {
    return fallback;
  }
}

export function getFilePreviewHref(href: string): string {
  try {
    const url = new URL(href);
    if (url.hostname !== "drive.google.com" || url.pathname !== "/uc") return href;

    const fileId = url.searchParams.get("id");
    return fileId ? `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view` : href;
  } catch {
    return href;
  }
}
