import {
  getFileDownloadHref,
  getFileDownloadName,
  getFilePreviewHref,
} from "@/lib/file-links";

export default function FileActions({
  href,
  name,
  openLabel = "Open",
  downloadLabel = "Download",
  compact = false,
}: {
  href: string;
  name: string;
  openLabel?: string;
  downloadLabel?: string;
  compact?: boolean;
}) {
  const isLocalFile = href.startsWith("/files/");

  return (
    <div className={`file-actions${compact ? " file-actions-compact" : ""}`}>
      <a
        className="file-action file-action-open"
        href={getFilePreviewHref(href)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${openLabel} ${name}`}
      >
        <span aria-hidden="true">↗</span>{openLabel}
      </a>
      <a
        className="file-action file-action-download"
        href={getFileDownloadHref(href)}
        download={isLocalFile ? getFileDownloadName(href, name) : undefined}
        aria-label={`${downloadLabel} ${name}`}
      >
        <span aria-hidden="true">↓</span>{downloadLabel}
      </a>
    </div>
  );
}
