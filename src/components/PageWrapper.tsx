"use client";

import { usePathname } from "next/navigation";

export default function PageWrapper({
  children,
  direction,
}: {
  children: React.ReactNode;
  direction: "left" | "right" | null;
}) {
  const pathname = usePathname();

  return (
    <div className="w-full overflow-hidden" style={{ minHeight: 'calc(100vh - var(--site-footer-height, 56px))' }}>
      <div
        key={pathname}
        className={`route-page-enter${direction ? ` route-page-enter-${direction}` : ""}`}
        style={{ minHeight: 'calc(100vh - var(--site-footer-height, 56px))' }}
      >
        {children}
      </div>
    </div>
  );
}
