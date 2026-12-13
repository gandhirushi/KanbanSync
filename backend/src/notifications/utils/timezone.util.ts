export interface TimeZoneDayBounds {
  /** Local calendar date in YYYY-MM-DD format within the configured timezone */
  dateKey: string;
  /** Inclusive UTC start instant (00:00:00.000 local time) */
  startUtc: Date;
  /** Exclusive UTC end instant (00:00:00.000 next day local time) */
  endUtc: Date;
  /** Validated IANA timezone identifier */
  timeZone: string;
}

interface LocalDateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

/**
 * Validates and normalizes an IANA timezone string, falling back to 'UTC' if invalid.
 */
export function normalizeTimeZone(timeZone?: string | null): string {
  const candidate = (timeZone || '').trim();
  if (!candidate) {
    return 'UTC';
  }

  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return 'UTC';
  }
}

export function getLocalDateParts(date: Date, timeZone: string): LocalDateParts {
  const tz = normalizeTimeZone(timeZone);
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(date);
  const lookup = (type: Intl.DateTimeFormatPartTypes): number => {
    const found = parts.find((p) => p.type === type);
    return found ? parseInt(found.value, 10) : 0;
  };

  const rawHour = lookup('hour');

  return {
    year: lookup('year'),
    month: lookup('month'),
    day: lookup('day'),
    hour: rawHour === 24 ? 0 : rawHour,
    minute: lookup('minute'),
    second: lookup('second'),
  };
}

function getTimeZoneOffsetMs(instantMs: number, timeZone: string): number {
  const parts = getLocalDateParts(new Date(instantMs), timeZone);
  const localAsUtcMs = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
    0,
  );
  // Floor instantMs to whole seconds so sub-second precision never skews offset calculation
  const flooredInstantMs = Math.floor(instantMs / 1000) * 1000;
  return localAsUtcMs - flooredInstantMs;
}

export function zonedDateTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const tz = normalizeTimeZone(timeZone);
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const offset1 = getTimeZoneOffsetMs(utcGuess, tz);
  const candidate1 = utcGuess - offset1;
  const offset2 = getTimeZoneOffsetMs(candidate1, tz);
  return new Date(utcGuess - offset2);
}

function zonedMidnightToUtc(
  year: number,
  month: number,
  day: number,
  timeZone: string,
): Date {
  return zonedDateTimeToUtc(year, month, day, 0, 0, timeZone);
}

/**
 * Formats a Date into YYYY-MM-DD in the given IANA timezone.
 */
export function formatDateKeyInTimeZone(date: Date, timeZone?: string): string {
  const tz = normalizeTimeZone(timeZone);
  const { year, month, day } = getLocalDateParts(date, tz);
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Returns the exact UTC [startUtc, endUtc) window corresponding to the local calendar day
 * of `referenceDate` in `timeZone` (DST-safe).
 */
export function getTimeZoneDayBounds(
  referenceDate: Date = new Date(),
  timeZone?: string,
): TimeZoneDayBounds {
  const tz = normalizeTimeZone(timeZone);
  const { year, month, day } = getLocalDateParts(referenceDate, tz);

  const dateKey = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const startUtc = zonedMidnightToUtc(year, month, day, tz);

  const nextCalendarDay = new Date(Date.UTC(year, month - 1, day + 1));
  const endUtc = zonedMidnightToUtc(
    nextCalendarDay.getUTCFullYear(),
    nextCalendarDay.getUTCMonth() + 1,
    nextCalendarDay.getUTCDate(),
    tz,
  );

  return {
    dateKey,
    startUtc,
    endUtc,
    timeZone: tz,
  };
}
