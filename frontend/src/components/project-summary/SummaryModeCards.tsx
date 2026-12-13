'use client';

import React from 'react';
import { Code2, Globe } from 'lucide-react';

export type SummaryGenerationMode = 'AI_RESEARCH' | 'AI_SCRIPT';

interface ModeItem {
  id: SummaryGenerationMode;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
}

const MODES: ModeItem[] = [
  {
    id: 'AI_RESEARCH',
    title: 'AI Research',
    icon: Globe,
  },
  {
    id: 'AI_SCRIPT',
    title: 'AI + Script',
    icon: Code2,
  },
];

interface SummaryModeCardsProps {
  selectedMode: SummaryGenerationMode;
  onSelectMode: (mode: SummaryGenerationMode) => void;
}

export function SummaryModeCards({
  selectedMode,
  onSelectMode,
}: SummaryModeCardsProps) {
  return (
    <div
      role="radiogroup"
      aria-label="Choose Summary Generation Mode"
      className="grid grid-cols-1 sm:grid-cols-2 gap-3.5"
    >
      {MODES.map((mode) => {
        const Icon = mode.icon;
        const isSelected = selectedMode === mode.id;

        return (
          <button
            key={mode.id}
            type="button"
            role="radio"
            aria-checked={isSelected}
            onClick={() => onSelectMode(mode.id)}
            className={`h-20 px-5 rounded-2xl border flex items-center justify-center gap-3 transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
              isSelected
                ? 'border-indigo-500 dark:border-indigo-400 bg-indigo-50/70 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 ring-2 ring-indigo-500/20 shadow-sm'
                : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#131722] text-slate-700 dark:text-slate-200 hover:border-indigo-300 dark:hover:border-indigo-500/40 hover:bg-slate-50/80 dark:hover:bg-[#171c2b]'
            }`}
          >
            <div
              className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                isSelected
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-[#0e131f] text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-4 w-4" />
            </div>
            <span className="text-sm font-bold tracking-tight">
              {mode.title}
            </span>
          </button>
        );
      })}
    </div>
  );
}
