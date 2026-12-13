import {
  formatDateKeyInTimeZone,
  getLocalDateParts,
  normalizeTimeZone,
  zonedDateTimeToUtc,
} from '../../notifications/utils/timezone.util';
import { getPreviousCompletedPeriodReference } from '../../reports/utils/report-period.util';
import { ReportPeriodType } from '../../shared/enums/report-period-type.enum';
import { AutomationEntity } from '../entities/automation.entity';
import { AutomationFrequency } from '../interfaces/automation.interface';

export interface AutomationTimingConfig {
  frequency: AutomationFrequency;
  executionTime: string;
  timezone: string;
  dayOfWeek?: number | null;
  dayOfMonth?: number | null;
  customDaysOfWeek?: number[] | null;
  customIntervalDays?: number | null;
  startDate?: string | null;
  endDate?: string | null;
}

function parseExecutionTime(raw: string): { hour: number; minute: number } {
  const [hStr, mStr] = (raw || '09:00').split(':');
  const hour = Math.min(23, Math.max(0, parseInt(hStr, 10) || 0));
  const minute = Math.min(59, Math.max(0, parseInt(mStr, 10) || 0));
  return { hour, minute };
}

function addCalendarDays(
  year: number,
  month: number,
  day: number,
  offsetDays: number,
): { year: number; month: number; day: number; dayOfWeek: number } {
  const dt = new Date(Date.UTC(year, month - 1, day + offsetDays));
  return {
    year: dt.getUTCFullYear(),
    month: dt.getUTCMonth() + 1,
    day: dt.getUTCDate(),
    dayOfWeek: dt.getUTCDay(),
  };
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function parseYyyyMmDd(raw: string): { year: number; month: number; day: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const [y, m, d] = raw.split('-').map((n) => parseInt(n, 10));
  return { year: y, month: m, day: d };
}

/**
 * Computes the next strictly-future UTC instant (`> fromDate`) matching the automation's
 * schedule, executionTime, timezone, and optional [startDate, endDate] bounds.
 * Returns `null` if `endDate` has already elapsed.
 */
export function computeAutomationNextRunAt(
  config: AutomationTimingConfig,
  fromDate: Date = new Date(),
): Date | null {
  if (config.frequency === AutomationFrequency.MANUAL) {
    return null;
  }
  const tz = normalizeTimeZone(config.timezone);
  const { hour, minute } = parseExecutionTime(config.executionTime);

  let effectiveFrom = fromDate;
  if (config.startDate) {
    const startParts = parseYyyyMmDd(config.startDate);
    if (startParts) {
      const startWindowUtc = zonedDateTimeToUtc(
        startParts.year,
        startParts.month,
        startParts.day,
        0,
        0,
        tz,
      );
      if (startWindowUtc.getTime() > effectiveFrom.getTime()) {
        // Subtract 1s so an exact 00:00 run on startDate still matches
        effectiveFrom = new Date(startWindowUtc.getTime() - 1000);
      }
    }
  }

  let endLimitUtc: Date | null = null;
  if (config.endDate) {
    const endParts = parseYyyyMmDd(config.endDate);
    if (endParts) {
      const nextAfterEnd = addCalendarDays(
        endParts.year,
        endParts.month,
        endParts.day,
        1,
      );
      // Exclusive end: 00:00 of day after endDate
      endLimitUtc = zonedDateTimeToUtc(
        nextAfterEnd.year,
        nextAfterEnd.month,
        nextAfterEnd.day,
        0,
        0,
        tz,
      );
      if (effectiveFrom.getTime() >= endLimitUtc.getTime()) {
        return null;
      }
    }
  }

  const localNow = getLocalDateParts(effectiveFrom, tz);
  const fromMs = effectiveFrom.getTime();
  let candidate: Date;

  if (config.frequency === AutomationFrequency.WEEKLY) {
    const targetDow =
      config.dayOfWeek !== null && config.dayOfWeek !== undefined
        ? ((config.dayOfWeek % 7) + 7) % 7
        : 1;
    const todayDow = new Date(
      Date.UTC(localNow.year, localNow.month - 1, localNow.day),
    ).getUTCDay();
    let daysAhead = (targetDow - todayDow + 7) % 7;

    let target = addCalendarDays(localNow.year, localNow.month, localNow.day, daysAhead);
    candidate = zonedDateTimeToUtc(
      target.year,
      target.month,
      target.day,
      hour,
      minute,
      tz,
    );

    if (candidate.getTime() <= fromMs) {
      daysAhead += 7;
      target = addCalendarDays(localNow.year, localNow.month, localNow.day, daysAhead);
      candidate = zonedDateTimeToUtc(
        target.year,
        target.month,
        target.day,
        hour,
        minute,
        tz,
      );
    }
  } else if (config.frequency === AutomationFrequency.MONTHLY) {
    const desiredDom = Math.min(31, Math.max(1, config.dayOfMonth ?? 1));
    const maxThisMonth = daysInMonth(localNow.year, localNow.month);
    const dayThisMonth = Math.min(desiredDom, maxThisMonth);
    candidate = zonedDateTimeToUtc(
      localNow.year,
      localNow.month,
      dayThisMonth,
      hour,
      minute,
      tz,
    );

    if (candidate.getTime() <= fromMs) {
      const nextMonth = localNow.month === 12 ? 1 : localNow.month + 1;
      const nextYear = localNow.month === 12 ? localNow.year + 1 : localNow.year;
      const maxNextMonth = daysInMonth(nextYear, nextMonth);
      const dayNextMonth = Math.min(desiredDom, maxNextMonth);
      candidate = zonedDateTimeToUtc(
        nextYear,
        nextMonth,
        dayNextMonth,
        hour,
        minute,
        tz,
      );
    }
  } else if (config.frequency === AutomationFrequency.CUSTOM) {
    const daysSet = new Set(
      (config.customDaysOfWeek || [])
        .map((d) => Number(d))
        .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6),
    );

    if (daysSet.size > 0) {
      let chosen: Date | null = null;
      for (let offset = 0; offset <= 14; offset += 1) {
        const target = addCalendarDays(
          localNow.year,
          localNow.month,
          localNow.day,
          offset,
        );
        if (!daysSet.has(target.dayOfWeek)) continue;
        const c = zonedDateTimeToUtc(
          target.year,
          target.month,
          target.day,
          hour,
          minute,
          tz,
        );
        if (c.getTime() > fromMs) {
          chosen = c;
          break;
        }
      }
      candidate =
        chosen ??
        zonedDateTimeToUtc(
          localNow.year,
          localNow.month,
          localNow.day,
          hour,
          minute,
          tz,
        );
    } else {
      const interval = Math.min(90, Math.max(1, config.customIntervalDays ?? 1));
      const todayCandidate = zonedDateTimeToUtc(
        localNow.year,
        localNow.month,
        localNow.day,
        hour,
        minute,
        tz,
      );
      if (todayCandidate.getTime() > fromMs) {
        candidate = todayCandidate;
      } else {
        const nextTarget = addCalendarDays(
          localNow.year,
          localNow.month,
          localNow.day,
          interval,
        );
        candidate = zonedDateTimeToUtc(
          nextTarget.year,
          nextTarget.month,
          nextTarget.day,
          hour,
          minute,
          tz,
        );
      }
    }
  } else {
    // DAILY
    candidate = zonedDateTimeToUtc(
      localNow.year,
      localNow.month,
      localNow.day,
      hour,
      minute,
      tz,
    );
    if (candidate.getTime() <= fromMs) {
      const tomorrow = addCalendarDays(localNow.year, localNow.month, localNow.day, 1);
      candidate = zonedDateTimeToUtc(
        tomorrow.year,
        tomorrow.month,
        tomorrow.day,
        hour,
        minute,
        tz,
      );
    }
  }

  if (endLimitUtc && candidate.getTime() >= endLimitUtc.getTime()) {
    return null;
  }

  return candidate;
}

