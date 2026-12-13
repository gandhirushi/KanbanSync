'use client';

import React from 'react';
import { TrendingUp } from 'lucide-react';

interface TaskCompletionProgressProps {
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  inProgressTasks: number;
  completionPercentage: number;
}

export function TaskCompletionProgress({
  totalTasks,
  completedTasks,
  pendingTasks,
  inProgressTasks,
  completionPercentage,
}: TaskCompletionProgressProps) {
  const clampedPct = Math.min(100, Math.max(0, completionPercentage));

  return (
    <div className="rounded-2xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800/80 p-6 shadow-2xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
            <TrendingUp className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Task Completion Progress
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {completedTasks} completed out of {totalTasks} total task{totalTasks !== 1 ? 's' : ''}
            </p>
          </div>
        </div>

        <div className="flex items-baseline gap-1.5">
          <span className="text-2xl font-extrabold text-slate-900 dark:text-white">
            {clampedPct}%
          </span>
          <span className="text-xs font-medium text-slate-400">completed</span>
        </div>
      </div>

      {/* Simple Completion Progress Bar */}
      <div className="h-3.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
        <div
          className="h-full rounded-full bg-emerald-500 transition-all duration-500"
          style={{ width: `${clampedPct}%` }}
          aria-label={`Completion progress: ${clampedPct}%`}
        />
      </div>

      <div className="flex flex-wrap items-center gap-5 text-xs">
        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 inline-block" />
          <span>
            Completed: <strong className="text-slate-900 dark:text-white">{completedTasks}</strong>
          </span>
        </div>
        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-500 inline-block" />
          <span>
            Pending: <strong className="text-slate-900 dark:text-white">{pendingTasks}</strong>
          </span>
        </div>
        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
          <span className="h-2.5 w-2.5 rounded-full bg-blue-500 inline-block" />
          <span>
            In Progress: <strong className="text-slate-900 dark:text-white">{inProgressTasks}</strong>
          </span>
        </div>
      </div>
    </div>
  );
}
