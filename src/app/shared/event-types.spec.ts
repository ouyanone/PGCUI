import { cupBadge, defaultMultiple, EVENT_TYPES, isPractice } from './event-types';

describe('event types (PGC Cup points)', () => {
  it('lists the three types with labels', () => {
    expect(EVENT_TYPES.map(t => t.value)).toEqual(['REGULAR', 'PLAYOFF', 'PRACTICE']);
    expect(EVENT_TYPES.map(t => t.label)).toEqual(['Regular', 'Playoff', 'Practice']);
  });

  it('defaults: regular 1, playoff 3, practice 0', () => {
    expect(defaultMultiple('REGULAR')).toBe(1);
    expect(defaultMultiple('PLAYOFF')).toBe(3);
    expect(defaultMultiple('PRACTICE')).toBe(0);
    expect(defaultMultiple(undefined)).toBe(1);
  });

  it('badge: none for a plain regular event', () => {
    expect(cupBadge({ eventType: 'REGULAR', pointMultiple: 1 })).toBeNull();
    expect(cupBadge({})).toBeNull();
  });

  it('badge: playoff shows its multiplier, practice its name, other regulars their multiplier', () => {
    expect(cupBadge({ eventType: 'PLAYOFF', pointMultiple: 3 })).toBe('Playoff ×3');
    expect(cupBadge({ eventType: 'PRACTICE', pointMultiple: 0 })).toBe('Practice');
    expect(cupBadge({ eventType: 'REGULAR', pointMultiple: 2 })).toBe('×2');
    expect(cupBadge({ eventType: 'REGULAR', pointMultiple: 0 })).toBe('×0');
  });

  it('isPractice', () => {
    expect(isPractice({ eventType: 'PRACTICE' })).toBeTrue();
    expect(isPractice({ eventType: 'REGULAR' })).toBeFalse();
  });
});
