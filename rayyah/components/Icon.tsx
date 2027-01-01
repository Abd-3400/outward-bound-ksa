import type { ReactNode } from "react";

const PATHS: Record<string, ReactNode> = {
  wheelchair: <><circle cx="10" cy="4" r="1.8" /><path d="M10 7v6h5l3 6M10 9.5h4.5" /><path d="M8 11.2a5 5 0 1 0 6 6.3" /></>,
  stroller: <><path d="M4 11h15a7.5 7.5 0 0 0-7.5-7.5V11M4 11a7 7 0 0 0 7 6h2a6 6 0 0 0 6-6M4 11 2.5 7.5" /><circle cx="8" cy="20" r="1.5" /><circle cx="16" cy="20" r="1.5" /></>,
  seating: <><path d="M3 10 12 4l9 6M5 9.2V20M19 9.2V20" /><path d="M8 20v-4h8v4M8 16v-3M16 16v-3" /></>,
  kids: <><circle cx="12" cy="6" r="2.6" /><path d="M12 9v6M7 11.5h10M12 15l-3 5M12 15l3 5" /></>,
  picking: <><path d="M12 8c-4-2-7 1-6 5.5S10 21 12 20c2 1 5-2 6-6.5S16 6 12 8Z" /><path d="M12 8c0-2 1-4 3.5-5" /></>,
  rose: <><circle cx="12" cy="8.5" r="5" /><path d="M12 6.5a2 2 0 1 0 2 2M12 13.5V21M12 18c-3 0-4.5-1.5-5-3.5M12 19.5c2.5 0 4-1 4.5-3" /></>,
  drinks: <><path d="M5 9h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4ZM16 10.5h1.5a2.5 2.5 0 0 1 0 5H16M8.5 3.5v2M12.5 3.5v2" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></>,
  build: <><path d="M3.5 20h17M6 20V10l6-5 6 5v10M10 20v-5h4v5" /></>,
  grow: <><path d="M4 19h16M6 15l4-4 3 3 5.5-6M14.5 8h4v4" /></>,
  market: <><path d="M4 10v4h3l7 4V6L7 10ZM17.5 9a4.5 4.5 0 0 1 0 6" /></>,
};

/** Decorative line icon: always next to a text label. */
export default function Icon({ name, size = 22 }: { name: keyof typeof PATHS | string; size?: number }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {PATHS[name]}
    </svg>
  );
}
