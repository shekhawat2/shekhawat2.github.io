"use client";

import { motion, AnimatePresence } from "framer-motion";
import { usePathname } from "next/navigation";

const ANIMATION_OFFSET = 300;

const variants = {
  initial: (dir: "left" | "right" | null) => ({
    x: dir === "left" ? ANIMATION_OFFSET : dir === "right" ? -ANIMATION_OFFSET : 0,
    opacity: dir === null ? 0.7 : 0,
  }),
  animate: { x: 0, opacity: 1 },
  exit: {
    x: 0,
    opacity: 0,
  },
};

const transition = (dir: "left" | "right" | null) => ({
  duration: dir === null ? 0.12 : 0.1,
  ease: [0.4, 0, 0.2, 1] as const,
});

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
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={pathname}
          variants={variants}
          initial="initial"
          animate="animate"
          exit="exit"
          custom={direction}
          transition={transition(direction)}
          className="w-full"
          style={{ minHeight: 'calc(100vh - var(--site-footer-height, 56px))' }}
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
