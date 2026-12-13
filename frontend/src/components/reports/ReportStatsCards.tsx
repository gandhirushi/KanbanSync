'use client';

import React from 'react';
import { CheckCircle2, Clock, Layers, Loader } from 'lucide-react';
import { ReportDataPayload } from '../../types/reports.types';

interface ReportStatsCardsProps {
  stats: ReportDataPayload['taskStatistics'];
}

export function ReportStatsCards({ stats }: ReportStatsCardsProps) {
  const cards = [
    {
      label: 'Total Tasks',
      description: 'All active tasks',
      value: stats.totalTasks,
      icon: Layers,
      iconBg: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
      accent: 'text-slate-900 dark:text-white',
    },
    {
      label: 'Completed Tasks',
      description: 'Tasks finished',
      value: stats.completedTasks,
      icon: CheckCircle2,
      iconBg: 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
      accent: 'text-emerald-600 dark:text-emerald-400',
    },
    {
      label: 'Pending Tasks',
      description: 'Waiting to start',
      value: stats.pendingTasks,
      icon: Clock,
      iconBg: 'bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400',
      accent: 'text-amber-600 dark:text-amber-400',
    },
    {
      label: 'In Progress Tasks',
      description: 'Currently active',
      value: stats.inProgressTasks,
      icon: Loader,
      iconBg: 'bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400',
      accent: 'text-blue-600 dark:text-blue-400',
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.label}
            className="rounded-2xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800/80 p-5 shadow-2xs transition-colors"
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {card.label}
              </span>
              <div className={`h-9 w-9 rounded-xl flex items-center justify-center ${card.iconBg}`}>
                <Icon className="h-4.5 w-4.5" />
              </div>
            </div>
            <div className={`text-3xl font-extrabold tracking-tight ${card.accent}`}>
              {card.value}
            </div>
            <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
              {card.description}
            </p>
          </div>
        );
      })}
    </div>
  );
}
