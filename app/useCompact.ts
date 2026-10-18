import { useEffect, useState } from "react";

/** True on narrow screens, where diagrams use their compact layout. */
export function useCompact(breakpoint = 760): boolean {
  const query = `(max-width: ${breakpoint - 1}px)`;
  const [compact, setCompact] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setCompact(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return compact;
}
