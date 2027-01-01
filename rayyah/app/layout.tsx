import type { Metadata, Viewport } from "next";
import "@fontsource/el-messiri/arabic-600.css";
import "@fontsource/el-messiri/latin-600.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-400.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-600.css";
import "@fontsource/ibm-plex-sans-arabic/latin-400.css";
import "@fontsource/ibm-plex-sans-arabic/latin-600.css";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://rayyah.vercel.app"),
  title: "رَيّة | من مزارع موسمية إلى وجهات للجميع",
  description: "دليل لزوار مزارع الطائف ومواسمها، وأداة تساعد المزارع على تصوّر مزرعته وجهةً دون المساس بالمزروع.",
  icons: { icon: "/icon.svg" },
  openGraph: { images: ["/img/og.jpg"], locale: "ar_SA", type: "website" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#4c5a2c" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" data-scroll-behavior="smooth">
      <body>{children}</body>
    </html>
  );
}
