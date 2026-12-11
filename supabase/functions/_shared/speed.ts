/** SmartGPS may send the speed as a number or as text ("45 km/h"); returns km/h, or null when there is no reading. */
export function normalizeSpeed(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const match = value.replace(",", ".").match(/-?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : null;
}
