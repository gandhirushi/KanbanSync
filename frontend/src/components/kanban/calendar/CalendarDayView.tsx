'use client';

import React from 'react';
import { useDroppable } from '@dnd-kit/core';
import { Task, Column } from '../../../types/kanban.types';
import { formatDateKey } from './calendar-utils';
import { CalendarTaskCard } from './CalendarTaskCard';
import { Calendar as CalendarIcon, Plus, CheckCircle2 } from 'lucide-react';
import { format, isToday } from 'date-fns';

interface CalendarDayViewProps {
  currentDate: Date;
  tasks: Task[];
  columns: Column[];
  onTaskClick: (task: Task) => void;
  onQuickAddTask?: (date: Date) => void;
}

export const CalendarDayView = React.memo(function CalendarDayView({
  currentDate,
  tasks,
  columns,
  onTaskClick,
  onQuickAddTask,
}: CalendarDayViewProps) {
  const dateKey = formatDateKey(currentDate);

  const { setNodeRef, isOver } = useDroppable({
    id: `date-cell-${dateKey}`,
    data: {
      type: 'DateCell',
      dateKey,
      date: currentDate,
    },
  });

  const today = isToday(currentDate);

  // Group tasks by column / status for this day
  const tasksByColumn = React.useMemo(() => {
    const map: Record<string, Task[]> = {};
    columns.forEach((col) => {
      map[col.id] = [];
    });

    tasks.forEach((t) => {
      if (map[t.columnId]) {
        map[t.columnId].push(t);
      } else {
        map[t.columnId] = [t];
      }
    });

    return map;
  }, [tasks, columns]);

  return (
    <div
      ref={setNodeRef}
      className={`flex-1 flex flex-col h-full overflow-hidden border border-slate-200/80 dark:border-slate-800/80 rounded-2xl bg-white dark:bg-[#131722]/80 backdrop-blur-md shadow-2xs transition-colors ${
        isOver
          ? 'bg-indigo-50/80 dark:bg-indigo-950/30 ring-2 ring-indigo-500'
          : ''
      }`}
    >
      {/* Day View Header */}
      <div className="p-4 border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-50/70 dark:bg-[#10131d]/70 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div
            className={`h-10 w-10 rounded-xl flex flex-col items-center justify-center font-bold text-xs ${
              today
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25'
                : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700'
            }`}
          >
            <span className="text-[9px] uppercase font-semibold leading-tight opacity-80">
              {format(currentDate, 'MMM')}
            </span>
            <span className="text-base leading-none">{format(currentDate, 'd')}</span>
          </div>

          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              {format(currentDate, 'EEEE, MMMM d, yyyy')}
              {today && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-200/60 dark:border-indigo-500/20">
                  Today
                </span>
              )}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tasks.length} {tasks.length === 1 ? 'task' : 'tasks'} scheduled for this day
            </p>
          </div>
        </div>

        {onQuickAddTask && (
          <button
            type="button"
            onClick={() => onQuickAddTask(currentDate)}
            className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm shadow-indigo-600/20 transition-all hover:scale-[1.02]"
          >
            <Plus className="h-4 w-4" />
            <span>Add Task</span>
          </button>
        )}
      </div>

      {/* Main Content: Tasks grouped by column columns */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        {tasks.length === 0 ? (
          <div className="h-64 flex flex-col items-center justify-center text-center text-slate-400 dark:text-slate-500">
            <CheckCircle2 className="h-12 w-12 text-slate-300 dark:text-slate-700 mb-2" />
            <h4 className="text-sm font-bold text-slate-700 dark:text-slate-300">
              No tasks due on this date
            </h4>
            <p className="text-xs text-slate-500 mt-1 max-w-sm">
              Drag tasks from the Overdue Drawer or another day to schedule them for today.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {columns.map((column) => {
              const colTasks = tasksByColumn[column.id] || [];
              if (colTasks.length === 0) return null;

              return (
                <div
                  key={column.id}
                  className="rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-900/40 p-3 flex flex-col"
                >
                  {/* Status Group Header */}
                  <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-200/60 dark:border-slate-800/60">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: column.color || '#6366f1' }}
                      />
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        {column.title}
                      </span>
                    </div>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200/60 dark:border-slate-700/60">
                      {colTasks.length}
                    </span>
                  </div>

                  {/* Task List */}
                  <div className="space-y-2 flex-1">
                    {colTasks.map((task) => (
                      <CalendarTaskCard
                        key={task.id}
                        task={task}
                        columns={columns}
                        onClick={onTaskClick}
                        variant="detailed"
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
});
