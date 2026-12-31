import type { Metadata } from "next";
import { MapView } from "@/components/MapView";
export const metadata: Metadata = { title: "الخريطة" };
export default function Page() { return <MapView />; }
