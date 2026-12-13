'use client';

import React from 'react';
import Link from 'next/link';
import {
  Calendar,
  Clock,
  Eye,
  Play,
  Pencil,
  Trash2,
  Power,
  Bot,
  Code2,
  Loader2,
  CheckCircle2,
  AlertCircle,
  KanbanSquare,
  Building2,
} from 'lucide-react';
import {
  ProjectSummaryCard as ProjectSummaryCardType,
  SUMMARY_TYPE_LABELS,
} from '../../types/project-summary.types';

interface ProjectSummaryCardProps {
  card: ProjectSummaryCardType;
  isRunning?: boolean;
  isToggling?: boolean;
  onRunNow: (id: string) => void;
  onToggle: (card: ProjectSummaryCardType) => void;
  onDelete: (card: ProjectSummaryCardType) => void;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function ProjectSummaryCard({
  card,
  isRunning,
  isToggling,
  onRunNow,
  onToggle,
  onDelete,
}: ProjectSummaryCardProps) {
  const aiEnabled = Boolean(card.config?.aiConfig?.enabled);
  const hasPrompt = Boolean(card.config?.aiConfig?.prompt?.trim());
  const externalResearch = Boolean(card.config?.aiConfig?.includeExternalResearch);
  const scriptEnabled = Boolean(card.config?.scriptConfig?.enabled);
  const aiLabel = hasPrompt || externalResearch ? 'AI + Research' : 'AI';

  return (
    <div className="group rounded-3xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800/80 p-5 shadow-2xs hover:border-indigo-300/70 dark:hover:border-indigo-500/40 transition-all flex flex-col justify-between gap-4">
      <div className="space-y-3">
        {/* Top badges & Status */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-500/20">
              {SUMMARY_TYPE_LABELS[card.summaryType] || card.summaryType}
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                card.isEnabled
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                  : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
              }`}
            >
              {card.isEnabled ? 'Active' : 'Inactive'}
            </span>
          </div>

          {card.canEdit && (
            <button
              type="button"
              disabled={isToggling}
              onClick={() => onToggle(card)}
              title={card.isEnabled ? 'Disable summary' : 'Enable summary'}
              className={`p-1.5 rounded-xl border text-xs transition-colors disabled:opacity-50 ${
                card.isEnabled
                  ? 'border-emerald-200 dark:border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/10'
                  : 'border-slate-200 dark:border-slate-700 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Power className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Title & Description */}
        <div>
          <h3 className="text-base font-extrabold text-slate-900 dark:text-white line-clamp-1">
            {card.title}
          </h3>
          {card.description ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
              {card.description}
            </p>
          ) : (
            <p className="text-xs text-slate-400 dark:text-slate-500 italic mt-1">
              No description provided
            </p>
          )}
        </div>

        {/* Scope & Capability Tags */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-[#0e131f] border border-slate-200/70 dark:border-slate-800">
            <Building2 className="h-3 w-3 text-slate-400" />
            {card.workspace?.name || 'Workspace'}
          </span>
          {card.board && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-[#0e131f] border border-slate-200/70 dark:border-slate-800">
              <KanbanSquare className="h-3 w-3 text-slate-400" />
              {card.board.title}
            </span>
          )}
          {aiEnabled && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-purple-50 dark:bg-purple-500/10 text-purple-700 dark:text-purple-300 border border-purple-200/70 dark:border-purple-500/20">
              <Bot className="h-3 w-3" />
              {aiLabel}
            </span>
          )}
          {scriptEnabled && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-500/20">
              <Code2 className="h-3 w-3" />
              {card.config.scriptConfig.language}
            </span>
          )}
        </div>

        {/* Schedule & Run Metadata */}
        <div className="rounded-2xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200/70 dark:border-slate-800 p-3 space-y-1.5 text-[11px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
              <Clock className="h-3 w-3 text-indigo-500" />
              Next Run
            </span>
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              {!card.isEnabled
                ? 'Paused'
                : card.frequency === 'MANUAL'
                  ? 'Manual Only'
                  : formatDateTime(card.nextRunAt)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
              {card.lastStatus === 'FAILED' ? (
                <AlertCircle className="h-3 w-3 text-rose-500" />
              ) : (
                <CheckCircle2 className="h-3 w-3 text-emerald-500" />
              )}
              Last Run
            </span>
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              {formatDateTime(card.lastRunAt)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
              <Calendar className="h-3 w-3 text-slate-400" />
              Created
            </span>
            <span className="text-slate-600 dark:text-slate-300">
              {formatDateTime(card.createdAt)}
            </span>
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-1.5">
          <Link
            href={`/project-summary/${card.id}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-2xs transition-colors"
          >
            <Eye className="h-3.5 w-3.5" />
            View Summary
          </Link>

          {card.canRun && (
            <button
              type="button"
              disabled={isRunning}
              onClick={() => onRunNow(card.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
            >
              {isRunning ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-500" />
              ) : (
                <Play className="h-3.5 w-3.5 text-indigo-500" />
              )}
              Run Now
            </button>
          )}
        </div>

        {card.canEdit && (
          <div className="flex items-center gap-1">
            <Link
              href={`/project-summary/${card.id}/edit`}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              title="Edit Summary"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => onDelete(card)}
              className="p-2 rounded-xl border border-rose-200 dark:border-rose-500/20 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
              title="Delete Summary"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
