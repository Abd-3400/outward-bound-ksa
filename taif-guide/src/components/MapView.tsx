"use client";
import "leaflet/dist/leaflet.css";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import { LocateFixed, Navigation, Route } from "lucide-react";
import { PLACES, getPlace } from "@/lib/data";
import { directionsUrl } from "@/lib/client";
import { formatTime } from "@/lib/format";
import { buildSchedule } from "@/lib/planner";
import type { Place } from "@/lib/types";
import { useTrip } from "./TripProvider";
import { TrialBadge, isTrial } from "./ui";

export function MapView() {
  const { trip, ready } = useTrip();
  const box = useRef<HTMLDivElement>(null), map = useRef<Leaflet.Map | null>(null), L = useRef<typeof Leaflet | null>(null);
  const layer = useRef<Leaflet.LayerGroup | null>(null), me = useRef<Leaflet.LayerGroup | null>(null), cards = useRef<Record<string, HTMLElement | null>>({});
  const [loaded, setLoaded] = useState(false), [active, setActive] = useState<string | null>(null), [msg, setMsg] = useState(""), [locating, setLocating] = useState(false);
  const planned = !!trip?.stopIds.length;
  const places: Place[] = planned ? trip.stopIds.map((id) => getPlace(id)!) : PLACES;
  const sched = planned ? buildSchedule(trip.stopIds, trip.prefs, trip.closedIds) : null;

  useEffect(() => {
    let dead = false;
    import("leaflet").then((m) => {
      if (dead || !box.current || map.current) return;
      const lib = (m as unknown as { default?: typeof Leaflet }).default ?? m; L.current = lib;
      const mp = lib.map(box.current, { zoomControl: false }).setView([21.27, 40.41], 11);
      lib.control.zoom({ position: "bottomleft" }).addTo(mp);
      lib.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' })
        .on("tileerror", () => setMsg("تعذر تحميل خلفية الخريطة؛ المواقع ظاهرة دونها.")).on("tileload", () => setMsg((x) => (x.startsWith("تعذر تحميل خلفية") ? "" : x))).addTo(mp);
      layer.current = lib.layerGroup().addTo(mp); me.current = lib.layerGroup().addTo(mp); map.current = mp; setLoaded(true);
    });
    return () => { dead = true; map.current?.remove(); map.current = null; };
  }, []);
  const key = places.map((p) => p.id).join();
  useEffect(() => {
    const lib = L.current, mp = map.current, g = layer.current;
    if (!loaded || !ready || !lib || !mp || !g) return;
    g.clearLayers();
    const pts = places.map((p) => [p.coords.lat, p.coords.lng] as [number, number]);
    if (planned) lib.polyline(pts, { color: "#b4285a", weight: 4, dashArray: "4 10", lineCap: "round" }).addTo(g);
    places.forEach((p, i) => lib.marker(pts[i], { title: p.name, alt: p.name, icon: lib.divIcon({ className: "", iconSize: planned ? [38, 38] : [28, 28], iconAnchor: planned ? [19, 44] : [14, 33], html: `<div class="pin${planned ? "" : " plain"}" data-id="${p.id}"><b>${planned ? i + 1 : ""}</b></div>` }) }).on("click", () => pick(p.id, false)).addTo(g));
    mp.fitBounds(lib.latLngBounds(pts), { padding: [54, 54], maxZoom: 14 });
  }, [loaded, ready, key, planned]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { box.current?.querySelectorAll<HTMLElement>(".pin").forEach((el) => el.classList.toggle("active", el.dataset.id === active)); }, [active]);

  function pick(id: string, fly = true) {
    setActive(id); const p = getPlace(id)!;
    if (fly) map.current?.flyTo([p.coords.lat, p.coords.lng], 14, { duration: 0.8 });
    else cards.current[id]?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }
  function locate() {
    if (!navigator.geolocation) return setMsg("متصفحك لا يدعم تحديد الموقع.");
    setLocating(true); setMsg("");
    navigator.geolocation.getCurrentPosition(({ coords: c }) => {
      setLocating(false); const lib = L.current, g = me.current; if (!lib || !g) return;
      const at: [number, number] = [c.latitude, c.longitude]; g.clearLayers();
      lib.circle(at, { radius: c.accuracy, color: "#1f6fd1", weight: 1, fillOpacity: 0.08 }).addTo(g);
      lib.marker(at, { title: "موقعي الحالي", icon: lib.divIcon({ className: "", iconSize: [20, 20], html: '<div class="me-dot"></div>' }) }).addTo(g);
      map.current?.flyTo(at, 13);
    }, (e) => { setLocating(false); setMsg(e.code === 1 ? "لم تسمح بالوصول إلى موقعك. يمكنك تفعيله من إعدادات المتصفح." : "تعذر تحديد موقعك الآن. حاول في مكان مفتوح."); }, { enableHighAccuracy: true, timeout: 10000 });
  }
  return (
    <div className="map-page">
      <h1 className="sr">خريطة الرحلة</h1>
      <div className="map-tools"><p className="map-note" role="status">{msg && <>{msg}<br /></>}{planned ? "الخط تقريبي ولا يمثل الطريق الفعلي، والمواقع تجريبية." : "كل الوجهات. المواقع تقريبية وتجريبية."}</p>
        <button className="btn btn-line btn-sm" onClick={locate} disabled={locating}><LocateFixed size={18} aria-hidden />{locating ? "نحدد…" : "موقعي"}</button></div>
      <div ref={box} className="map" role="region" aria-label="خريطة المحطات" />
      <div className="map-strip">
        {ready && !planned && <div className="card map-card"><b>لم تبنِ خطة بعد</b><Link className="btn btn-primary btn-sm" href="/plan">خطط رحلتك</Link></div>}
        {planned && places.length > 1 && <div className="card map-card" style={{ flexBasis: 170 }}><b>المسار كاملًا</b><a className="btn btn-green btn-sm" target="_blank" rel="noopener noreferrer" href={directionsUrl(places, trip!.prefs.transport)}><Route size={17} aria-hidden />الاتجاهات</a></div>}
        {ready && places.map((p, i) => (
          <article key={p.id} ref={(el) => { cards.current[p.id] = el; }} className={`card map-card${active === p.id ? " active" : ""}`}>
            <button onClick={() => pick(p.id)}><span className="badge num">{planned ? i + 1 : p.category}</span><b className="grow">{p.name}</b></button>
            <div className="row wrap-row small muted num">{sched ? formatTime(sched.stops[i].start) : p.area}{isTrial(p) && <TrialBadge />}</div>
            <a className="btn btn-line btn-sm" target="_blank" rel="noopener noreferrer" href={directionsUrl([p], trip?.prefs.transport)}><Navigation size={16} aria-hidden />الاتجاهات</a>
          </article>
        ))}
      </div>
    </div>
  );
}