/**
 * Resolves reporting period parameters for an automation run in its configured timezone.
 */
export function resolveAutomationReportingParams(
  automation: Pick<
    AutomationEntity,
    'boardId' | 'timezone' | 'frequency' | 'actionConfig'
  >,
  referenceInstant: Date = new Date(),
  isManual = false,
): {
  period: ReportPeriodType;
  boardId?: string;
  referenceDate?: string;
  startDate?: string;
  endDate?: string;
  timeZone: string;
} {
  const tz = normalizeTimeZone(automation.timezone);
  const period =
    automation.actionConfig?.reportPeriod || ReportPeriodType.DAILY;

  if (period === ReportPeriodType.CUSTOM) {
    const start = automation.actionConfig?.customReportStartDate;
    const end = automation.actionConfig?.customReportEndDate;
    if (start && end) {
      return {
        period: ReportPeriodType.CUSTOM,
        boardId: automation.boardId || undefined,
        startDate: start,
        endDate: end,
        timeZone: tz,
      };
    }

    const endKey = formatDateKeyInTimeZone(referenceInstant, tz);
    const lookback =
      automation.frequency === AutomationFrequency.MONTHLY
        ? 30
        : automation.frequency === AutomationFrequency.WEEKLY
          ? 7
          : 1;
    const dt = new Date(referenceInstant.getTime() - lookback * 86400000);
    const startKey = formatDateKeyInTimeZone(dt, tz);
    return {
      period: ReportPeriodType.CUSTOM,
      boardId: automation.boardId || undefined,
      startDate: startKey,
      endDate: endKey,
      timeZone: tz,
    };
  }

  const refDate = isManual
    ? formatDateKeyInTimeZone(referenceInstant, tz)
    : formatDateKeyInTimeZone(
        getPreviousCompletedPeriodReference(period, referenceInstant, tz),
        tz,
      );

  return {
    period,
    boardId: automation.boardId || undefined,
    referenceDate: refDate,
    timeZone: tz,
  };
}
