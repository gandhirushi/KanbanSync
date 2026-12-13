import {
  AutomationFrequency,
} from '../interfaces/automation.interface';
import { computeAutomationNextRunAt } from './automation-schedule.util';

describe('computeAutomationNextRunAt', () => {
  it('computes the next daily execution strictly in the future in IANA timezone', () => {
    // 2026-12-03 03:00 UTC = 08:30 IST (Asia/Kolkata)
    const from = new Date('2026-12-03T03:00:00.000Z');
    const next = computeAutomationNextRunAt(
      {
        frequency: AutomationFrequency.DAILY,
        executionTime: '09:00',
        timezone: 'Asia/Kolkata',
      },
      from,
    );
    // 09:00 IST = 03:30 UTC on the same day
    expect(next?.toISOString()).toBe('2026-12-03T03:30:00.000Z');
  });

  it('respects startDate and endDate bounds', () => {
    const from = new Date('2026-12-01T10:00:00.000Z');
    const deferred = computeAutomationNextRunAt(
      {
        frequency: AutomationFrequency.DAILY,
        executionTime: '09:00',
        timezone: 'UTC',
        startDate: '2026-12-05',
        endDate: '2026-12-10',
      },
      from,
    );
    expect(deferred?.toISOString()).toBe('2026-12-05T09:00:00.000Z');

    const expired = computeAutomationNextRunAt(
      {
        frequency: AutomationFrequency.DAILY,
        executionTime: '09:00',
        timezone: 'UTC',
        startDate: '2026-12-01',
        endDate: '2026-12-02',
      },
      new Date('2026-12-03T00:00:00.000Z'),
    );
    expect(expired).toBeNull();
  });

  it('computes custom weekday schedules accurately', () => {
    // 2026-12-03 is Thursday (dayOfWeek = 4)
    const from = new Date('2026-12-03T10:00:00.000Z');
    const next = computeAutomationNextRunAt(
      {
        frequency: AutomationFrequency.CUSTOM,
        executionTime: '09:00',
        timezone: 'UTC',
        customDaysOfWeek: [1, 5], // Mon, Fri
      },
      from,
    );
    expect(next?.toISOString()).toBe('2026-12-04T09:00:00.000Z'); // Friday
  });
});
