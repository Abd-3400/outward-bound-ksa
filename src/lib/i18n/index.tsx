"use client";
/**
 * Arabic / English interface switch. The app is written in Arabic; in English mode a DOM translator swaps every
 * interface string found in the dictionary (text, placeholders, titles, aria-labels) and flips the page to LTR.
 * Data typed by users (names, notes…) is never translated. The choice is kept per device.
 */
import { useEffect, useState } from "react";
import en from "./en.json";

export type Lang = "ar" | "en";
const KEY = "obksa.lang";
const DICT = en as Record<string, string>;
const ATTRS = ["placeholder", "title", "aria-label"] as const;

export const getLang = (): Lang => { try { return localStorage.getItem(KEY) === "en" ? "en" : "ar"; } catch { return "ar"; } };
export function setLang(l: Lang) { try { localStorage.setItem(KEY, l); } catch { /* private mode */ } location.reload(); }

function tr(s: string): string | null {
  const t = s.trim();
  if (!t || !/[؀-ۿ]/.test(t)) return null;
  let v = DICT[t];
  if (v) return s.replace(t, v);
  // common decorations: trailing " *" (required), trailing "…", "Label: value"
  if (t.endsWith(" *") && (v = DICT[t.slice(0, -2).trim()])) return s.replace(t, `${v} *`);
  const m = /^(.+?):\s*(.+)$/.exec(t);
  if (m && DICT[m[1]] && DICT[m[2]]) return s.replace(t, `${DICT[m[1]]}: ${DICT[m[2]]}`);
  return null;
}
const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "CODE", "PRE"]);
function walk(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) { const p = root.parentElement; if (p && !SKIP.has(p.tagName) && !p.closest("[data-no-i18n],[contenteditable]")) { const v = tr(root.nodeValue ?? ""); if (v != null) root.nodeValue = v; } return; }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const el = root as Element;
  if (SKIP.has(el.tagName) || el.closest("[data-no-i18n]")) return;
  for (const a of ATTRS) { const x = el.getAttribute(a); if (x) { const v = tr(x); if (v != null) el.setAttribute(a, v); } }
  const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n: Node | null = tw.nextNode();
  while (n) {
    if (n.nodeType === Node.TEXT_NODE) walk(n);
    else for (const a of ATTRS) { const e = n as Element; const x = e.getAttribute(a); if (x) { const v = tr(x); if (v != null) e.setAttribute(a, v); } }
    n = tw.nextNode();
  }
}

/** Mount once (in the providers): applies English mode when chosen. */
export function I18nRuntime() {
  useEffect(() => {
    if (getLang() !== "en") return;
    const html = document.documentElement;
    html.lang = "en"; html.dir = "ltr";
    walk(document.body);
    const t0 = document.title; const tt = tr(t0); if (tt) document.title = tt;
    const mo = new MutationObserver((ms) => {
      for (const m of ms) {
        if (m.type === "characterData") walk(m.target);
        else if (m.type === "attributes") walk(m.target);
        else m.addedNodes.forEach((n) => walk(n));
      }
    });
    mo.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS] });
    return () => mo.disconnect();
  }, []);
  return null;
}

/** Small switch for the header / login page. */
export function LangToggle({ className = "", ...rest }: { className?: string; "data-tour"?: string }) {
  const [cur, setCur] = useState<Lang>("ar");
  useEffect(() => setCur(getLang()), []);
  return (
    <button type="button" data-no-i18n {...rest} className={className} onClick={() => setLang(cur === "en" ? "ar" : "en")} aria-label={cur === "en" ? "التبديل إلى العربية" : "Switch to English"}>
      {cur === "en" ? "العربية" : "English"}
    </button>
  );
}
