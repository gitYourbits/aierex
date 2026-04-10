import { useEffect, useRef } from "react";

/**
 * Hides scrollbars until the user scrolls the element; thumb fades after idle.
 */
export function useScrollbarReveal<T extends HTMLElement = HTMLElement>() {
  const ref = useRef<T | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let timeout: ReturnType<typeof setTimeout>;
    const onScroll = () => {
      el.classList.add("scrollbar-reveal--active");
      window.clearTimeout(timeout);
      timeout = window.setTimeout(() => el.classList.remove("scrollbar-reveal--active"), 1100);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.clearTimeout(timeout);
      el.removeEventListener("scroll", onScroll);
    };
  }, []);

  return ref;
}
