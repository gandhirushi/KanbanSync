import {
  getLocalDateParts,
  normalizeTimeZone,
  zonedDateTimeToUtc,
} from '../../notifications/utils/timezone.util';
import { resolveReportPeriod } from '../../reports/utils/report-period.util';
import { ReportPeriodType } from '../../shared/enums/report-period-type.enum';
import { ProjectSummaryType } from '../interfaces/project-summary.interface';

export interface ResolvedCodebaseDateRange {
  label: string;
  sinceDate: Date;
  untilDate: Date;
  timeZone: string;
  interpretedFromPrompt: boolean;
  includeUncommitted: boolean;
}

function addDaysToYmd(
  year: number,
  month: number,
  day: number,
  deltaDays: number,
): { year: number; month: number; day: number } {
  const dt = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return {
    year: dt.getUTCFullYear(),
    month: dt.getUTCMonth() + 1,
    day: dt.getUTCDate(),
  };
}

function formatYmd(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function hasTimeReferenceInPrompt(prompt?: string | null): boolean {
  if (!prompt) return false;
  return /\b(today|yesterday|last\s+\d+\s+days?|past\s+\d+\s+days?|last\s+week|this\s+week|last\s+month|this\s+month|last\s+\d+\s+weeks?|last\s+\d+\s+months?|since\s+\d{4}-\d{2}-\d{2}|\d{4}-\d{2}-\d{2}\s+(?:to|until|-|and)\s+\d{4}-\d{2}-\d{2}|recent|latest|earlier\s+this\s+week)\b/i.test(
    prompt,
  );
}

/**
 * Deterministically interprets natural-language date expressions from the user's prompt
 * in the configured IANA timezone. Returns null if no clear date expression was matched.
 */
export function resolveDeterministicCodebaseDateRange(
  prompt: string | null | undefined,
  timeZone: string,
  referenceInstant: Date = new Date(),
): ResolvedCodebaseDateRange | null {
  const raw = (prompt || '').trim();
  if (!raw) return null;

  const tz = normalizeTimeZone(timeZone);
  const nowParts = getLocalDateParts(referenceInstant, tz);

  // 1. Explicit YYYY-MM-DD to YYYY-MM-DD range
  const rangeMatch = raw.match(
    /\b(\d{4}-\d{2}-\d{2})\s*(?:to|through|until|and|-)\s*(\d{4}-\d{2}-\d{2})\b/i,
  );
  if (rangeMatch) {
    const startStr = rangeMatch[1];
    const endStr = rangeMatch[2];
    if (startStr <= endStr) {
      const [sy, sm, sd] = startStr.split('-').map(Number);
      const [ey, em, ed] = endStr.split('-').map(Number);
      const nextEnd = addDaysToYmd(ey, em, ed, 1);
      const sinceDate = zonedDateTimeToUtc(sy, sm, sd, 0, 0, tz);
      const untilDate = zonedDateTimeToUtc(
        nextEnd.year,
        nextEnd.month,
        nextEnd.day,
        0,
        0,
        tz,
      );
      const todayYmd = formatYmd(nowParts.year, nowParts.month, nowParts.day);
      return {
        label: `${startStr} to ${endStr}`,
        sinceDate,
        untilDate:
          untilDate.getTime() > referenceInstant.getTime()
            ? referenceInstant
            : untilDate,
        timeZone: tz,
        interpretedFromPrompt: true,
        includeUncommitted: endStr >= todayYmd,
      };
    }
  }

  // 2. "since YYYY-MM-DD"
  const sinceMatch = raw.match(/\bsince\s+(\d{4}-\d{2}-\d{2})\b/i);
  if (sinceMatch) {
    const [sy, sm, sd] = sinceMatch[1].split('-').map(Number);
    const sinceDate = zonedDateTimeToUtc(sy, sm, sd, 0, 0, tz);
    if (!Number.isNaN(sinceDate.getTime()) && sinceDate <= referenceInstant) {
      return {
        label: `Since ${sinceMatch[1]}`,
        sinceDate,
        untilDate: referenceInstant,
        timeZone: tz,
        interpretedFromPrompt: true,
        includeUncommitted: true,
      };
    }
  }

  // 3. "today"
  if (/\btoday(?:'s)?\b/i.test(raw)) {
    const sinceDate = zonedDateTimeToUtc(
      nowParts.year,
      nowParts.month,
      nowParts.day,
      0,
      0,
      tz,
    );
    return {
      label: `Today (${formatYmd(nowParts.year, nowParts.month, nowParts.day)})`,
      sinceDate,
      untilDate: referenceInstant,
      timeZone: tz,
      interpretedFromPrompt: true,
      includeUncommitted: true,
    };
  }

  // 4. "yesterday"
  if (/\byesterday(?:'s)?\b/i.test(raw)) {
    const yest = addDaysToYmd(nowParts.year, nowParts.month, nowParts.day, -1);
    const sinceDate = zonedDateTimeToUtc(yest.year, yest.month, yest.day, 0, 0, tz);
    const untilDate = zonedDateTimeToUtc(
      nowParts.year,
      nowParts.month,
      nowParts.day,
      0,
      0,
      tz,
    );
    return {
      label: `Yesterday (${formatYmd(yest.year, yest.month, yest.day)})`,
      sinceDate,
      untilDate,
      timeZone: tz,
      interpretedFromPrompt: true,
      includeUncommitted: false,
    };
  }

  // 5. "last N days" / "past N days"
  const daysMatch = raw.match(/\b(?:last|past)\s+(\d{1,3})\s+days?\b/i);
  if (daysMatch) {
    const days = Math.min(Math.max(parseInt(daysMatch[1], 10), 1), 365);
    const startParts = addDaysToYmd(
      nowParts.year,
      nowParts.month,
      nowParts.day,
      -(days - 1),
    );
    const sinceDate = zonedDateTimeToUtc(
      startParts.year,
      startParts.month,
      startParts.day,
      0,
      0,
      tz,
    );
    return {
      label: `Last ${days} day${days === 1 ? '' : 's'}`,
      sinceDate,
      untilDate: referenceInstant,
      timeZone: tz,
      interpretedFromPrompt: true,
      includeUncommitted: true,
    };
  }

  // 6. "last N weeks" / "past N weeks"
  const weeksMatch = raw.match(/\b(?:last|past)\s+(\d{1,2})\s+weeks?\b/i);
  if (weeksMatch) {
    const weeks = Math.min(Math.max(parseInt(weeksMatch[1], 10), 1), 52);
    const days = weeks * 7;
    const startParts = addDaysToYmd(
      nowParts.year,
      nowParts.month,
      nowParts.day,
      -(days - 1),
    );
    return {
      label: `Last ${weeks} week${weeks === 1 ? '' : 's'}`,
      sinceDate: zonedDateTimeToUtc(
        startParts.year,
        startParts.month,
        startParts.day,
        0,
        0,
        tz,
      ),
      untilDate: referenceInstant,
      timeZone: tz,
      interpretedFromPrompt: true,
      includeUncommitted: true,
    };
  }

  // 7. "last week" -> rolling 7 days up to now OR previous week?
  // Note: Users asking "what features were added last week" in dev summaries typically
  // mean either the previous calendar week or past 7 days; using rolling 7 days when
  // phrased "last week" vs "previous calendar week" — let's use previous 7 days including
  // full calendar week span (Mon-Sun of previous week, or if Monday, last 7 days) so
  // recent work is covered cleanly, OR previous calendar week + uncommitted? Let's check:
  // Actually previous calendar week (Mon..Sun) is unambiguous when someone asks "last week",
  // and "this week" covers current Mon..now. Let's make "last week" cover the previous
  // 7-day calendar week (Mon 00:00 to this Mon 00:00) AND note exact dates in period.label!
  if (/\blast\s+week\b/i.test(raw)) {
    const localDow = new Date(
      Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day),
    ).getUTCDay(); // 0=Sun..6=Sat
    const daysSinceMonday = localDow === 0 ? 6 : localDow - 1;
    const thisMonday = addDaysToYmd(
      nowParts.year,
      nowParts.month,
      nowParts.day,
      -daysSinceMonday,
    );
    const prevMonday = addDaysToYmd(
      thisMonday.year,
      thisMonday.month,
      thisMonday.day,
      -7,
    );
    const prevSunday = addDaysToYmd(
      thisMonday.year,
      thisMonday.month,
      thisMonday.day,
      -1,
    );
    return {
      label: `Last Week (${formatYmd(prevMonday.year, prevMonday.month, prevMonday.day)} – ${formatYmd(prevSunday.year, prevSunday.month, prevSunday.day)})`,
      sinceDate: zonedDateTimeToUtc(
        prevMonday.year,
        prevMonday.month,
        prevMonday.day,
        0,
        0,
        tz,
      ),
      untilDate: zonedDateTimeToUtc(
        thisMonday.year,
        thisMonday.month,
        thisMonday.day,
        0,
        0,
        tz,
      ),
      timeZone: tz,
      interpretedFromPrompt: true,
      includeUncommitted: false,
    };
  }

  // 8. "this week"
  if (/\bthis\s+week\b/i.test(raw)) {
    const localDow = new Date(
      Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day),
    ).getUTCDay();
    const daysSinceMonday = localDow === 0 ? 6 : localDow - 1;
    const thisMonday = addDaysToYmd(
      nowParts.year,
      nowParts.month,
      nowParts.day,
      -daysSinceMonday,
    );
    return {
      label: `This Week (since ${formatYmd(thisMonday.year, thisMonday.month, thisMonday.day)})`,
      sinceDate: zonedDateTimeToUtc(
        thisMonday.year,
        thisMonday.month,
        thisMonday.day,
        0,
        0,
        tz,
      ),
      untilDate: referenceInstant,
      timeZone: tz,
      interpretedFromPrompt: true,
      includeUncommitted: true,
    };
  }

  // 9. "last month" / "past month"
  if (/\b(?:last|past)\s+month\b/i.test(raw)) {
    const startParts = addDaysToYmd(
      nowParts.year,
      nowParts.month,
      nowParts.day,
      -29,
    );
    return {
      label: `Last 30 Days (${formatYmd(startParts.year, startParts.month, startParts.day)} – ${formatYmd(nowParts.year, nowParts.month, nowParts.day)})`,
      sinceDate: zonedDateTimeToUtc(
        startParts.year,
        startParts.month,
        startParts.day,
        0,
        0,
        tz,
      ),
      untilDate: referenceInstant,
      timeZone: tz,
      interpretedFromPrompt: true,
      includeUncommitted: true,
    };
  }

  // 10. "this month"
  if (/\bthis\s+month\b/i.test(raw)) {
    return {
      label: `This Month (since ${formatYmd(nowParts.year, nowParts.month, 1)})`,
      sinceDate: zonedDateTimeToUtc(nowParts.year, nowParts.month, 1, 0, 0, tz),
      untilDate: referenceInstant,
      timeZone: tz,
      interpretedFromPrompt: true,
      includeUncommitted: true,
    };
  }

  return null;
}

/**
 * Fallback range resolver using the Project Summary card's configured summaryType / custom dates.
 */
export function resolveFallbackSummaryDateRange(params: {
  summaryType: ProjectSummaryType;
  customStartDate?: string | null;
  customEndDate?: string | null;
  timeZone: string;
  referenceInstant?: Date;
}): ResolvedCodebaseDateRange {
  const now = params.referenceInstant ?? new Date();
  let period = ReportPeriodType.WEEKLY;
  if (params.summaryType === ProjectSummaryType.DAILY_ACTIVITY) {
    period = ReportPeriodType.DAILY;
  } else if (params.summaryType === ProjectSummaryType.MONTHLY_ACTIVITY) {
    period = ReportPeriodType.MONTHLY;
  } else if (params.summaryType === ProjectSummaryType.CUSTOM_DATE_RANGE) {
    period = ReportPeriodType.CUSTOM;
  }

  const resolved = resolveReportPeriod({
    period,
    startDate:
      period === ReportPeriodType.CUSTOM
        ? params.customStartDate || undefined
        : undefined,
    endDate:
      period === ReportPeriodType.CUSTOM
        ? params.customEndDate || undefined
        : undefined,
    timeZone: params.timeZone,
    now,
  });

  const untilDate =
    resolved.endDate.getTime() > now.getTime() ? now : resolved.endDate;

  return {
    label: resolved.label,
    sinceDate: resolved.startDate,
    untilDate,
    timeZone: resolved.timeZone,
    interpretedFromPrompt: false,
    includeUncommitted: resolved.endDate.getTime() >= now.getTime(),
  };
}
