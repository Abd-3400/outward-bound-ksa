import type { Metadata } from "next";
import { TripView } from "@/components/TripView";
export const metadata: Metadata = { title: "خطتي" };
export default function Page() { return <TripView />; }
