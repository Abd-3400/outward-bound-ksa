import type { Metadata } from "next";
import Booking from "@/components/Booking";

export const metadata: Metadata = { title: "صفحة حجز تجريبية | رَيّة", robots: { index: false } };

export default function Page() {
  return <Booking />;
}
