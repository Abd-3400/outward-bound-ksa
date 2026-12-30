const fmt = new Intl.NumberFormat("ar-SA-u-nu-latn", { maximumFractionDigits: 1 });
export const num = (n: number) => fmt.format(n);
export const sar = (n: number) => `${num(n)} ر.س`;
/** Estimates are rounded so they do not look more precise than they are. */
export const roughSar = (n: number) => {
  const step = Math.abs(n) >= 100_000 ? 5000 : 1000;
  return sar(Math.round(n / step) * step || 0);
};

/** Turn ٠١٢ / ۰۱۲ and Arabic separators into plain digits. */
export const latinDigits = (s: string) =>
  s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/٫/g, ".")
    .replace(/[٬،,\s]/g, "");

export function parseNumber(s: string): number | null {
  const t = latinDigits(s);
  return /^\d*\.?\d+$|^\d+\.$/.test(t) ? Number(t) : null;
}

/** Numbers in generated copy that do not appear in the facts we supplied. */
export function unsupportedNumbers(text: string, facts: string): string[] {
  const find = (s: string) =>
    (s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/٫/g, ".").match(/\d[\d.,٬]*/g) ?? []).map((n) =>
      n.replace(/[,٬]/g, "").replace(/\.$/, ""),
    );
  const known = new Set(find(facts));
  return [...new Set(find(text))].filter((n) => !known.has(n));
}
