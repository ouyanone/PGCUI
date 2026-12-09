/** PGC Cup event types and their default points multipliers (design 2026-12-09). */
export const EVENT_TYPES: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'REGULAR', label: 'Regular' },
  { value: 'PLAYOFF', label: 'Playoff' },
  { value: 'PRACTICE', label: 'Practice' },
];

const DEFAULTS: Record<string, number> = { REGULAR: 1, PLAYOFF: 3, PRACTICE: 0 };

export function defaultMultiple(type: string | undefined | null): number {
  return DEFAULTS[type ?? 'REGULAR'] ?? 1;
}

export function isPractice(e: { eventType?: string | null }): boolean {
  return e?.eventType === 'PRACTICE';
}

/** A short badge for event lists; null for a plain regular event (×1). */
export function cupBadge(e: { eventType?: string | null; pointMultiple?: number | null }): string | null {
  const type = e?.eventType ?? 'REGULAR';
  const multiple = e?.pointMultiple ?? defaultMultiple(type);
  if (type === 'PRACTICE') return 'Practice';
  if (type === 'PLAYOFF') return `Playoff ×${multiple}`;
  return multiple === 1 ? null : `×${multiple}`;
}
