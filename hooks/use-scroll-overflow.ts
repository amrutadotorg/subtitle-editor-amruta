import { useCallback, useEffect, useState } from "react";

const OVERFLOW_TOLERANCE_PX = 8;

/**
 * Tracks whether a scroll container still has content below the fold, so the UI
 * can hint that more is reachable by scrolling. Measures on scroll, on resize
 * and whenever the content itself changes size.
 *
 * Returns a callback ref on purpose: the container is mounted later than the
 * component that calls this hook (a Radix dialog renders its children only
 * while open, but the hook lives in the always-mounted wrapper). A ref object
 * would still be empty when the effect first ran, and the hook would never
 * measure anything.
 */
export function useScrollOverflow<T extends HTMLElement>() {
  const [element, setElement] = useState<T | null>(null);
  const [hasOverflow, setHasOverflow] = useState(false);

  const update = useCallback(() => {
    if (!element) return;
    const remaining =
      element.scrollHeight - element.scrollTop - element.clientHeight;
    setHasOverflow(remaining > OVERFLOW_TOLERANCE_PX);
  }, [element]);

  useEffect(() => {
    if (!element) return;

    // Deferred so the first measurement happens after layout.
    const frame = requestAnimationFrame(update);

    element.addEventListener("scroll", update, { passive: true });

    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    if (observer) {
      observer.observe(element);
      for (const child of element.children) {
        observer.observe(child);
      }
    }

    return () => {
      cancelAnimationFrame(frame);
      element.removeEventListener("scroll", update);
      observer?.disconnect();
    };
  }, [element, update]);

  return { ref: setElement, hasOverflow };
}
