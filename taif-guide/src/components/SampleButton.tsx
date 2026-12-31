"use client";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import { SAMPLE_PREFS } from "@/lib/data";
import { planByRules } from "@/lib/planner";
import { useTrip } from "./TripProvider";

/** المثال الجاهز يُحسب في المتصفح فورًا ولا يحتاج اتصالًا بالذكاء الاصطناعي. */
export function SampleButton() {
  const { setTrip } = useTrip(), router = useRouter();
  return <button className="btn btn-line" onClick={() => { setTrip(planByRules(SAMPLE_PREFS)); router.push("/trip"); }}><Sparkles size={20} aria-hidden />جرّب مثالًا جاهزًا</button>;
}
