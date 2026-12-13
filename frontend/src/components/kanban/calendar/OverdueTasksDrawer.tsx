'use client';

import React from 'react';
import { Task, Column } from '../../../types/kanban.types';
import { CalendarTaskCard } from './CalendarTaskCard';
import { formatDueDate } from '../../../lib/utils';
import { AlertCircle, X, ChevronRight, CalendarCheck, Clock } from 'lucide-react';

interface OverdueTasksDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  overdueTasks: Task[];
  columns: Column[];
  onTaskClick: (task: Task) => void;
}

export const OverdueTasksDrawer = React.memo(function OverdueTasksDrawer({
  isOpen,
  onClose,
  overdueTasks,
  columns,
  onTaskClick,
}: OverdueTasksDrawerProps) {
  if (!isOpen) return null;

  return (
    <aside
      aria-label="Overdue Tasks Panel"
      className="fixed inset-y-0 right-0 z-40 w-80 sm:w-96 bg-white dark:bg-[#131722] border-l border-slate-200/90 dark:border-slate-800/90 shadow-2xl flex flex-col animate-in slide-in-from-right duration-200"
    >
      {/* Header */}
      <div className="p-4 border-b border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between gap-3 bg-rose-50/50 dark:bg-rose-950/20">
        <div className="flex items-center gap-2">
          <div className="h-7 w-7 rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/25 flex items-center justify-center shrink-0">
            <AlertCircle className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              Overdue Tasks
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-600 text-white">
                {overdueTasks.length}
              </span>
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Drag tasks onto the calendar to reschedule
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-800/80 transition-colors"
          title="Close drawer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Task List */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {overdueTasks.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-6 text-slate-400 dark:text-slate-500">
            <CalendarCheck className="h-10 w-10 text-emerald-500 mb-2 opacity-80" />
            <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300">
              All caught up!
            </h4>
            <p className="text-[11px] text-slate-500 mt-1 max-w-[200px]">
              No tasks are currently overdue in this board.
            </p>
          </div>
        ) : (
          overdueTasks.map((task) => {
            const dueInfo = formatDueDate(task.dueDate);
            return (
              <div key={task.id} className="relative group">
                <div className="mb-1 flex items-center justify-between text-[10px] font-semibold text-rose-600 dark:text-rose-400 px-1">
                  <span className="flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    Due: {dueInfo.text || 'Past Due'}
                  </span>
                  <span className="text-slate-400 text-[9px] group-hover:text-indigo-500 transition-colors">
                    Drag to calendar →
                  </span>
                </div>
                <CalendarTaskCard
                  task={task}
                  columns={columns}
                  onClick={onTaskClick}
                  variant="detailed"
                />
              </div>
            );
          })
        )}
      </div>

      {/* Footer Info */}
      <div className="p-3 border-t border-slate-200/80 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-900/40 text-[11px] text-slate-500 text-center">
        Tip: Dragging a task onto any date persists the new due date in PostgreSQL.
      </div>
    </aside>
  );
});
