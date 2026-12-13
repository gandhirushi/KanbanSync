'use client';

import React from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  XCircle,
  ShieldAlert,
  Loader2,
  Clock,
  Pencil,
  ExternalLink,
} from 'lucide-react';
import { AiPendingActionPreview } from '../../types/ai-assistant.types';

interface ActionConfirmationCardProps {
  action: AiPendingActionPreview;
  onConfirm: (executionId: string) => void;
  onReject: (executionId: string) => void;
  onEditAction?: (action: AiPendingActionPreview) => void;
  isConfirming?: boolean;
  isRejecting?: boolean;
}

export function ActionConfirmationCard({
  action,
  onConfirm,
  onReject,
  onEditAction,
  isConfirming,
  isRejecting,
}: ActionConfirmationCardProps) {
  const isAutomation = action.toolName === 'prepare_automation';
  const isPending = action.status === 'PENDING_CONFIRMATION';
  const isExecuted = action.status === 'EXECUTED' || action.status === 'CONFIRMED';
  const isRejected = action.status === 'REJECTED';
  const isExpired = action.status === 'EXPIRED';

  return (
    <div
      className={`mt-3 rounded-2xl border p-4 text-xs transition-all ${
        isExecuted
          ? 'bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30'
          : isRejected || isExpired
            ? 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700'
            : 'bg-amber-50/70 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          {isExecuted ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          ) : isRejected || isExpired ? (
            <Clock className="h-4 w-4 text-slate-500 shrink-0" />
          ) : (
            <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
          )}
          <div>
            <p className="font-bold text-slate-900 dark:text-white">
              {action.actionTitle}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
              {action.summary}
            </p>
          </div>
        </div>

        <span
          className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full shrink-0 ${
            isExecuted
              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
              : isRejected
                ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                : isExpired
                  ? 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
          }`}
        >
          {action.status.replace(/_/g, ' ')}
        </span>
      </div>

      <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 rounded-xl bg-white/80 dark:bg-[#0e131f]/80 border border-slate-200/60 dark:border-slate-800 p-3">
        {Object.entries(action.details || {}).map(([key, val]) => {
          if (val === null || val === undefined || val === '') return null;
          const display = Array.isArray(val) ? val.join(', ') : String(val);
          return (
            <div key={key} className="flex flex-col">
              <span className="text-[10px] font-semibold uppercase text-slate-400">
                {key}
              </span>
              <span className="text-xs font-medium text-slate-800 dark:text-slate-200 break-words">
                {display}
              </span>
            </div>
          );
        })}
      </div>

      {isPending && (
        <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={isConfirming || isRejecting}
            onClick={() => onReject(action.executionId)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131722] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold disabled:opacity-50"
          >
            {isRejecting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <XCircle className="h-3.5 w-3.5 text-rose-500" />
            )}
            Cancel
          </button>
          {isAutomation && onEditAction && action.automationDraft && (
            <button
              type="button"
              disabled={isConfirming || isRejecting}
              onClick={() => onEditAction(action)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 font-semibold disabled:opacity-50"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit Configuration
            </button>
          )}
          <button
            type="button"
            disabled={isConfirming || isRejecting}
            onClick={() => onConfirm(action.executionId)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white font-semibold shadow-xs disabled:opacity-50"
          >
            {isConfirming ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            {isAutomation ? 'Confirm and Create' : 'Confirm Action'}
          </button>
        </div>
      )}

      {isExecuted && isAutomation && action.automationId && (
        <div className="mt-3 pt-2.5 border-t border-emerald-200/70 dark:border-emerald-500/20 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="text-emerald-800 dark:text-emerald-300 font-medium">
            {action.nextRunAt
              ? `Next run: ${new Date(action.nextRunAt).toLocaleString()}`
              : 'Automation saved'}
          </span>
          <Link
            href={`/automations?id=${action.automationId}`}
            className="inline-flex items-center gap-1 font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            View Automation Details
            <ExternalLink className="h-3 w-3" />
          </Link>
        </div>
      )}
    </div>
  );
}
