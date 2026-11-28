import { createHash } from 'node:crypto';

/**
 * Produces a deterministic JSON string with recursively sorted object keys
 * so logically identical structures always yield the exact same SHA-256 digest.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const serialized = entries.map(
    ([key, val]) => `${JSON.stringify(key)}:${canonicalJson(val)}`
  );
  return `{${serialized.join(',')}}`;
}

export function sha256Canonical(payload: unknown): string {
  return createHash('sha256').update(canonicalJson(payload), 'utf8').digest('hex');
}
