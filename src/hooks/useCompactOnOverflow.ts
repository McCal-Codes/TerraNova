import { useEffect, useRef, useState, type RefObject } from "react";

/**
 * Decides whether a row should drop to its compact form.
 * It goes compact when its content no longer fits, remembers how wide the
 * full form was, and returns to the full form only when that width fits again,
 * so it cannot flip back and forth at one size.
 */
export function nextCompact(
  compact: boolean,
  clientWidth: number,
  scrollWidth: number,
  fullWidth: number | null,
): { compact: boolean; fullWidth: number | null } {
  if (clientWidth <= 0) return { compact, fullWidth };
  if (!compact) {
    return scrollWidth > clientWidth ? { compact: true, fullWidth: scrollWidth } : { compact, fullWidth };
  }
  if (fullWidth !== null && clientWidth >= fullWidth) return { compact: false, fullWidth };
  return { compact, fullWidth };
}

/** True while the element's full content does not fit its measured width. */
export function useCompactOnOverflow(ref: RefObject<HTMLElement | null>): boolean {
  const [compact, setCompact] = useState(false);
  const state = useRef<{ compact: boolean; fullWidth: number | null }>({ compact: false, fullWidth: null });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const next = nextCompact(state.current.compact, el.clientWidth, el.scrollWidth, state.current.fullWidth);
      state.current = next;
      setCompact(next.compact);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);

  return compact;
}
