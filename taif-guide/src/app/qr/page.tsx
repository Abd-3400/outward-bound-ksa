import type { Metadata } from "next";
import { QrCards } from "@/components/QrCards";
export const metadata: Metadata = { title: "رموز QR" };
export default function Page() { return <QrCards />; }
