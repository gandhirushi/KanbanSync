'use client';

import React from 'react';
import {
  PlusCircle,
  CheckCircle2,
  Clock,
  AlertTriangle,
  CalendarCheck2,
} from 'lucide-react';

interface BriefProductivitySummaryProps {
  createdInPeriod: number;
  completedInPeriod: number;
  completedOnTimeTasks: number;
  completedLateTasks: number;
  overdueTasks: number;
}

export function BriefProductivitySummary({
  createdInPeriod,
  completedInPeriod,
  completedOnTimeTasks,
  completedLateTasks,
  overdueTasks,
}: BriefProductivitySummaryProps) {
  const items = [
    {
      label: 'Tasks Created',
      value: createdInPeriod,
      icon: PlusCircle,
      color: 'text-indigo-600 dark:text-indigo-400',
      iconBg: 'bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400',
    },
    {
      label: 'Tasks Completed',
      value: completedInPeriod,
      icon: CheckCircle2,
      color: 'text-emerald-600 dark:text-emerald-400',
      iconBg: 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
    },
    {
      label: 'Completed On Time',
      value: completedOnTimeTasks,
      icon: CalendarCheck2,
      color: 'text-teal-600 dark:text-teal-400',
      iconBg: 'bg-teal-50 dark:bg-teal-500/10 text-teal-600 dark:text-teal-400',
    },
    {
      label: 'Completed Late',
      value: completedLateTasks,
      icon: Clock,
      color: 'text-amber-600 dark:text-amber-400',
      iconBg: 'bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400',
    },
    {
      label: 'Overdue Tasks',
      value: overdueTasks,
      icon: AlertTriangle,
      color: 'text-rose-600 dark:text-rose-400',
      iconBg: 'bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400',
    },
  ];

  return (
    <div className="rounded-2xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800/80 p-5 shadow-2xs space-y-4">
      <div>
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
          Brief Productivity Summary
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Creation, on-time delivery, and overdue performance for the selected date range
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0e131f] p-3.5"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {item.label}
                </span>
                <div className={`h-7 w-7 rounded-lg flex items-center justify-center ${item.iconBg}`}>
                  <Icon className="h-3.5 w-3.5" />
                </div>
              </div>
              <div className={`text-2xl font-extrabold tabular-nums ${item.color}`}>
                {item.value}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
