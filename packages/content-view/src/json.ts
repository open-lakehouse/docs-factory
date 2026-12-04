/**
 * A render-data property: a JSON string in the bundle's hast, or the value
 * itself when a host passes it already parsed. Null when missing or invalid,
 * so the construct falls back instead of failing the page.
 */
export function parseProp<T>(value: unknown): T | null {
  if (value == null || value === "") return null;
  if (typeof value !== "string") return value as T;
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}
