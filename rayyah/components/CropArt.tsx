import type { ReactNode } from "react";
import type { CROP_ART } from "@/lib/visit";

const LEAF = "#4c5a2c", LEAF_2 = "#7b8a4b";
const ART: Record<(typeof CROP_ART)[number], { back: string; label: string; draw: ReactNode }> = {
  rose: {
    back: "#f8e3e8",
    label: "أيقونة ورد طائفي",
    draw: (
      <>
        <path d="M100 96v46" stroke={LEAF} strokeWidth="5" strokeLinecap="round" />
        <path d="M100 124c-9-17-26-21-38-16 5 14 22 23 38 16Z" fill={LEAF_2} /><path d="M100 134c8-15 24-19 36-13-5 13-21 20-36 13Z" fill={LEAF} />
        {[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx="100" cy="41" rx="20" ry="19" fill="#e28aa6" transform={`rotate(${a} 100 62)`} />)}
        {[36, 108, 180, 252, 324].map((a) => <ellipse key={a} cx="100" cy="48" rx="14" ry="14" fill="#cf5f86" transform={`rotate(${a} 100 62)`} />)}
        <circle cx="100" cy="62" r="13" fill="#b63f68" />
        <path d="M93 62a7 7 0 1 1 7 7c-7 0-11-5-11-10" fill="none" stroke="#f8e3e8" strokeWidth="2.6" strokeLinecap="round" />
      </>
    ),
  },
  strawberry: {
    back: "#fbe7dc",
    label: "أيقونة فراولة",
    draw: (
      <>
        <path d="M100 56c22-16 50-4 46 24-3 25-26 52-46 62-20-10-43-37-46-62-4-28 24-40 46-24Z" fill="#c2362f" />
        <path d="M66 70c3-9 11-13 19-12" stroke="#e57c6c" strokeWidth="5" strokeLinecap="round" fill="none" />
        {[[80, 82], [100, 76], [120, 82], [88, 100], [112, 100], [100, 94], [100, 116], [72, 94], [128, 94]].map(([x, y]) => <ellipse key={`${x}-${y}`} cx={x} cy={y} rx="2.3" ry="3.6" fill="#f6dfa0" />)}
        <path d="M100 58c-10 8-24 8-33 1 7-7 15-9 21-8-3-5-3-10-1-14 7 1 11 6 13 11 2-5 6-10 13-11 2 4 2 9-1 14 6-1 14 1 21 8-9 7-23 7-33-1Z" fill={LEAF} />
        <path d="M100 48c0-9 4-16 11-21" stroke={LEAF} strokeWidth="5" strokeLinecap="round" fill="none" />
      </>
    ),
  },
  fruit: {
    back: "#eef1de",
    label: "أيقونة رمان وعنب وتين",
    draw: (
      <>
        {[[126, 74], [144, 74], [117, 90], [135, 90], [153, 90], [126, 106], [144, 106], [135, 122]].map(([x, y]) => <g key={`${x}-${y}`}><circle cx={x} cy={y} r="10.5" fill="#6b4a86" /><circle cx={x - 3} cy={y - 4} r="2.6" fill="#b9a0cd" /></g>)}
        <path d="M135 66V52" stroke={LEAF} strokeWidth="4.5" strokeLinecap="round" /><path d="M135 58c6-13 19-16 29-11-4 11-17 17-29 11Z" fill={LEAF_2} />
        <path d="M60 58 54 44l11 5 7-8 7 8 11-5-6 14Z" fill="#8c2a4c" /><circle cx="72" cy="93" r="36" fill="#b23a3f" />
        <path d="M50 80c4-9 11-13 18-14" stroke="#e08a80" strokeWidth="5" strokeLinecap="round" fill="none" />
        <path d="M74 78c14 2 20 12 17 24-3 10-13 15-23 12 9-10 11-23 6-36Z" fill="#fbe7dc" />
        {[[83, 88], [85, 98], [80, 107], [78, 96]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="4" fill="#8c2a4c" />)}
      </>
    ),
  },
};

/** Flat crop icon: stands in for a real photo and cannot be taken for one. */
export default function CropArt({ name }: { name: (typeof CROP_ART)[number] }) {
  const { back, label, draw } = ART[name];
  return <svg className="crop-art" viewBox="0 0 200 160" role="img" aria-label={label} style={{ background: back }}>{draw}</svg>;
}
