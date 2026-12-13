'use client';

import React from 'react';
import { History, Eye, KanbanSquare, Clock } from 'lucide-react';
import { Board } from '../../types/kanban.types';
import { ReportSnapshotSummary } from '../../types/reports.types';

interface SnapshotsListProps {
  snapshots: ReportSnapshotSummary[];
  boards: Board[];
  selectedSnapshotId: string | null;
  isLoading: boolean;
  onOpenSnapshot: (snapshotId: string) => void;
}

export function SnapshotsList({
  snapshots,
  boards,
  selectedSnapshotId,
  isLoading,
  onOpenSnapshot,
}: SnapshotsListProps) {
  const boardTitleById = new Map(boards.map((b) => [b.id, b.title]));

  return (
    <div className="rounded-2xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800/80 shadow-2xs overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
            <History className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Saved Snapshots
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Point-in-time copies of report data saved for this workspace
            </p>
          </div>
        </div>
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          {snapshots.length} snapshot{snapshots.length !== 1 ? 's' : ''}
        </span>
      </div>

      {isLoading ? (
        <div className="p-5 space-y-2.5 animate-pulse">
          <div className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800/60" />
          <div className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800/60" />
        </div>
      ) : snapshots.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          No snapshots saved yet. Click <strong>Create Snapshot</strong> to save the current report data.
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
          {snapshots.map((snapshot) => {
            const isSelected = snapshot.id === selectedSnapshotId;
            const boardTitle = snapshot.boardId
              ? boardTitleById.get(snapshot.boardId) || 'Specific Board'
              : 'All Boards';

            return (
              <div
                key={snapshot.id}
                className={`px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                  isSelected
                    ? 'bg-indigo-50/70 dark:bg-indigo-500/10'
                    : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                }`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {snapshot.name || 'Untitled Snapshot'}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      <KanbanSquare className="h-3 w-3" />
                      {boardTitle}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <Clock className="h-3 w-3" />
                    <span>Saved {new Date(snapshot.createdAt).toLocaleString()}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenSnapshot(snapshot.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors shrink-0 ${
                    isSelected
                      ? 'bg-indigo-600 text-white'
                      : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0e131f] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Eye className="h-3.5 w-3.5" />
                  {isSelected ? 'Viewing' : 'Open Snapshot'}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
