"use client";
import { useState } from "react";
import { FileDown, FileSpreadsheet } from "lucide-react";
import { downloadReport } from "@/lib/journey/client";
import { useToast } from "./ui";

/** PDF + Excel buttons for one report with the given filters. */
export function ExportButtons({ type, filters, compact = false }: { type: string; filters?: Record<string, string | number | undefined | null>; compact?: boolean }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const go = async (format: "pdf" | "xlsx") => {
    setBusy(format);
    try {
      await downloadReport({ type, format, ...(filters ?? {}) });
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="flex gap-2">
      <button className="btn-ghost btn-sm" disabled={!!busy} onClick={() => go("pdf")}>
        <FileDown className="h-4 w-4 text-danger" /> {busy === "pdf" ? "جارٍ الإنشاء…" : compact ? "PDF" : "تصدير PDF"}
      </button>
      <button className="btn-ghost btn-sm" disabled={!!busy} onClick={() => go("xlsx")}>
        <FileSpreadsheet className="h-4 w-4 text-forest" /> {busy === "xlsx" ? "جارٍ الإنشاء…" : compact ? "Excel" : "تصدير Excel"}
      </button>
    </div>
  );
}
