"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { animate, useReducedMotion } from "framer-motion";

const ACTION_SELECTOR = 'button:not(:disabled), a[href], summary, input:not([type="range"]):not([type="checkbox"]):not([type="radio"]), select, textarea, [role="button"], [role="tab"], [role="switch"], [role="option"], [role="menuitem"], [role="checkbox"], [role="radio"]';

export default function MotionInteractions() {
  const pathname = usePathname();
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (reduceMotion) return;

    const controls = new Map<HTMLElement, ReturnType<typeof animate>>();
    const running = new Set<ReturnType<typeof animate>>();
    let pressed: HTMLElement | null = null;

    function targetFrom(node: EventTarget | null) {
      if (!(node instanceof Element)) return null;
      const target = node.closest<HTMLElement>(ACTION_SELECTOR);
      if (!target || target.closest("[data-motion-disabled]")) return null;
      if ("disabled" in target && target.disabled) return null;
      if (target.getAttribute("aria-disabled") === "true") return null;
      return target;
    }

    function spring(target: HTMLElement, scale: number, y: number) {
      controls.get(target)?.stop();
      const control = animate(target, { scale, y }, {
        type: "spring",
        stiffness: 460,
        damping: 30,
        mass: 0.48,
      });
      controls.set(target, control);
      running.add(control);
      void control.then(() => {
        running.delete(control);
        if (controls.get(target) === control) controls.delete(target);
      });
    }

    function onPointerOver(event: PointerEvent) {
      const target = targetFrom(event.target);
      if (!target || (event.relatedTarget instanceof Node && target.contains(event.relatedTarget))) return;
      if (target.matches("input, select, textarea")) return;
      target.dataset.motionHovered = "true";
      if (target !== pressed) spring(target, 1.025, -1.25);
    }

    function onPointerOut(event: PointerEvent) {
      const target = targetFrom(event.target);
      if (!target || (event.relatedTarget instanceof Node && target.contains(event.relatedTarget))) return;
      if (target.matches("input, select, textarea")) return;
      delete target.dataset.motionHovered;
      if (target !== pressed && target.dataset.motionFocused !== "true") spring(target, 1, 0);
    }

    function onPointerDown(event: PointerEvent) {
      const target = targetFrom(event.target);
      if (!target || event.button !== 0 || target.matches("input, select, textarea")) return;
      pressed = target;
      spring(target, 0.965, 0.5);
    }

    function onPointerUp() {
      if (!pressed) return;
      const target = pressed;
      pressed = null;
      spring(target, target.dataset.motionHovered === "true" ? 1.025 : 1, target.dataset.motionHovered === "true" ? -1.25 : 0);
    }

    function onFocusIn(event: FocusEvent) {
      const target = targetFrom(event.target);
      if (!target || target.matches("input, select, textarea")) return;
      target.dataset.motionFocused = "true";
      spring(target, 1.015, -0.5);
    }

    function onFocusOut(event: FocusEvent) {
      const target = targetFrom(event.target);
      if (!target || target.matches("input, select, textarea")) return;
      delete target.dataset.motionFocused;
      if (target !== pressed) spring(target, target.dataset.motionHovered === "true" ? 1.025 : 1, target.dataset.motionHovered === "true" ? -1.25 : 0);
    }

    function onClick(event: MouseEvent) {
      if (event.detail !== 0) return;
      const target = targetFrom(event.target);
      if (!target || target.matches("input, select, textarea")) return;
      controls.get(target)?.stop();
      const control = animate(target, { scale: [1, 0.96, 1], y: [0, 1, 0] }, {
        duration: 0.28,
        times: [0, 0.38, 1],
        ease: [0.2, 0.75, 0.25, 1],
      });
      controls.set(target, control);
      running.add(control);
      void control.then(() => {
        running.delete(control);
        if (controls.get(target) === control) controls.delete(target);
      });
    }

    const CARD_SELECTOR = '.site-content section[class*="rounded-"][class*="border"], .site-content article[class*="rounded-"][class*="border"], .site-content .resource-year, .site-content .library-group, .site-content .about-profile, .site-content .about-project, .site-content .calendar-viewer-section, .site-content .library-category';
    function cardFrom(node: EventTarget | null) {
      return node instanceof Element ? node.closest<HTMLElement>(CARD_SELECTOR) : null;
    }
    function onCardPointerMove(event: PointerEvent) {
      if (event.pointerType === "touch") return;
      const card = cardFrom(event.target);
      if (!card) return;
      const bounds = card.getBoundingClientRect();
      if (bounds.width > 700 || bounds.height > 520 || card.querySelector("table")) return;
      if (!bounds.width || !bounds.height) return;
      const offsetX = (event.clientX - bounds.left) / bounds.width - 0.5;
      const offsetY = (event.clientY - bounds.top) / bounds.height - 0.5;
      card.style.setProperty("--card-tilt-x", `${(-offsetY * 1.1).toFixed(2)}deg`);
      card.style.setProperty("--card-tilt-y", `${(offsetX * 1.1).toFixed(2)}deg`);
    }
    function onCardPointerOut(event: PointerEvent) {
      const card = cardFrom(event.target);
      if (!card || (event.relatedTarget instanceof Node && card.contains(event.relatedTarget))) return;
      card.style.removeProperty("--card-tilt-x");
      card.style.removeProperty("--card-tilt-y");
    }

    document.addEventListener("pointerover", onPointerOver, true);
    document.addEventListener("pointerout", onPointerOut, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("pointerup", onPointerUp, true);
    document.addEventListener("pointercancel", onPointerUp, true);
    document.addEventListener("focusin", onFocusIn, true);
    document.addEventListener("focusout", onFocusOut, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("pointermove", onCardPointerMove, { passive: true });
    document.addEventListener("pointerout", onCardPointerOut, true);

    let itemObserver: IntersectionObserver | null = null;
    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const list = entry.target as HTMLElement;
          observer.unobserve(list);
          Array.from(list.children)
            .filter((child): child is HTMLElement => child instanceof HTMLElement && child.tagName === "LI")
            .forEach((item, index) => {
              const control = animate(item, { opacity: [0.55, 1], y: [9, 0] }, {
                delay: Math.min(index, 11) * 0.035,
                type: "spring",
                stiffness: 280,
                damping: 28,
                mass: 0.55,
              });
              running.add(control);
              void control.then(() => running.delete(control));
            });
        });
      }, { threshold: 0.04, rootMargin: "0px 0px -20px 0px" });
      itemObserver = observer;
    }

    const observedLists = new WeakSet<Element>();
    function observeList(list: Element) {
      if (!itemObserver || observedLists.has(list)) return;
      const count = Array.from(list.children).filter((child) => child.tagName === "LI").length;
      if (count < 2 || count > 36) return;
      observedLists.add(list);
      itemObserver.observe(list);
    }

    function scanLists(root: ParentNode) {
      if (root instanceof Element && root.matches("ul, ol")) observeList(root);
      root.querySelectorAll("ul, ol").forEach(observeList);
    }

    const content = document.querySelector(".site-content");
    if (content) {
      scanLists(content);
    }
    const mutationObserver = content && itemObserver
      ? new MutationObserver((records) => {
          records.forEach((record) => record.addedNodes.forEach((node) => {
            if (node instanceof Element) scanLists(node);
          }));
        })
      : null;
    if (content && mutationObserver) mutationObserver.observe(content, { childList: true, subtree: true });

    return () => {
      document.removeEventListener("pointerover", onPointerOver, true);
      document.removeEventListener("pointerout", onPointerOut, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("pointerup", onPointerUp, true);
      document.removeEventListener("pointercancel", onPointerUp, true);
      document.removeEventListener("focusin", onFocusIn, true);
      document.removeEventListener("focusout", onFocusOut, true);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("pointermove", onCardPointerMove);
      document.removeEventListener("pointerout", onCardPointerOut, true);
      mutationObserver?.disconnect();
      itemObserver?.disconnect();
      running.forEach((control) => control.stop());
    };
  }, [pathname, reduceMotion]);

  return null;
}
