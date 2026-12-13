import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { format, isPast, isToday, isTomorrow } from 'date-fns';
import { TaskPriority } from '../types/kanban.types';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDueDate(dateString: string | null | undefined): {
  text: string;
  isOverdue: boolean;
} {
  if (!dateString) return { text: '', isOverdue: false };

  const date = new Date(dateString);
  const overdue = isPast(date) && !isToday(date);

  if (isToday(date)) return { text: 'Today', isOverdue: false };
  if (isTomorrow(date)) return { text: 'Tomorrow', isOverdue: false };

  return {
    text: format(date, 'MMM d'),
    isOverdue: overdue,
  };
}

export function getPriorityBadge(priority: TaskPriority) {
  switch (priority) {
    case 'URGENT':
      return {
        label: 'Urgent',
        className: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25 font-semibold',
        dotColor: 'bg-rose-500',
      };
    case 'HIGH':
      return {
        label: 'High',
        className: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25 font-semibold',
        dotColor: 'bg-amber-500',
      };
    case 'MEDIUM':
      return {
        label: 'Medium',
        className: 'bg-yellow-500/10 text-yellow-700 dark:text-yellow-400 border-yellow-500/25 font-semibold',
        dotColor: 'bg-yellow-500',
      };
    case 'LOW':
    default:
      return {
        label: 'Low',
        className: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20 font-medium',
        dotColor: 'bg-slate-400',
      };
  }
}
