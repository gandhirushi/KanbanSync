'use client';

import React, { useState, useEffect } from 'react';
import { X, Camera, Loader2, AlertCircle } from 'lucide-react';
import { ReportDataPayload } from '../../types/reports.types';
import {
  ReportQueryParams,
  useCreateReportSnapshotMutation,
} from '../../hooks/useReports';

interface CreateSnapshotModalProps {
  isOpen: boolean;
  workspaceId: string;
  report: ReportDataPayload;
  boardTitle?: string | null;
  queryParams: ReportQueryParams;
  onClose: () => void;
  onCreated?: (snapshotId: string) => void;
}

export function CreateSnapshotModal({
  isOpen,
  workspaceId,
  report,
  boardTitle,
  queryParams,
  onClose,
  onCreated,
}: CreateSnapshotModalProps) {
  const [name, setName] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const createMutation = useCreateReportSnapshotMutation(workspaceId);

  useEffect(() => {
    if (isOpen) {
      setName('');
      setErrorMessage(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    try {
      const trimmedName = name.trim();
      const created = await createMutation.mutateAsync({
        ...queryParams,
        ...(trimmedName ? { name: trimmedName } : {}),
      });
      onCreated?.(created.id);
      onClose();
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        'Failed to save snapshot. Please try again.';
      setErrorMessage(Array.isArray(msg) ? msg.join(', ') : msg);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131722] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
              <Camera className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Create Snapshot
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Save a copy of the current report data
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200/70 dark:border-slate-800 p-3 text-xs space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Workspace</span>
              <span className="font-semibold text-slate-900 dark:text-white">
                {report.workspace.name}
              </span>
            </div>
            {boardTitle && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Board</span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {boardTitle}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Period</span>
              <span className="font-semibold text-slate-900 dark:text-white">
                {report.period.label}
              </span>
            </div>
          </div>

          <div>
            <label
              htmlFor="snapshot-name-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Snapshot Name <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <input
              id="snapshot-name-input"
              type="text"
              maxLength={150}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Sprint 14 Weekly Review"
              className="w-full rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 px-3.5 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          {errorMessage && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 px-3 py-2.5 flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={createMutation.isPending}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-sm disabled:opacity-50 transition-colors"
            >
              {createMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Camera className="h-3.5 w-3.5" />
              )}
              Save Snapshot
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
