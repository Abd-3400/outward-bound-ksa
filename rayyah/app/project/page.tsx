import type { Metadata } from "next";
import Wizard from "@/components/Wizard";
import { MAKES_PHOTOS, PROVIDER } from "@/lib/server/provider";

// Read the provider setting when serving, so the page always matches the API.
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "مشروع مزرعتي | رَيّة" };

export default function Page() {
  return <Wizard provider={PROVIDER} makesPhotos={MAKES_PHOTOS} />;
}
