import { describe, expect, it } from 'vitest';

import { getVipAutoDisablePickerValue, getVipAutoDisableTime } from './vipAutoDisableTime';

describe('VIP auto-disable time', () => {
  it.each([
    ['2026-01-12', '2026-01-13T01:30:00.000Z'],
    ['2026-07-12', '2026-07-13T00:30:00.000Z'],
  ])('uses the venue offset on event date %s', (eventDate, expected) => {
    const pickerTime = new Date(2000, 0, 1, 20, 30, 45);
    expect(getVipAutoDisableTime(eventDate, pickerTime, 'America/New_York')).toBe(expected);
  });

  it('starts at midnight on the event date', () => {
    expect(getVipAutoDisableTime('2026-07-12', new Date(2000, 0, 1), 'America/New_York')).toBe(
      '2026-07-12T04:00:00.000Z',
    );
  });

  it('displays the stored UTC time in venue local time', () => {
    const value = getVipAutoDisablePickerValue('2026-07-13T00:30:00.000Z', 'America/New_York');
    expect(value.getHours()).toBe(20);
    expect(value.getMinutes()).toBe(30);
  });
});
