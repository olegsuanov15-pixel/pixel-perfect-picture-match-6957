import { describe, expect, it } from 'vitest';
import { dayAgo, overDailyLimit, RELATIVE_MARKS_PER_DAY } from '@/lib/write-guard';

describe('Дневной предел', () => {
  it('считает сутки назад от текущего момента', () => {
    expect(dayAgo(Date.parse('2026-12-22T12:00:00.000Z'))).toBe('2026-12-21T12:00:00.000Z');
  });
  it('останавливает отправку на пределе', () => {
    expect(overDailyLimit(RELATIVE_MARKS_PER_DAY - 1, RELATIVE_MARKS_PER_DAY)).toBe(false);
    expect(overDailyLimit(RELATIVE_MARKS_PER_DAY, RELATIVE_MARKS_PER_DAY)).toBe(true);
  });
});
