// File: lib/format-ph-time.ts
//
// One place for showing log times in Philippine time, whatever the
// timezone of the browser or device.
//
// The API can send created_at two ways:
//   "2026-12-11T02:51:00.000000Z"  → has a timezone, used as is
//   "2026-12-11 02:51:00"          → no timezone; the database stores UTC,
//                                    so it is read as UTC (SERVER_OFFSET)
// If plain times show 8 hours AHEAD after this change, the database stores
// Manila time instead: set SERVER_OFFSET to "+08:00".

export const PH_TIME_ZONE = "Asia/Manila";
const SERVER_OFFSET = "Z";

export function parseServerDate(value: string | null | undefined): Date | null {
  const v = String(value ?? "").trim();

  if (!v) return null;

  const hasZone = /(Z|[+-]\d{2}:?\d{2})$/i.test(v);
  const iso = v.replace(" ", "T");
  const d = new Date(hasZone ? iso : `${iso}${SERVER_OFFSET}`);

  return Number.isNaN(d.getTime()) ? null : d;
}

// "Dec 11, 2026, 10:51 AM"
export function formatPHTime(value: string | null | undefined): string {
  const d = parseServerDate(value);

  return d
    ? d.toLocaleString("en-PH", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: PH_TIME_ZONE,
      })
    : "—";
}
