"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Camera, House, ListChecks, Map } from "lucide-react";
import { Logo } from "./Art";

const TABS = [
  { href: "/", label: "الرئيسية", Icon: House, match: ["/"] }, { href: "/trip", label: "خطتي", Icon: ListChecks, match: ["/trip", "/plan"] },
  { href: "/map", label: "الخريطة", Icon: Map, match: ["/map"] }, { href: "/camera", label: "الكاميرا", Icon: Camera, match: ["/camera", "/place", "/qr"] },
];
export function Header() {
  return usePathname() === "/" ? null : <header className="top"><Link href="/"><Logo /> مرشد الطائف</Link></header>;
}
export function BottomNav() {
  const path = usePathname();
  return (
    <nav className="nav" aria-label="التنقل الرئيسي"><ul>
      {TABS.map(({ href, label, Icon, match }) => {
        const on = match.some((m) => (m === "/" ? path === "/" : path.startsWith(m)));
        return <li key={href}><Link href={href} aria-current={on ? "page" : undefined}><span><Icon size={23} aria-hidden /></span>{label}</Link></li>;
      })}
    </ul></nav>
  );
}
