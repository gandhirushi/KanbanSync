'use client';

import React from 'react';
import { Columns3, List, Table2, Calendar } from 'lucide-react';
import { BoardViewType } from '../../types/kanban.types';

interface BoardViewSwitcherProps {
  activeView: BoardViewType;
  onChange: (view: BoardViewType) => void;
}

const VIEW_OPTIONS: Array<{
  id: BoardViewType;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
}> = [
  {
    id: 'KANBAN',
    label: 'Kanban',
    icon: Columns3,
    description: 'Drag-and-drop columns board',
  },
  {
    id: 'LIST',
    label: 'List',
    icon: List,
    description: 'Structured expandable task list',
  },
  {
    id: 'TABLE',
    label: 'Table',
    icon: Table2,
    description: 'Spreadsheet-style task table',
  },
  {
    id: 'CALENDAR',
    label: 'Calendar',
    icon: Calendar,
    description: 'Due date calendar and timeline',
  },
];

export function BoardViewSwitcher({ activeView, onChange }: BoardViewSwitcherProps) {
  return (
    <div
      role="tablist"
      aria-label="Board view selector"
      className="inline-flex items-center p-0.5 rounded-xl bg-slate-100/90 dark:bg-[#0c0d12]/90 border border-slate-200/80 dark:border-slate-800/80 shadow-2xs shrink-0"
    >
      {VIEW_OPTIONS.map((option) => {
        const Icon = option.icon;
        const isActive = activeView === option.id;

        return (
          <button
            key={option.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            title={`${option.label} View — ${option.description}`}
            onClick={() => onChange(option.id)}
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-[10px] text-xs font-semibold transition-all duration-150 ${
              isActive
                ? 'bg-white dark:bg-[#181d2a] text-indigo-600 dark:text-indigo-400 shadow-xs ring-1 ring-slate-200/80 dark:ring-slate-700/80'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/50 dark:hover:bg-slate-800/40'
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden md:inline">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
