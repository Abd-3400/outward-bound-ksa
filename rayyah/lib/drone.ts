// Read what a drone writes into its photos, to work out how much ground one
// photo covers. Everything here is optional: many apps strip this data.

export interface DroneInfo {
  altitudeM: number | null;
  focal35: number | null;
  /** -90 means the camera pointed straight down. */
  pitch: number | null;
}

export function readDroneInfo(buf: ArrayBuffer): DroneInfo {
  const text = new TextDecoder("latin1").decode(buf.slice(0, 400_000));
  const tag = (name: string) => {
    const m = text.match(new RegExp(`${name}(?:="|>)\\s*([+-]?\\d+(?:\\.\\d+)?)`));
    return m ? Number(m[1]) : null;
  };
  let focal35: number | null = null;
  try {
    focal35 = exifFocal35(new DataView(buf), text);
  } catch {
    // Truncated or unusual EXIF: treat it as missing.
  }
  return { altitudeM: tag("RelativeAltitude"), pitch: tag("GimbalPitchDegree"), focal35 };
}

function exifFocal35(v: DataView, text: string): number | null {
  const at = text.indexOf("Exif\0\0");
  if (at < 0) return null;
  const tiff = at + 6;
  const le = v.getUint16(tiff) === 0x4949;
  const find = (ifd: number, tag: number) => {
    const n = v.getUint16(ifd, le);
    for (let i = 0; i < n; i++) {
      const e = ifd + 2 + i * 12;
      if (v.getUint16(e, le) === tag) return e + 8;
    }
    return null;
  };
  const sub = find(tiff + v.getUint32(tiff + 4, le), 0x8769);
  if (sub === null) return null;
  const f = find(tiff + v.getUint32(sub, le), 0xa405);
  return f === null ? null : v.getUint16(f, le) || null;
}

/** Ground width in metres for a straight-down photo, or null when unknown. */
export function groundWidth(d: DroneInfo, w: number, h: number): number | null {
  if (!d.altitudeM || d.altitudeM < 3 || !d.focal35 || (d.pitch !== null && d.pitch > -80)) return null;
  const diagonal = (d.altitudeM * 43.27) / d.focal35;
  return (diagonal * w) / Math.hypot(w, h);
}
