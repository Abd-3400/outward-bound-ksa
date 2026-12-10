import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "أوتوورد باوند السعودية — منصة وطنية للتعلّم التجريبي",
  description: "إدارة معدات المخيمات وتقييم المشاركين",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icons/icon-192.png", apple: "/icons/icon-192.png" },
  appleWebApp: { capable: true, title: "أوتوورد باوند", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#054B70",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
