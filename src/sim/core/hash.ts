// Sorted-key JSON that also enforces the plain-data rule for sim state (PLAN section 2).
function stableStringify(value: unknown, path: string): string {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`Non-finite number at ${path}: ${value}`);
    return JSON.stringify(value);
  }
  if (typeof value === 'string' || typeof value === 'boolean' || value === null) {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item, index) => stableStringify(item, `${path}[${index}]`)).join(',')}]`;
  }
  if (typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const record = value as Record<string, unknown>;
    const fields = Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key], `${path}.${key}`)}`);
    return `{${fields.join(',')}}`;
  }
  throw new Error(`State must be plain data, found ${typeof value} at ${path}`);
}

/** FNV-1a (32-bit) over sorted-key JSON. */
export function hashState(state: unknown): string {
  const text = stableStringify(state, 'state');
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
