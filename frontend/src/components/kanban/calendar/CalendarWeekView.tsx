'use client';

import React from 'react';
import { useDroppable } from '@dnd-kit/core';
import { Task, Column } from '../../../types/kanban.types';
import { CalendarDayInfo, getWeekDays } from './calendar-utils';
import { CalendarTaskCard } from './CalendarTaskCard';
import { Plus, Calendar as CalendarIcon } from 'lucide-react';
import { format } from 'date-fns';

interface CalendarWeekViewProps {
  currentDate: Date;
  tasksByDate: Record<string, Task[]>;
  columns: Column[];
  onTaskClick: (task: Task) => void;
  onSelectDate: (date: Date) => void;
  onQuickAddTask?: (date: Date) => void;
}

interface WeekDayColumnProps {
  day: CalendarDayInfo;
  tasks: Task[];
  columns: Column[];
  onTaskClick: (task: Task) => void;
  onSelectDate: (date: Date) => void;
  onQuickAddTask?: (date: Date) => void;
}

const WeekDayColumn = React.memo(function WeekDayColumn({
  day,
  tasks,
  columns,
  onTaskClick,
  onSelectDate,
  onQuickAddTask,
}: WeekDayColumnProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: `date-cell-${day.dateKey}`,
    data: {
      type: 'DateCell',
      dateKey: day.dateKey,
      date: day.date,
    },
  });

  return (
    <div
      ref={setNodeRef}
      className={`flex-1 flex flex-col min-w-[150px] border-r border-slate-200/80 dark:border-slate-800/80 last:border-r-0 transition-colors ${
        day.isToday ? 'bg-indigo-50/20 dark:bg-indigo-950/15' : 'bg-transparent'
      } ${
        isOver
          ? 'bg-indigo-50/80 dark:bg-indigo-950/40 ring-2 ring-indigo-500 ring-inset'
          : ''
      }`}
    >
      {/* Column Header */}
      <div
        className={`p-3 border-b border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between shrink-0 ${
          day.isToday
            ? 'bg-indigo-50/50 dark:bg-indigo-900/20'
            : 'bg-slate-50/60 dark:bg-[#10131d]/60'
        }`}
      >
        <button
          type="button"
          onClick={() => onSelectDate(day.date)}
          className="text-left group/btn"
          title="Open Day View"
        >
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 group-hover/btn:text-indigo-600 transition-colors">
            {format(day.date, 'EEE')}
          </div>
          <div
            className={`text-base font-bold ${
              day.isToday
                ? 'text-indigo-600 dark:text-indigo-400'
                : 'text-slate-800 dark:text-slate-100'
            }`}
          >
            {day.dayNumber}
          </div>
        </button>

        <div className="flex items-center gap-1">
          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
            {tasks.length}
          </span>
          {onQuickAddTask && (
            <button
              type="button"
              onClick={() => onQuickAddTask(day.date)}
              className="p-1 rounded-md text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-white dark:hover:bg-slate-800 transition-colors"
              title={`Add task for ${day.dateKey}`}
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Task List */}
      <div className="flex-1 p-2 space-y-2 overflow-y-auto">
        {tasks.length === 0 ? (
          <div className="h-28 flex flex-col items-center justify-center text-slate-400 dark:text-slate-600 text-center text-[11px] p-2">
            <span>No tasks</span>
          </div>
        ) : (
          tasks.map((task) => (
            <CalendarTaskCard
              key={task.id}
              task={task}
              columns={columns}
              onClick={onTaskClick}
              variant="detailed"
            />
          ))
        )}
      </div>
    </div>
  );
});

export const CalendarWeekView = React.memo(function CalendarWeekView({
  currentDate,
  tasksByDate,
  columns,
  onTaskClick,
  onSelectDate,
  onQuickAddTask,
}: CalendarWeekViewProps) {
  const weekDays = React.useMemo(() => getWeekDays(currentDate), [currentDate]);

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden border border-slate-200/80 dark:border-slate-800/80 rounded-2xl bg-white dark:bg-[#131722]/80 backdrop-blur-md shadow-2xs">
      <div className="flex-1 flex overflow-x-auto">
        {weekDays.map((day) => (
          <WeekDayColumn
            key={day.dateKey}
            day={day}
            tasks={tasksByDate[day.dateKey] || []}
            columns={columns}
            onTaskClick={onTaskClick}
            onSelectDate={onSelectDate}
            onQuickAddTask={onQuickAddTask}
          />
        ))}
      </div>
    </div>
  );
});
