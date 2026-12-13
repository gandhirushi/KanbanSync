'use client';

import React from 'react';
import {
  CheckCircle2,
  XCircle,
  Clock,
  Loader2,
  Mail,
  Users,
  Calendar,
  Play,
  Pencil,
  Trash2,
} from 'lucide-react';
import {
  AutomationExecutionLog,
  AutomationRecord,
} from '../../types/automation.types';

interface AutomationDetailPanelProps {
  automation: AutomationRecord;
  executions: AutomationExecutionLog[];
  isExecutionsLoading?: boolean;
  isRunning?: boolean;
  onRunNow: (id: string) => void;
  onEdit: (automation: AutomationRecord) => void;
  onDelete: (automation: AutomationRecord) => void;
  onToggle: (automation: AutomationRecord) => void;
}

export function AutomationDetailPanel({
  automation,
  executions,
  isExecutionsLoading,
  isRunning,
  onRunNow,
  onEdit,
  onDelete,
  onToggle,
}: AutomationDetailPanelProps) {
  const sections = automation.actionConfig?.includeSections;
  const includedList = [
    sections?.completedTasks ? 'Completed tasks' : null,
    sections?.pendingTasks ? 'Pending tasks' : null,
    sections?.overdueTasks ? 'Overdue tasks' : null,
    sections?.memberProductivity ? 'Member-wise productivity' : null,
  ].filter(Boolean) as string[];

  return (
    <div className="rounded-3xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800/80 p-5 space-y-5 shadow-2xs">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              {automation.name}
            </h2>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                automation.isEnabled
                  ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              {automation.isEnabled ? 'Enabled' : 'Paused'}
            </span>
          </div>
          {automation.description && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {automation.description}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onToggle(automation)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {automation.isEnabled ? 'Pause' : 'Enable'}
          </button>
          <button
            type="button"
            disabled={isRunning}
            onClick={() => onRunNow(automation.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold disabled:opacity-50"
          >
            {isRunning ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            Run Now
          </button>
          <button
            type="button"
            onClick={() => onEdit(automation)}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            title="Edit Automation"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(automation)}
            className="p-2 rounded-xl border border-rose-200 dark:border-rose-500/20 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10"
            title="Delete Automation"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Config Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div className="rounded-2xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200/70 dark:border-slate-800 p-3.5 space-y-1.5">
          <div className="flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-200">
            <Calendar className="h-3.5 w-3.5 text-indigo-500" />
            <span>Schedule</span>
          </div>
          <p className="text-slate-600 dark:text-slate-300">
            {automation.frequency} at {automation.executionTime} ({automation.timezone})
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Next run:{' '}
            <strong>
              {automation.nextRunAt
                ? new Date(automation.nextRunAt).toLocaleString()
                : 'Paused'}
            </strong>
          </p>
          {(automation.startDate || automation.endDate) && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Window: {automation.startDate || 'Now'} → {automation.endDate || 'Ongoing'}
            </p>
          )}
        </div>

        <div className="rounded-2xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200/70 dark:border-slate-800 p-3.5 space-y-1.5">
          <div className="flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-200">
            <Mail className="h-3.5 w-3.5 text-indigo-500" />
            <span>Delivery &amp; Content</span>
          </div>
          <p className="text-slate-600 dark:text-slate-300 truncate">
            To: <strong>{automation.recipients.join(', ')}</strong>
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <Users className="h-3 w-3" />
            CC: {automation.ccEmails.length > 0 ? automation.ccEmails.join(', ') : 'None'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Includes: {includedList.join(', ')}
          </p>
        </div>
      </div>

      {/* Execution History */}
      <div className="space-y-2.5">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Execution History
        </h3>

        {isExecutionsLoading ? (
          <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading history...
          </div>
        ) : executions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-500">
            No executions recorded yet. Click <strong>Run Now</strong> to test immediately.
          </div>
        ) : (
          <div className="space-y-2">
            {executions.map((exec) => (
              <div
                key={exec.id}
                className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0e131f] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2.5">
                  {exec.status === 'SUCCESS' ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                  ) : exec.status === 'FAILED' ? (
                    <XCircle className="h-4 w-4 text-rose-500 shrink-0" />
                  ) : (
                    <Clock className="h-4 w-4 text-amber-500 shrink-0" />
                  )}
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {exec.status} • {exec.triggerSource} (Attempt #{exec.attempt})
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Started {new Date(exec.startedAt).toLocaleString()} • Recipients:{' '}
                      {exec.recipientCount}
                      {exec.resultSummary?.simulated ? ' (SMTP simulation)' : ''}
                    </div>
                    {exec.errorMessage && (
                      <div className="text-[11px] text-rose-600 dark:text-rose-400 mt-0.5">
                        {exec.errorMessage}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
