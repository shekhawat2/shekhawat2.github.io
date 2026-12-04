"use client";

import { useRouter, usePathname } from "next/navigation";
import { ReactNode, useRef, useState, useCallback } from "react";
import PageWrapper from "./PageWrapper";

const NAVBAR_ROUTES = ["/", "/articles", "/content", "/gdrive", "/feedback", "/about"];
const SWIPE_THRESHOLD = 80;

export default function GestureLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const touchStart = useRef({ x: 0, y: 0 });
  const touchEnd = useRef({ x: 0, y: 0 });
  const [navigation, setNavigation] = useState<{
    pathname: string;
    direction: "left" | "right";
  } | null>(null);
  
  // Only allow swipes on navbar pages
  const isNavbarRoute = NAVBAR_ROUTES.includes(pathname);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    const touch = e.touches[0];
    touchStart.current = { x: touch.clientX, y: touch.clientY };
    touchEnd.current = touchStart.current;
  }, []);

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    const touch = e.touches[0];
    touchEnd.current = { x: touch.clientX, y: touch.clientY };
  }, []);

  const handleTouchEnd = useCallback(() => {
    // Only enable swipe navigation on navbar routes
    if (!isNavbarRoute) {
      return;
    }

    const deltaX = touchEnd.current.x - touchStart.current.x;
    const deltaY = touchEnd.current.y - touchStart.current.y;
    const absX = Math.abs(deltaX);
    const absY = Math.abs(deltaY);
    const currentIndex = NAVBAR_ROUTES.indexOf(pathname);

    if (absX > SWIPE_THRESHOLD && absX > absY) {
      if (deltaX < 0 && currentIndex < NAVBAR_ROUTES.length - 1) {
        const nextPath = NAVBAR_ROUTES[currentIndex + 1];
        setNavigation({ pathname: nextPath, direction: "left" });
        router.push(nextPath);
      } else if (deltaX > 0 && currentIndex > 0) {
        const nextPath = NAVBAR_ROUTES[currentIndex - 1];
        setNavigation({ pathname: nextPath, direction: "right" });
        router.push(nextPath);
      }
    }
  }, [isNavbarRoute, pathname, router]);

  const direction = navigation?.pathname === pathname ? navigation.direction : null;

  return (
    <div
      style={{ minHeight: 'calc(100vh - var(--site-footer-height, 56px))' }}
      className="w-full overflow-hidden"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      <PageWrapper direction={direction}>{children}</PageWrapper>
    </div>
  );
}
