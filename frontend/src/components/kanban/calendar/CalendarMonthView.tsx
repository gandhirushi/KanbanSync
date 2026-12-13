'use client';

import React, { useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { Task, Column } from '../../../types/kanban.types';
import { CalendarDayInfo, getMonthDays } from './calendar-utils';
import { CalendarTaskCard } from './CalendarTaskCard';
import { X, Calendar as CalendarIcon, Plus } from 'lucide-react';

interface CalendarMonthViewProps {
  currentDate: Date;
  tasksByDate: Record<string, Task[]>;
  columns: Column[];
  onTaskClick: (task: Task) => void;
  onSelectDate: (date: Date) => void;
  onQuickAddTask?: (date: Date) => void;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MAX_VISIBLE_TASKS = 3;

interface MonthDayCellProps {
  day: CalendarDayInfo;
  tasks: Task[];
  columns: Column[];
  onTaskClick: (task: Task) => void;
  onSelectDate: (date: Date) => void;
  onOpenMore: (day: CalendarDayInfo, tasks: Task[]) => void;
  onQuickAddTask?: (date: Date) => void;
}

const MonthDayCell = React.memo(function MonthDayCell({
  day,
  tasks,
  columns,
  onTaskClick,
  onSelectDate,
  onOpenMore,
  onQuickAddTask,
}: MonthDayCellProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: `date-cell-${day.dateKey}`,
    data: {
      type: 'DateCell',
      dateKey: day.dateKey,
      date: day.date,
    },
  });

  const visibleTasks = tasks.slice(0, MAX_VISIBLE_TASKS);
  const remainingCount = tasks.length - MAX_VISIBLE_TASKS;

  return (
    <div
      ref={setNodeRef}
      className={`group relative min-h-[110px] sm:min-h-[125px] p-1.5 flex flex-col border-b border-r border-slate-200/70 dark:border-slate-800/70 transition-colors ${
        day.isCurrentMonth
          ? 'bg-white dark:bg-[#131722]/60'
          : 'bg-slate-50/50 dark:bg-[#0f121a]/50 opacity-60 dark:opacity-40'
      } ${
        isOver
          ? 'bg-indigo-50/90 dark:bg-indigo-950/40 ring-2 ring-indigo-500 ring-inset z-10'
          : ''
      } ${day.isWeekend ? 'bg-slate-50/30 dark:bg-[#11141e]/40' : ''}`}
    >
      {/* Day Cell Header */}
      <div className="flex items-center justify-between mb-1 px-1">
        <button
          type="button"
          onClick={() => onSelectDate(day.date)}
          className={`h-6 w-6 rounded-full text-xs font-semibold flex items-center justify-center transition-all ${
            day.isToday
              ? 'bg-indigo-600 text-white font-bold shadow-xs shadow-indigo-600/30'
              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700/60'
          }`}
          title={`View ${day.dateKey}`}
        >
          {day.dayNumber}
        </button>

        {/* Quick Add Task on hover */}
        {onQuickAddTask && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onQuickAddTask(day.date);
            }}
            className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 transition-all"
            title={`Add task for ${day.dateKey}`}
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Task Stack */}
      <div className="flex-1 space-y-0.5 overflow-hidden">
        {visibleTasks.map((task) => (
          <CalendarTaskCard
            key={task.id}
            task={task}
            columns={columns}
            onClick={onTaskClick}
            variant="compact"
          />
        ))}

        {/* Overdue / More items indicator */}
        {remainingCount > 0 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenMore(day, tasks);
            }}
            className="w-full text-left px-1.5 py-0.5 rounded text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 transition-colors"
          >
            +{remainingCount} more
          </button>
        )}
      </div>
    </div>
  );
});

export const CalendarMonthView = React.memo(function CalendarMonthView({
  currentDate,
  tasksByDate,
  columns,
  onTaskClick,
  onSelectDate,
  onQuickAddTask,
}: CalendarMonthViewProps) {
  const [popoverDay, setPopoverDay] = useState<{ day: CalendarDayInfo; tasks: Task[] } | null>(
    null,
  );

  const days = React.useMemo(() => getMonthDays(currentDate), [currentDate]);

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden border border-slate-200/80 dark:border-slate-800/80 rounded-2xl bg-white dark:bg-[#131722]/80 backdrop-blur-md shadow-2xs">
      {/* Weekday Labels Header */}
      <div className="grid grid-cols-7 border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-50/80 dark:bg-[#10131d]/90 shrink-0">
        {WEEKDAYS.map((name, index) => (
          <div
            key={name}
            className={`py-2 text-center text-xs font-semibold ${
              index === 5 || index === 6
                ? 'text-slate-400 dark:text-slate-500'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {name}
          </div>
        ))}
      </div>

      {/* 7x5 or 7x6 Calendar Matrix Grid */}
      <div className="flex-1 grid grid-cols-7 auto-rows-fr overflow-y-auto">
        {days.map((day) => (
          <MonthDayCell
            key={day.dateKey}
            day={day}
            tasks={tasksByDate[day.dateKey] || []}
            columns={columns}
            onTaskClick={onTaskClick}
            onSelectDate={onSelectDate}
            onOpenMore={(d, t) => setPopoverDay({ day: d, tasks: t })}
            onQuickAddTask={onQuickAddTask}
          />
        ))}
      </div>

      {/* Overflow Modal / Popover when clicking "+N more" */}
      {popoverDay && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => setPopoverDay(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#181d2a] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[80vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Popover Header */}
            <div className="p-3.5 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between bg-slate-50/60 dark:bg-[#141824]/60">
              <div className="flex items-center gap-2">
                <CalendarIcon className="h-4 w-4 text-indigo-500" />
                <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                  {popoverDay.day.date.toLocaleDateString(undefined, {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                  })}
                </h4>
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-200/50">
                  {popoverDay.tasks.length} tasks
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPopoverDay(null)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Tasks list */}
            <div className="p-3 overflow-y-auto space-y-1.5 flex-1">
              {popoverDay.tasks.map((task) => (
                <CalendarTaskCard
                  key={task.id}
                  task={task}
                  columns={columns}
                  onClick={(t) => {
                    setPopoverDay(null);
                    onTaskClick(t);
                  }}
                  variant="detailed"
                />
              ))}
            </div>

            {/* Quick footer action to view in Day view */}
            <div className="p-2.5 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/30 dark:bg-[#141824]/30 text-center">
              <button
                type="button"
                onClick={() => {
                  const date = popoverDay.day.date;
                  setPopoverDay(null);
                  onSelectDate(date);
                }}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Open in Day View →
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
