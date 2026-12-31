import type { Metadata } from "next";
import { CameraView } from "@/components/CameraView";
export const metadata: Metadata = { title: "الكاميرا" };
export default function Page() { return <CameraView />; }
