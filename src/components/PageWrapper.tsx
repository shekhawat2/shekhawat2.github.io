"use client";

import { usePathname } from "next/navigation";
import { AnimatePresence, LazyMotion, domAnimation, m, useReducedMotion } from "framer-motion";

const pageVariants = {
  initial: { opacity: 0, y: 9, scale: 0.995 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: -5, scale: 0.997 },
  static: { opacity: 1, y: 0, scale: 1 },
};

function getPageGroup(pathname: string) {
  if (pathname === "/") return "home";
  if (pathname.startsWith("/admin")) return "admin";
  if (pathname.startsWith("/player")) return "media";
  if (pathname.startsWith("/articles/sas-list")) return "directory";
  if (pathname.startsWith("/articles/sna-grants")) return "grants";
  if (pathname.startsWith("/articles/da-rates")) return "rates";
  if (pathname.startsWith("/articles/") && /calculator|sheet|projector/.test(pathname)) return "tools";
  if (pathname.startsWith("/articles/")) return "reference";
  if (["/content", "/gdrive", "/calendar", "/guidelines", "/sna2025"].includes(pathname)) return "documents";
  if (pathname === "/feedback" || pathname === "/link-bypass") return "feedback";
  return "general";
}

export default function PageWrapper({
  children,
  direction,
}: {
  children: React.ReactNode;
  direction: "left" | "right" | null;
}) {
  const pathname = usePathname();
  const reduceMotion = useReducedMotion();

  return (
    <div className="w-full">
      <LazyMotion features={domAnimation}>
        <AnimatePresence mode="wait" initial={false} custom={direction}>
          <m.div
            key={pathname}
            data-page-group={getPageGroup(pathname)}
            data-route={pathname}
            custom={direction}
            variants={pageVariants}
            initial={reduceMotion ? false : "initial"}
            animate="animate"
            exit={reduceMotion ? "static" : "exit"}
            transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 250, damping: 28, mass: 0.72 }}
            className="w-full"
          >
            {children}
          </m.div>
        </AnimatePresence>
      </LazyMotion>
    </div>
  );
}
