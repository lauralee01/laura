import {
  buildGroundedDateTimeContext,
  formatLocalDateIso,
  resolveUserTimeZone,
} from './datetime-context';

describe('datetime-context', () => {
  it('falls back when user timezone is missing', () => {
    expect(resolveUserTimeZone(null)).toBe('America/Chicago');
    expect(resolveUserTimeZone('  ')).toBe('America/Chicago');
    expect(resolveUserTimeZone('Europe/London')).toBe('Europe/London');
  });

  it('formats a local ISO date in the given zone', () => {
    const at = new Date('2026-06-15T18:00:00.000Z');
    expect(formatLocalDateIso('UTC', at)).toBe('2026-06-15');
  });

  it('includes grounded today / timezone in the chat context block', () => {
    const block = buildGroundedDateTimeContext('America/New_York');
    expect(block).toContain('IANA timezone: America/New_York');
    expect(block).toContain("Today's date:");
    expect(block).toContain('Current local datetime:');
    expect(block).toMatch(/days are left in the year/i);
  });
});
