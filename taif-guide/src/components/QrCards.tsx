"use client";
import { useEffect, useState } from "react";
import { Printer } from "lucide-react";
import { LANDMARKS } from "@/lib/data";

export function QrCards() {
  const [codes, setCodes] = useState<Record<string, string>>({});
  useEffect(() => { import("qrcode").then(async ({ default: QR }) => setCodes(Object.fromEntries(await Promise.all(LANDMARKS.map(async (p) => [p.id, await QR.toDataURL(`${location.origin}/place/${p.id}`, { width: 480, margin: 2, color: { dark: "#1d4732" } })] as const))))); }, []);
  return (
    <div className="wrap stack" style={{ maxWidth: 900 }}><div className="row between"><h1>رموز QR للمعالم</h1><button className="btn btn-line btn-sm no-print" onClick={() => print()}><Printer size={17} aria-hidden />طباعة</button></div>
      <p className="muted no-print">امسح الرمز بكاميرا الجوال أو من صفحة الكاميرا لتفتح القصة مباشرة.</p>
      <div className="qr-grid">{LANDMARKS.map((p) => <div className="card" key={p.id} style={{ textAlign: "center" }}>{codes[p.id] && <img src={codes[p.id]} alt={`رمز QR لصفحة ${p.name}`} />}<h3>{p.name}</h3></div>)}</div></div>
  );
}
