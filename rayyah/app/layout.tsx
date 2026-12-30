import type { Metadata, Viewport } from "next";
import "@fontsource/el-messiri/arabic-600.css";
import "@fontsource/el-messiri/latin-600.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-400.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-600.css";
import "@fontsource/ibm-plex-sans-arabic/latin-400.css";
import "@fontsource/ibm-plex-sans-arabic/latin-600.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "رَيّة | مزرعتك وجهة، ومحصولك باقٍ",
  description: "تصوّر أولي لتحويل مزرعتك في الطائف إلى وجهة سياحية دون المساس بالمناطق المزروعة.",
  icons: { icon: "/icon.svg" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#4c5a2c" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
