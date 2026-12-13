import { BadRequestException } from '@nestjs/common';
import { ReportPeriodType } from '../../shared/enums/report-period-type.enum';
import {
  formatDateKeyInTimeZone,
  getTimeZoneDayBounds,
  normalizeTimeZone,
} from '../../notifications/utils/timezone.util';

export interface ResolvedReportPeriod {
  type: ReportPeriodType;
  key: string;
  label: string;
  startDate: Date;
  endDate: Date;
  timeZone: string;
  isClosed: boolean;
  bucketDates: string[];
}

function parseLocalDateParts(dateKey: string): { year: number; month: number; day: number } {
  const [y, m, d] = dateKey.split('-').map((n) => parseInt(n, 10));
  return { year: y, month: m, day: d };
}

function addCalendarDays(dateKey: string, days: number): string {
  const { year, month, day } = parseLocalDateParts(dateKey);
  const dt = new Date(Date.UTC(year, month - 1, day + days));
  return `${String(dt.getUTCFullYear()).padStart(4, '0')}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function getIsoWeekKey(year: number, month: number, day: number): string {
  const date = new Date(Date.UTC(year, month - 1, day));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function enumerateDateKeys(startKey: string, endInclusiveKey: string): string[] {
  const result: string[] = [];
  let cursor = startKey;
  let guard = 0;
  while (cursor <= endInclusiveKey && guard < 367) {
    result.push(cursor);
    cursor = addCalendarDays(cursor, 1);
    guard += 1;
  }
  return result;
}

function formatReadableDate(dateKey: string): string {
  const { year, month, day } = parseLocalDateParts(dateKey);
  const dt = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

/**
 * Resolves exact UTC [startDate, endDate) bounds and canonical period key
 * for DAILY, WEEKLY, MONTHLY, and CUSTOM report periods in the configured timezone.
 */
export function resolveReportPeriod(params: {
  period: ReportPeriodType;
  referenceDate?: string;
  startDate?: string;
  endDate?: string;
  timeZone?: string;
  now?: Date;
}): ResolvedReportPeriod {
  const tz = normalizeTimeZone(params.timeZone);
  const now = params.now ?? new Date();

  if (params.period === ReportPeriodType.CUSTOM) {
    if (!params.startDate || !params.endDate) {
      throw new BadRequestException(
        'startDate and endDate are required when period is CUSTOM',
      );
    }
    const startParsed = new Date(params.startDate);
    const endParsed = new Date(params.endDate);
    if (Number.isNaN(startParsed.getTime()) || Number.isNaN(endParsed.getTime())) {
      throw new BadRequestException('Invalid startDate or endDate');
    }

    const startKey = formatDateKeyInTimeZone(startParsed, tz);
    const endKey = formatDateKeyInTimeZone(endParsed, tz);
    if (startKey > endKey) {
      throw new BadRequestException('startDate must be before or equal to endDate');
    }

    const startBounds = getTimeZoneDayBounds(startParsed, tz);
    const endBounds = getTimeZoneDayBounds(endParsed, tz);
    const bucketDates = enumerateDateKeys(startKey, endKey);

    if (bucketDates.length > 366) {
      throw new BadRequestException('Custom report range cannot exceed 366 days');
    }

    return {
      type: ReportPeriodType.CUSTOM,
      key: `custom:${startKey}_${endKey}`,
      label: `${formatReadableDate(startKey)} – ${formatReadableDate(endKey)}`,
      startDate: startBounds.startUtc,
      endDate: endBounds.endUtc,
      timeZone: tz,
      isClosed: endBounds.endUtc.getTime() <= now.getTime(),
      bucketDates,
    };
  }

  let refDate = now;
  if (params.referenceDate) {
    // Handle YYYY-MM-DD cleanly without UTC midnight shift
    const isoDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(params.referenceDate.trim());
    refDate = isoDateOnly
      ? new Date(`${params.referenceDate.trim()}T12:00:00Z`)
      : new Date(params.referenceDate);
    if (Number.isNaN(refDate.getTime())) {
      throw new BadRequestException('Invalid referenceDate');
    }
  }

  const refKey = formatDateKeyInTimeZone(refDate, tz);
  const { year, month, day } = parseLocalDateParts(refKey);

  if (params.period === ReportPeriodType.DAILY) {
    const bounds = getTimeZoneDayBounds(new Date(`${refKey}T12:00:00Z`), tz);
    return {
      type: ReportPeriodType.DAILY,
      key: refKey,
      label: formatReadableDate(refKey),
      startDate: bounds.startUtc,
      endDate: bounds.endUtc,
      timeZone: tz,
      isClosed: bounds.endUtc.getTime() <= now.getTime(),
      bucketDates: [refKey],
    };
  }

  if (params.period === ReportPeriodType.WEEKLY) {
    const utcDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    const diffToMonday = utcDay === 0 ? -6 : 1 - utcDay;
    const mondayKey = addCalendarDays(refKey, diffToMonday);
    const sundayKey = addCalendarDays(mondayKey, 6);

    const startBounds = getTimeZoneDayBounds(new Date(`${mondayKey}T12:00:00Z`), tz);
    const endBounds = getTimeZoneDayBounds(new Date(`${sundayKey}T12:00:00Z`), tz);
    const weekKey = getIsoWeekKey(year, month, day);

    return {
      type: ReportPeriodType.WEEKLY,
      key: weekKey,
      label: `${formatReadableDate(mondayKey)} – ${formatReadableDate(sundayKey)}`,
      startDate: startBounds.startUtc,
      endDate: endBounds.endUtc,
      timeZone: tz,
      isClosed: endBounds.endUtc.getTime() <= now.getTime(),
      bucketDates: enumerateDateKeys(mondayKey, sundayKey),
    };
  }

  // MONTHLY
  const firstDayKey = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`;
  const lastDayUtc = new Date(Date.UTC(year, month, 0));
  const lastDayKey = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(lastDayUtc.getUTCDate()).padStart(2, '0')}`;

  const startBounds = getTimeZoneDayBounds(new Date(`${firstDayKey}T12:00:00Z`), tz);
  const endBounds = getTimeZoneDayBounds(new Date(`${lastDayKey}T12:00:00Z`), tz);

  const monthLabel = new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, 15)));

  return {
    type: ReportPeriodType.MONTHLY,
    key: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`,
    label: monthLabel,
    startDate: startBounds.startUtc,
    endDate: endBounds.endUtc,
    timeZone: tz,
    isClosed: endBounds.endUtc.getTime() <= now.getTime(),
    bucketDates: enumerateDateKeys(firstDayKey, lastDayKey),
  };
}

/**
 * Returns the previous completed period's reference date for automated schedulers.
 */
export function getPreviousCompletedPeriodReference(
  period: ReportPeriodType.DAILY | ReportPeriodType.WEEKLY | ReportPeriodType.MONTHLY,
  now: Date = new Date(),
  timeZone?: string,
): Date {
  const tz = normalizeTimeZone(timeZone);
  const todayKey = formatDateKeyInTimeZone(now, tz);

  if (period === ReportPeriodType.DAILY) {
    const yesterdayKey = addCalendarDays(todayKey, -1);
    return new Date(`${yesterdayKey}T12:00:00Z`);
  }

  if (period === ReportPeriodType.WEEKLY) {
    const lastWeekKey = addCalendarDays(todayKey, -7);
    return new Date(`${lastWeekKey}T12:00:00Z`);
  }

  const { year, month } = parseLocalDateParts(todayKey);
  const prevMonthDate = new Date(Date.UTC(year, month - 2, 15, 12, 0, 0));
  return prevMonthDate;
}
