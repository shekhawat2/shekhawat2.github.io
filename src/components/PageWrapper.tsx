"use client";

import { motion, AnimatePresence } from "framer-motion";
import { usePathname } from "next/navigation";
import { useState, useEffect } from "react";

const ANIMATION_OFFSET = 300;

const variants = {
  initial: (dir: "left" | "right" | null) => ({
    x: dir === "left" ? ANIMATION_OFFSET : dir === "right" ? -ANIMATION_OFFSET : 0,
    opacity: 0,
  }),
  animate: { x: 0, opacity: 1 },
  exit: (dir: "left" | "right" | null) => ({
    x: dir === "left" ? -ANIMATION_OFFSET : dir === "right" ? ANIMATION_OFFSET : 0,
    opacity: 0,
  }),
};

const transition = { duration: 0.1, ease: "easeInOut" } as const;

export default function PageWrapper({
  children,
  direction,
}: {
  children: React.ReactNode;
  direction: "left" | "right" | null;
}) {
  const pathname = usePathname();
  const [displayChildren, setDisplayChildren] = useState(children);

  useEffect(() => {
    setDisplayChildren(children);
  }, [children]);

  return (
    <AnimatePresence mode="wait" onExitComplete={() => setDisplayChildren(children)}>
      <motion.div
        key={pathname}
        variants={variants}
        initial="initial"
        animate="animate"
        exit="exit"
        custom={direction}
        transition={transition}
      >
        {displayChildren}
      </motion.div>
    </AnimatePresence>
  );
}
