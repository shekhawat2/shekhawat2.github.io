"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";

export type ToastType = "success" | "error" | "info";

export interface ToastMessage {
  message: string;
  type: ToastType;
}

interface ToastProps {
  toast: ToastMessage | null;
}

export function Toast({ toast }: ToastProps) {
  const reduceMotion = useReducedMotion();

  const bgColor =
    toast?.type === "success"
      ? "bg-emerald-500"
      : toast?.type === "error"
        ? "bg-rose-500"
        : "bg-blue-500";

  return (
    <AnimatePresence>
      {toast && <m.div
        initial={reduceMotion ? false : { opacity: 0, y: 12, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 8, scale: 0.98 }}
        transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 30 }}
        className={`fixed bottom-4 right-4 z-[80] ${bgColor} rounded-xl px-4 py-3 text-white shadow-lg`}
        role="status"
        aria-live="polite"
      >
        {toast.message}
      </m.div>}
    </AnimatePresence>
  );
}

export function useToast() {
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
  }, []);

  const showToast = useCallback((message: string, type: ToastType = "info", duration = 3000) => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    setToast({ message, type });
    timeoutRef.current = setTimeout(() => {
      setToast(null);
    }, duration);
  }, []);

  return { toast, showToast, setToast };
}
