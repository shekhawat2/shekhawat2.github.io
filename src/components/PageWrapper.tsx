"use client";

import { motion, AnimatePresence } from "framer-motion";
import { usePathname } from "next/navigation";

const ANIMATION_OFFSET = 300;

const variants = {
  initial: (dir: "left" | "right" | null) => ({
    x: dir === "left" ? ANIMATION_OFFSET : dir === "right" ? -ANIMATION_OFFSET : 0,
    opacity: dir === null ? 0.5 : 0,
  }),
  animate: { x: 0, opacity: 1 },
  exit: (dir: "left" | "right" | null) => ({
    x: dir === "left" ? -ANIMATION_OFFSET : dir === "right" ? ANIMATION_OFFSET : 0,
    opacity: dir === null ? 0.5 : 0,
    position: "absolute" as const,
  }),
};

const transition = (dir: "left" | "right" | null) => ({
  duration: dir === null ? 0.15 : 0.1,
  ease: [0.22, 1, 0.36, 1],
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
    <div className="relative">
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
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
