import {
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  format,
  addMonths,
  subMonths,
  addWeeks,
  subWeeks,
  addDays,
  subDays,
  isSameMonth,
  isSameDay,
  isToday,
  isPast,
  startOfDay,
  parseISO,
  isValid,
} from 'date-fns';
import { Task, Column } from '../../../types/kanban.types';

export type CalendarViewMode = 'MONTH' | 'WEEK' | 'DAY';

export interface CalendarDayInfo {
  date: Date;
  dateKey: string; // YYYY-MM-DD
  dayNumber: number;
  isCurrentMonth: boolean;
  isToday: boolean;
  isWeekend: boolean;
}

/**
 * Formats a Date object to local YYYY-MM-DD key for bucket mapping.
 */
export function formatDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Extracts the local YYYY-MM-DD date key from an ISO due date string.
 */
export function getTaskDateKey(dueDateString?: string | null): string | null {
  if (!dueDateString) return null;
  const parsed = parseISO(dueDateString);
  if (!isValid(parsed)) return null;
  return formatDateKey(parsed);
}

/**
 * Checks whether a column represents a completed / resolved status.
 */
export function isDoneColumn(column?: Column): boolean {
  if (!column) return false;
  const title = (column.title || '').trim().toLowerCase();
  return (
    title === 'done' ||
    title === 'completed' ||
    title === 'complete' ||
    title === 'closed' ||
    title === 'resolved'
  );
}

/**
 * Determines whether a task is overdue.
 * A task is overdue if its dueDate has passed relative to the start of today
 * and it is not currently placed in a completed column.
 */
export function isTaskOverdue(task: Task, columns?: Column[]): boolean {
  if (!task.dueDate || task.isArchived) return false;
  const parsed = parseISO(task.dueDate);
  if (!isValid(parsed)) return false;

  const todayStart = startOfDay(new Date());
  const dueDayStart = startOfDay(parsed);

  if (dueDayStart >= todayStart) {
    return false;
  }

  // Check if current column is a completed column
  if (columns && columns.length > 0) {
    const col = columns.find((c) => c.id === task.columnId);
    if (col && isDoneColumn(col)) {
      return false;
    }
  }

  return true;
}

/**
 * Extracts and sorts all overdue tasks from a given task list.
 */
export function getOverdueTasks(tasks: Task[], columns?: Column[]): Task[] {
  return tasks
    .filter((task) => isTaskOverdue(task, columns))
    .sort((a, b) => {
      const aTime = a.dueDate ? new Date(a.dueDate).getTime() : 0;
      const bTime = b.dueDate ? new Date(b.dueDate).getTime() : 0;
      return aTime - bTime;
    });
}

/**
 * Extracts all tasks that have no due date assigned.
 */
export function getUnscheduledTasks(tasks: Task[]): Task[] {
  return tasks.filter((task) => !task.dueDate && !task.isArchived);
}

/**
 * Groups a collection of tasks by their local YYYY-MM-DD date key.
 */
export function groupTasksByDate(tasks: Task[]): Record<string, Task[]> {
  const map: Record<string, Task[]> = {};

  tasks.forEach((task) => {
    if (!task.dueDate || task.isArchived) return;
    const key = getTaskDateKey(task.dueDate);
    if (!key) return;

    if (!map[key]) {
      map[key] = [];
    }
    map[key].push(task);
  });

  // Sort tasks in each date bucket by priority (URGENT > HIGH > MEDIUM > LOW) and position
  const priorityWeight: Record<string, number> = {
    URGENT: 4,
    HIGH: 3,
    MEDIUM: 2,
    LOW: 1,
  };

  Object.keys(map).forEach((key) => {
    map[key].sort((a, b) => {
      const pDiff = (priorityWeight[b.priority] || 0) - (priorityWeight[a.priority] || 0);
      if (pDiff !== 0) return pDiff;
      return a.position - b.position;
    });
  });

  return map;
}

/**
 * Generates the full 35 or 42 grid slots for the Month view.
 * Starts from Monday (weekStartsOn: 1).
 */
export function getMonthDays(currentDate: Date): CalendarDayInfo[] {
  const monthStart = startOfMonth(currentDate);
  const monthEnd = endOfMonth(monthStart);
  const calendarStart = startOfWeek(monthStart, { weekStartsOn: 1 });
  const calendarEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });

  const days = eachDayOfInterval({ start: calendarStart, end: calendarEnd });

  return days.map((date) => {
    const dayOfWeek = date.getDay();
    return {
      date,
      dateKey: formatDateKey(date),
      dayNumber: date.getDate(),
      isCurrentMonth: isSameMonth(date, monthStart),
      isToday: isToday(date),
      isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
    };
  });
}

/**
 * Generates the 7 days for the active Week view.
 * Starts from Monday (weekStartsOn: 1).
 */
export function getWeekDays(currentDate: Date): CalendarDayInfo[] {
  const weekStart = startOfWeek(currentDate, { weekStartsOn: 1 });
  const weekEnd = endOfWeek(weekStart, { weekStartsOn: 1 });

  const days = eachDayOfInterval({ start: weekStart, end: weekEnd });

  return days.map((date) => {
    const dayOfWeek = date.getDay();
    return {
      date,
      dateKey: formatDateKey(date),
      dayNumber: date.getDate(),
      isCurrentMonth: true,
      isToday: isToday(date),
      isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
    };
  });
}

/**
 * Formats the header title depending on the active view mode.
 */
export function getCalendarHeaderTitle(currentDate: Date, viewMode: CalendarViewMode): string {
  if (viewMode === 'MONTH') {
    return format(currentDate, 'MMMM yyyy');
  }

  if (viewMode === 'WEEK') {
    const start = startOfWeek(currentDate, { weekStartsOn: 1 });
    const end = endOfWeek(currentDate, { weekStartsOn: 1 });
    if (isSameMonth(start, end)) {
      return `${format(start, 'MMM d')} – ${format(end, 'd, yyyy')}`;
    }
    return `${format(start, 'MMM d')} – ${format(end, 'MMM d, yyyy')}`;
  }

  // DAY view
  return format(currentDate, 'EEEE, MMMM d, yyyy');
}

/**
 * Navigates forward in the current view mode.
 */
export function navigateNext(currentDate: Date, viewMode: CalendarViewMode): Date {
  if (viewMode === 'MONTH') return addMonths(currentDate, 1);
  if (viewMode === 'WEEK') return addWeeks(currentDate, 1);
  return addDays(currentDate, 1);
}

/**
 * Navigates backward in the current view mode.
 */
export function navigatePrev(currentDate: Date, viewMode: CalendarViewMode): Date {
  if (viewMode === 'MONTH') return subMonths(currentDate, 1);
  if (viewMode === 'WEEK') return subWeeks(currentDate, 1);
  return subDays(currentDate, 1);
}

/**
 * Given an existing task's due date (or undefined) and a new target calendar Date,
 * returns the new ISO string preserving any existing time of day or defaulting to 18:00 (end of workday).
 */
export function calculateNewDueDate(
  originalDueDateString: string | null | undefined,
  targetDate: Date,
): string {
  const year = targetDate.getFullYear();
  const month = targetDate.getMonth();
  const day = targetDate.getDate();

  let hours = 18;
  let minutes = 0;
  let seconds = 0;

  if (originalDueDateString) {
    const original = parseISO(originalDueDateString);
    if (isValid(original)) {
      hours = original.getHours();
      minutes = original.getMinutes();
      seconds = original.getSeconds();
    }
  }

  const result = new Date(year, month, day, hours, minutes, seconds);
  return result.toISOString();
}
