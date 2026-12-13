'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FolderKanban,
  Globe,
  History,
  Layers,
  Loader2,
  Pencil,
  Play,
  Power,
  Sparkles,
} from 'lucide-react';
import {
  useProjectSummaryDetailQuery,
  useRunProjectSummaryNowMutation,
  useToggleProjectSummaryMutation,
} from '../../../../hooks/useProjectSummaries';
import {
  ProjectSummaryExecutionRecord,
  SUMMARY_TYPE_LABELS,
} from '../../../../types/project-summary.types';
import { SummaryResultViewer } from '../../../../components/project-summary/SummaryResultViewer';

function formatDuration(ms: number | null | undefined): string | null {
  if (ms === null || ms === undefined || ms < 0) return null;
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function getStatusBadge(status: string) {
  switch (status) {
    case 'SUCCESS':
      return {
        label: 'Success',
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/20',
        icon: <CheckCircle2 className="h-3.5 w-3.5" />,
      };
    case 'FAILED':
      return {
        label: 'Failed',
        cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/20',
        icon: <AlertTriangle className="h-3.5 w-3.5" />,
      };
    case 'PROCESSING':
      return {
        label: 'Running',
        cls: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:border-indigo-500/20',
        icon: <Loader2 className="h-3.5 w-3.5 animate-spin" />,
      };
    default:
      return {
        label: status,
        cls: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
        icon: <Clock className="h-3.5 w-3.5" />,
      };
  }
}

export default function ViewProjectSummaryPage() {
  const params = useParams<{ id: string }>();
  const summaryId = params?.id || null;
  const [expandedExecutionId, setExpandedExecutionId] = useState<string | null>(
    null,
  );
  const [showOutput, setShowOutput] = useState(false);
  const [sortOrder, setSortOrder] = useState<'latest' | 'oldest'>('latest');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const { data, isLoading, isError, error } = useProjectSummaryDetailQuery(
    summaryId,
    null,
  );
  const runNowMutation = useRunProjectSummaryNowMutation();
  const toggleMutation = useToggleProjectSummaryMutation();

  const handleRunNow = async () => {
    if (!summaryId) return;
    setFeedback(null);
    try {
      const outcome = await runNowMutation.mutateAsync(summaryId);
      setExpandedExecutionId(null);
      setFeedback({ type: 'success', message: outcome.message });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.response?.data?.message || 'Failed to generate summary.',
      });
    }
  };

  const handleToggle = async () => {
    if (!data?.summary) return;
    setFeedback(null);
    try {
      await toggleMutation.mutateAsync({
        id: data.summary.id,
        isEnabled: !data.summary.isEnabled,
      });
      setFeedback({
        type: 'success',
        message: `Summary is now ${!data.summary.isEnabled ? 'Active' : 'Inactive'}.`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.response?.data?.message || 'Unable to update status.',
      });
    }
  };

  const orderedExecutions: ProjectSummaryExecutionRecord[] = useMemo(() => {
    const list = [...(data?.executions || [])];
    list.sort((a, b) => {
      const diff =
        new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime();
      return sortOrder === 'oldest' ? diff : -diff;
    });
    return list;
  }, [data?.executions, sortOrder]);

  const newestExecutionId = useMemo(() => {
    const list = data?.executions || [];
    if (list.length === 0) return null;
    return list.reduce((newest, curr) =>
      new Date(curr.startedAt).getTime() > new Date(newest.startedAt).getTime()
        ? curr
        : newest,
    ).id;
  }, [data?.executions]);

  const featuredExecution: ProjectSummaryExecutionRecord | null = useMemo(() => {
    if (orderedExecutions.length === 0) return null;
    return (
      orderedExecutions.find(
        (e) => e.status === 'SUCCESS' && Boolean(e.resultSummary),
      ) || orderedExecutions[0]
    );
  }, [orderedExecutions]);

  if (isLoading) {
    return (
      <div className="p-8 flex items-center justify-center gap-2 text-xs text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
        Loading project summary...
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="p-8 max-w-3xl mx-auto space-y-4">
        <Link
          href="/project-summary"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Project Summary
        </Link>
        <div className="rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 p-4 text-xs text-rose-700 dark:text-rose-300">
          {(error as any)?.response?.data?.message ||
            'Unable to load this project summary.'}
        </div>
      </div>
    );
  }

  const { summary, executions } = data;
  const primaryResult = featuredExecution?.resultSummary || (executions.length === 0 ? data.latestResult : null);
  const featuredDuration = formatDuration(featuredExecution?.durationMs);
  const hasAnyOutput = Boolean(
    primaryResult || featuredExecution || executions.length > 0,
  );

  const toggleHistoryOutput = (executionId: string) => {
    setExpandedExecutionId((prev) =>
      prev === executionId ? null : executionId,
    );
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-6">
      {/* Header Card */}
      <div className="rounded-3xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-2xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div className="flex items-start gap-3">
            <Link
              href="/project-summary"
              aria-label="Back to Project Summary"
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 mt-0.5 transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                  {summary.title}
                </h1>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300">
                  {SUMMARY_TYPE_LABELS[summary.summaryType] || summary.summaryType}
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                    summary.isEnabled
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                      : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                >
                  {summary.isEnabled ? 'Active' : 'Inactive'}
                </span>
              </div>

              {summary.description && (
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-3xl">
                  {summary.description}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {summary.workspace?.name && (
                  <span className="inline-flex items-center gap-1.5">
                    <Layers className="h-3.5 w-3.5 text-slate-400" />
                    <strong className="font-semibold text-slate-700 dark:text-slate-200">
                      {summary.workspace.name}
                    </strong>
                  </span>
                )}
                {summary.board?.title && (
                  <span className="inline-flex items-center gap-1.5">
                    <FolderKanban className="h-3.5 w-3.5 text-slate-400" />
                    <strong className="font-semibold text-slate-700 dark:text-slate-200">
                      {summary.board.title}
                    </strong>
                  </span>
                )}
                {summary.frequency !== 'MANUAL' && summary.nextRunAt && (
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-slate-400" />
                    <span>
                      Next run: {new Date(summary.nextRunAt).toLocaleString()}
                    </span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {summary.canRun && (
              <button
                type="button"
                disabled={runNowMutation.isPending}
                onClick={handleRunNow}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold disabled:opacity-50 transition-colors"
              >
                {runNowMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                Run Now
              </button>
            )}
            {summary.canEdit && (
              <>
                <button
                  type="button"
                  disabled={toggleMutation.isPending}
                  onClick={handleToggle}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <Power className="h-3.5 w-3.5" />
                  {summary.isEnabled ? 'Disable' : 'Enable'}
                </button>
                <Link
                  href={`/project-summary/${summary.id}/edit`}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </Link>
              </>
            )}
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-2xl border px-4 py-3 flex items-center gap-2 text-xs ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/20 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/20 text-rose-800 dark:text-rose-200'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Output Controls (Visibility & Ordering) + Featured Output */}
      {hasAnyOutput ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800 px-4 py-2.5 shadow-2xs">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-bold text-slate-800 dark:text-slate-100">
                {sortOrder === 'latest' ? 'Latest Output' : 'Earliest Output'}
              </span>
              {featuredExecution && showOutput && (
                <span className="text-[11px]">
                  • <span className="capitalize">{featuredExecution.triggerSource.toLowerCase()}</span>
                  {featuredDuration ? ` • ${featuredDuration}` : ''}
                  {` • ${new Date(featuredExecution.startedAt).toLocaleString()}`}
                </span>
              )}
              {!showOutput && (
                <span className="text-[11px] text-slate-400">• Hidden</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {executions.length > 1 && (
                <div
                  role="group"
                  aria-label="Output sort order"
                  className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-[#0c0d12] p-0.5 border border-slate-200/80 dark:border-slate-800"
                >
                  <button
                    type="button"
                    onClick={() => setSortOrder('latest')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                      sortOrder === 'latest'
                        ? 'bg-white dark:bg-[#1a2030] text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    Latest First
                  </button>
                  <button
                    type="button"
                    onClick={() => setSortOrder('oldest')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                      sortOrder === 'oldest'
                        ? 'bg-white dark:bg-[#1a2030] text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    Oldest First
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowOutput((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c0d12] text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                {showOutput ? (
                  <>
                    <EyeOff className="h-3.5 w-3.5" />
                    <span>Hide Output</span>
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5" />
                    <span>Show Output</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {showOutput && (
            <>
              {primaryResult ? (
                <SummaryResultViewer
                  key={featuredExecution?.id || sortOrder}
                  result={primaryResult}
                  fallbackIncludedSections={summary.config?.includeSections}
                />
              ) : featuredExecution && featuredExecution.status === 'FAILED' ? (
                <div className="rounded-3xl bg-rose-50/80 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 p-6 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-bold text-rose-700 dark:text-rose-300">
                      <AlertTriangle className="h-4 w-4" />
                      <span>
                        {sortOrder === 'latest'
                          ? 'Latest Execution Failed'
                          : 'Earliest Execution Failed'}
                      </span>
                    </div>
                    <span className="text-[11px] text-rose-600/80 dark:text-rose-300/80">
                      {new Date(featuredExecution.startedAt).toLocaleString()}
                    </span>
                  </div>
                  <pre className="p-3.5 rounded-2xl bg-white/80 dark:bg-[#0c0d12] border border-rose-200/70 dark:border-rose-500/20 text-xs text-rose-700 dark:text-rose-300 whitespace-pre-wrap font-mono">
                    {featuredExecution.errorMessage ||
                      'Execution failed without an error message.'}
                  </pre>
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : (
        <div className="rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131722] p-12 text-center space-y-3">
          <FileSpreadsheet className="h-10 w-10 text-slate-400 mx-auto" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            No Generated Summary Yet
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Click &ldquo;Run Now&rdquo; to generate this summary and view its output here.
          </p>
          {summary.canRun && (
            <button
              type="button"
              disabled={runNowMutation.isPending}
              onClick={handleRunNow}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold disabled:opacity-50"
            >
              {runNowMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              Run Now
            </button>
          )}
        </div>
      )}

      {/* Detailed Execution History */}
      {orderedExecutions.length > 0 && (
        <section className="rounded-3xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-indigo-500" />
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Execution History
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                {orderedExecutions.length}
              </span>
            </div>
            <span className="text-[11px] text-slate-400">
              {sortOrder === 'latest' ? 'Latest First' : 'Oldest First'}
            </span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {orderedExecutions.map((ex) => {
              const badge = getStatusBadge(ex.status);
              const duration = formatDuration(ex.durationMs);
              const isExpanded = expandedExecutionId === ex.id;
              const res = ex.resultSummary;
              const hasInspectableDetail = Boolean(
                res || ex.errorMessage || ex.status === 'FAILED',
              );

              return (
                <div key={ex.id} className="transition-colors">
                  <div
                    role={hasInspectableDetail ? 'button' : undefined}
                    tabIndex={hasInspectableDetail ? 0 : undefined}
                    onClick={() => {
                      if (hasInspectableDetail) toggleHistoryOutput(ex.id);
                    }}
                    onKeyDown={(e) => {
                      if (
                        hasInspectableDetail &&
                        (e.key === 'Enter' || e.key === ' ')
                      ) {
                        e.preventDefault();
                        toggleHistoryOutput(ex.id);
                      }
                    }}
                    className={`px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                      hasInspectableDetail
                        ? 'cursor-pointer hover:bg-slate-50/80 dark:hover:bg-[#0e131f]/70'
                        : ''
                    } ${isExpanded ? 'bg-indigo-50/40 dark:bg-indigo-500/5' : ''}`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${badge.cls}`}
                        >
                          {badge.icon}
                          {badge.label}
                        </span>
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                          {new Date(ex.startedAt).toLocaleString()}
                        </span>
                        {ex.id === newestExecutionId && (
                          <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            Latest
                          </span>
                        )}
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">
                          • {ex.triggerSource.toLowerCase()}
                        </span>
                        {duration && (
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            • {duration}
                          </span>
                        )}
                        {ex.attempt > 1 && (
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            • Attempt #{ex.attempt}
                          </span>
                        )}
                      </div>

                      {/* Relevant compact highlights for this specific execution */}
                      {ex.errorMessage ? (
                        <p className="text-xs text-rose-600 dark:text-rose-400 truncate max-w-2xl">
                          {ex.errorMessage}
                        </p>
                      ) : res ? (
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          {res.aiUsed && (
                            <span className="inline-flex items-center gap-1 text-purple-600 dark:text-purple-300 font-medium">
                              <Sparkles className="h-3 w-3" />
                              AI Summary
                            </span>
                          )}
                          {res.scriptResult && (
                            <span
                              className={`inline-flex items-center gap-1 font-medium ${
                                res.scriptResult.ok
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              <Code2 className="h-3 w-3" />
                              Script ({res.scriptResult.language}
                              {res.scriptResult.ok ? '' : ' error'})
                            </span>
                          )}
                          {res.externalResearch?.executed && (
                            <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-300 font-medium">
                              <Globe className="h-3 w-3" />
                              {res.externalResearch.citations.length} source(s)
                            </span>
                          )}
                        </div>
                      ) : ex.status === 'PROCESSING' ? (
                        <p className="text-xs text-indigo-600 dark:text-indigo-300">
                          Execution is in progress...
                        </p>
                      ) : null}
                    </div>

                    {hasInspectableDetail && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleHistoryOutput(ex.id);
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold shrink-0 transition-colors ${
                          isExpanded
                            ? 'border-indigo-300 bg-indigo-600 text-white dark:border-indigo-500'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c0d12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>
                          {isExpanded
                            ? 'Hide Output'
                            : ex.status === 'FAILED' && !res
                              ? 'View Error'
                              : 'View Output'}
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                  </div>

                  {/* Expanded Output Panel for THIS Exact Execution Record */}
                  {isExpanded && (
                    <div className="px-5 pb-5 pt-2 bg-slate-50/70 dark:bg-[#0c0d12]/70 border-t border-slate-100 dark:border-slate-800/80 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>
                          Output for run on{' '}
                          <strong className="text-slate-700 dark:text-slate-200">
                            {new Date(ex.startedAt).toLocaleString()}
                          </strong>
                        </span>
                        {ex.finishedAt && (
                          <span>
                            Finished: {new Date(ex.finishedAt).toLocaleString()}
                          </span>
                        )}
                      </div>

                      {ex.errorMessage && (
                        <pre className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-xs text-rose-700 dark:text-rose-300 whitespace-pre-wrap font-mono">
                          {ex.errorMessage}
                        </pre>
                      )}

                      {res ? (
                        <SummaryResultViewer
                          key={ex.id}
                          result={res}
                          compact
                          fallbackIncludedSections={summary.config?.includeSections}
                        />
                      ) : !ex.errorMessage ? (
                        <div className="rounded-2xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800 p-4 text-xs text-slate-500 dark:text-slate-400">
                          No output payload was recorded for this execution.
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
