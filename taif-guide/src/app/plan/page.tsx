import type { Metadata } from "next";
import { PlannerForm } from "@/components/PlannerForm";
export const metadata: Metadata = { title: "خطط رحلتك" };
export default function Page() { return <PlannerForm />; }
