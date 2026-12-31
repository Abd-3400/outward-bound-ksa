import type { Metadata, Viewport } from "next";
import "@fontsource/ibm-plex-sans-arabic/400.css";
import "@fontsource/ibm-plex-sans-arabic/500.css";
import "@fontsource/ibm-plex-sans-arabic/600.css";
import "@fontsource/ibm-plex-sans-arabic/700.css";
import "@fontsource/el-messiri/700.css";
import "./globals.css";
import { BottomNav, Header } from "@/components/Shell";
import { TripProvider } from "@/components/TripProvider";

export const metadata: Metadata = {
  title: { default: "مرشد الطائف", template: "%s | مرشد الطائف" },
  description: "أدخل وقتك وميزانيتك واهتمامك، واستلم برنامجًا واقعيًا في الطائف، ثم وجّه كاميرتك على المعلم واسمع قصته.",
};
export const viewport: Viewport = { themeColor: "#fdeef0", viewportFit: "cover" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="ar" dir="rtl"><body><TripProvider><Header /><main>{children}</main><BottomNav /></TripProvider></body></html>;
}
