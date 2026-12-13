'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../../lib/api-client';
import { Board, Workspace } from '../../../types/kanban.types';
import { ReportPeriodType } from '../../../types/reports.types';
import {
  useReportQuery,
  useReportSnapshotsQuery,
  useReportSnapshotDetailQuery,
  downloadReportPdf,
} from '../../../hooks/useReports';
import { ReportStatsCards } from '../../../components/reports/ReportStatsCards';
import { TaskCompletionProgress } from '../../../components/reports/TaskCompletionProgress';
import { MemberProductivityTable } from '../../../components/reports/MemberProductivityTable';
import { BriefProductivitySummary } from '../../../components/reports/BriefProductivitySummary';
import { ShareReportModal } from '../../../components/reports/ShareReportModal';
import { CreateSnapshotModal } from '../../../components/reports/CreateSnapshotModal';
import { SnapshotsList } from '../../../components/reports/SnapshotsList';
import {
  BarChart3,
  Download,
  Share2,
  Camera,
  ArrowLeft,
  Calendar,
  Building2,
  KanbanSquare,
  AlertCircle,
  Loader2,
} from 'lucide-react';

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function ReportsPage() {
  const today = useMemo(() => getTodayIso(), []);
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string | null>(null);
  const [selectedBoardId, setSelectedBoardId] = useState<string>('');
  const [period, setPeriod] = useState<ReportPeriodType>('WEEKLY');
  const [referenceDate, setReferenceDate] = useState<string>(today);
  const [customStart, setCustomStart] = useState<string>(today);
  const [customEnd, setCustomEnd] = useState<string>(today);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isCreateSnapshotOpen, setIsCreateSnapshotOpen] = useState(false);
  const [selectedSnapshotId, setSelectedSnapshotId] = useState<string | null>(null);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  const { data: workspaces = [], isLoading: isWorkspacesLoading } = useQuery<Workspace[]>({
    queryKey: ['workspaces'],
    queryFn: async () => {
      const res = await apiClient.get<Workspace[]>('/workspaces');
      return res.data;
    },
  });

  useEffect(() => {
    if (!selectedWorkspaceId && workspaces.length > 0) {
      setSelectedWorkspaceId(workspaces[0].id);
    }
  }, [workspaces, selectedWorkspaceId]);

  // Reset board filter and active snapshot when workspace changes
  useEffect(() => {
    setSelectedBoardId('');
    setSelectedSnapshotId(null);
  }, [selectedWorkspaceId]);

  const { data: boards = [] } = useQuery<Board[]>({
    queryKey: ['workspace-boards', selectedWorkspaceId],
    queryFn: async () => {
      const res = await apiClient.get<Board[]>(`/boards?workspaceId=${selectedWorkspaceId}`);
      return res.data;
    },
    enabled: Boolean(selectedWorkspaceId),
  });

  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w.id === selectedWorkspaceId) || null,
    [workspaces, selectedWorkspaceId],
  );

  const activeBoard = useMemo(
    () => boards.find((b) => b.id === selectedBoardId) || null,
    [boards, selectedBoardId],
  );

  const canShare = activeWorkspace?.userRole !== 'VIEWER';

  const isCustomRangeInvalid =
    period === 'CUSTOM' &&
    (!customStart || !customEnd || customStart > customEnd);

  const queryParams = useMemo(() => {
    const base =
      period === 'CUSTOM'
        ? { period, startDate: customStart, endDate: customEnd }
        : { period, referenceDate };
    return selectedBoardId ? { ...base, boardId: selectedBoardId } : base;
  }, [period, referenceDate, customStart, customEnd, selectedBoardId]);

  const {
    data: report,
    isLoading: isReportLoading,
    isError: isReportError,
    error: reportError,
    refetch,
  } = useReportQuery(selectedWorkspaceId, queryParams);

  const {
    data: snapshots = [],
    isLoading: isSnapshotsLoading,
  } = useReportSnapshotsQuery(selectedWorkspaceId);

  const {
    data: snapshotDetail,
    isLoading: isSnapshotDetailLoading,
    isError: isSnapshotDetailError,
    error: snapshotDetailError,
    refetch: refetchSnapshotDetail,
  } = useReportSnapshotDetailQuery(selectedWorkspaceId, selectedSnapshotId);

  const isViewingSnapshot = Boolean(selectedSnapshotId);
  const displayedReport = isViewingSnapshot ? snapshotDetail?.data : report;
  const isDisplayedLoading = isViewingSnapshot
    ? isSnapshotDetailLoading
    : isReportLoading;
  const isDisplayedError = isViewingSnapshot
    ? isSnapshotDetailError
    : isReportError;
  const displayedError = isViewingSnapshot ? snapshotDetailError : reportError;
  const displayedBoardTitle = useMemo(() => {
    if (isViewingSnapshot) {
      if (!snapshotDetail?.boardId) return null;
      return boards.find((b) => b.id === snapshotDetail.boardId)?.title || 'Specific Board';
    }
    return activeBoard?.title || null;
  }, [isViewingSnapshot, snapshotDetail, boards, activeBoard]);

  const handleDownloadPdf = async () => {
    if (!selectedWorkspaceId || !report) return;
    try {
      setIsDownloadingPdf(true);
      const safeSlug = report.workspace.slug.replace(/[^a-z0-9-_]/gi, '-');
      const filename = `kanban-report-${safeSlug}-${report.period.type.toLowerCase()}-${report.period.key}.pdf`;
      await downloadReportPdf(selectedWorkspaceId, queryParams, filename);
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const periodTabs: { id: ReportPeriodType; label: string }[] = [
    { id: 'DAILY', label: 'Daily Report' },
    { id: 'WEEKLY', label: 'Weekly Report' },
    { id: 'MONTHLY', label: 'Monthly Report' },
    { id: 'CUSTOM', label: 'Custom Range' },
  ];

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-6">
      {/* Top Page Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-2xl bg-gradient-to-tr from-indigo-500 to-purple-600 flex items-center justify-center shadow-md shadow-indigo-500/20 text-white shrink-0">
            <BarChart3 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Reports
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Task summary and completion progress across your workspaces and boards
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!isViewingSnapshot && canShare && (
            <button
              type="button"
              onClick={() => setIsCreateSnapshotOpen(true)}
              disabled={!report || isReportLoading || isCustomRangeInvalid}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131722] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-50 transition-colors"
            >
              <Camera className="h-3.5 w-3.5" />
              Create Snapshot
            </button>
          )}

          {!isViewingSnapshot && (
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={!report || isReportLoading || isCustomRangeInvalid || isDownloadingPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131722] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-50 transition-colors"
            >
              {isDownloadingPdf ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Download PDF
            </button>
          )}

          {!isViewingSnapshot && canShare && (
            <button
              type="button"
              onClick={() => setIsShareOpen(true)}
              disabled={!report || isReportLoading || isCustomRangeInvalid}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-sm disabled:opacity-50 transition-colors"
            >
              <Share2 className="h-3.5 w-3.5" />
              Share Report
            </button>
          )}

          {isViewingSnapshot && (
            <button
              type="button"
              onClick={() => setSelectedSnapshotId(null)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-sm transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Live Report
            </button>
          )}
        </div>
      </div>

      {/* Saved Snapshot Mode Banner or Live Filter Bar */}
      {isViewingSnapshot ? (
        <div className="rounded-2xl bg-amber-50/80 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/20 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="space-y-0.5">
            <div className="font-bold text-amber-900 dark:text-amber-200">
              Viewing Saved Snapshot: {snapshotDetail?.name || 'Untitled Snapshot'}
            </div>
            {snapshotDetail && (
              <div className="text-amber-800/80 dark:text-amber-300/80">
                Captured on {new Date(snapshotDetail.createdAt).toLocaleString()} (read-only stored data)
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSelectedSnapshotId(null)}
            className="inline-flex items-center gap-1.5 self-start sm:self-auto px-3 py-1.5 rounded-xl bg-white dark:bg-[#131722] border border-amber-300 dark:border-amber-500/30 text-amber-900 dark:text-amber-200 font-semibold hover:bg-amber-100/60 dark:hover:bg-amber-500/20 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Return to Live Report
          </button>
        </div>
      ) : (
        <div className="rounded-2xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800/80 p-4 shadow-2xs flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0e131f] border border-slate-200/60 dark:border-slate-800">
          {periodTabs.map((tab) => {
            const active = period === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPeriod(tab.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  active
                    ? 'bg-white dark:bg-indigo-600 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Workspace Filter */}
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-slate-400" />
            <select
              aria-label="Select Workspace"
              value={selectedWorkspaceId || ''}
              onChange={(e) => setSelectedWorkspaceId(e.target.value)}
              disabled={isWorkspacesLoading || workspaces.length === 0}
              className="rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            >
              {workspaces.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name} ({ws.userRole || 'MEMBER'})
                </option>
              ))}
            </select>
          </div>

          {/* Board Filter */}
          <div className="flex items-center gap-2">
            <KanbanSquare className="h-4 w-4 text-slate-400" />
            <select
              aria-label="Select Board"
              value={selectedBoardId}
              onChange={(e) => setSelectedBoardId(e.target.value)}
              disabled={!selectedWorkspaceId}
              className="rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            >
              <option value="">All Boards</option>
              {boards.map((board) => (
                <option key={board.id} value={board.id}>
                  {board.title}
                </option>
              ))}
            </select>
          </div>

          {/* Date Controls */}
          {period !== 'CUSTOM' ? (
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-slate-400" />
              <input
                type="date"
                aria-label="Reference Date"
                value={referenceDate}
                onChange={(e) => setReferenceDate(e.target.value)}
                className="rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Calendar className="h-4 w-4 text-slate-400" />
              <input
                type="date"
                aria-label="Start Date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="date"
                aria-label="End Date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100"
              />
            </div>
          )}
        </div>
        </div>
      )}

      {/* Custom Range Validation Alert */}
      {!isViewingSnapshot && isCustomRangeInvalid && (
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 p-4 flex items-center gap-3 text-xs text-amber-800 dark:text-amber-300">
          <AlertCircle className="h-4.5 w-4.5 shrink-0" />
          <span>
            Start date cannot be after end date. Please select a valid custom date range.
          </span>
        </div>
      )}

      {/* Empty State: No Workspaces */}
      {!isWorkspacesLoading && workspaces.length === 0 && (
        <div className="rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 p-12 text-center">
          <Building2 className="h-10 w-10 text-slate-400 mx-auto mb-3" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            No Workspaces Available
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Create or join a workspace to view task reports.
          </p>
        </div>
      )}

      {/* Loading State */}
      {(isWorkspacesLoading || isDisplayedLoading) && workspaces.length > 0 && (
        <div className="space-y-4 animate-pulse">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-28 rounded-2xl bg-slate-100 dark:bg-slate-800/60"
              />
            ))}
          </div>
          <div className="h-36 rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
        </div>
      )}

      {/* Error State */}
      {isDisplayedError && (
        <div className="rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-xs text-rose-700 dark:text-rose-300">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <div>
              <div className="font-bold">
                {isViewingSnapshot ? 'Failed to load snapshot' : 'Failed to load report'}
              </div>
              <div>
                {(displayedError as any)?.response?.data?.message ||
                  'An unexpected error occurred while loading report data.'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => (isViewingSnapshot ? refetchSnapshotDetail() : refetch())}
            className="px-3.5 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-500"
          >
            Retry
          </button>
        </div>
      )}

      {/* Minimal Report Summary */}
      {displayedReport && !isDisplayedLoading && (isViewingSnapshot || !isCustomRangeInvalid) && (
        <div className="space-y-6">
          {/* Context Metadata Banner */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-2xl bg-indigo-50/70 dark:bg-indigo-500/5 border border-indigo-200/70 dark:border-indigo-500/20 text-xs">
            <div className="flex flex-wrap items-center gap-2 text-slate-700 dark:text-slate-300">
              <span className="font-bold text-indigo-700 dark:text-indigo-300">
                {displayedReport.workspace.name}
              </span>
              {displayedBoardTitle && (
                <>
                  <span>&bull;</span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {displayedBoardTitle}
                  </span>
                </>
              )}
              <span>&bull;</span>
              <span className="font-semibold">{displayedReport.period.label}</span>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {isViewingSnapshot ? 'Snapshot captured' : 'Updated'}{' '}
              {new Date(displayedReport.generatedAt).toLocaleString()}
            </span>
          </div>

          {/* Empty Period Notice */}
          {displayedReport.taskStatistics.totalTasks === 0 && displayedReport.taskStatistics.overdueTasks === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-[#0e131f] px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
              No tasks were created, completed, or due during <strong>{displayedReport.period.label}</strong>. All period metrics are displayed as zero.
            </div>
          )}

          {/* 1. Task Statistics */}
          <section className="space-y-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Task Statistics
            </h2>
            <ReportStatsCards stats={displayedReport.taskStatistics} />
            <TaskCompletionProgress
              totalTasks={displayedReport.taskStatistics.totalTasks}
              completedTasks={displayedReport.taskStatistics.completedTasks}
              pendingTasks={displayedReport.taskStatistics.pendingTasks}
              inProgressTasks={displayedReport.taskStatistics.inProgressTasks}
              completionPercentage={displayedReport.productivityAnalytics.completionPercentage}
            />
          </section>

          {/* 2. Member-Wise Productivity */}
          <section>
            <MemberProductivityTable members={displayedReport.taskStatistics.memberTaskCounts || []} />
          </section>

          {/* 3. Brief Productivity Summary */}
          <section>
            <BriefProductivitySummary
              createdInPeriod={displayedReport.productivityAnalytics.createdInPeriod}
              completedInPeriod={displayedReport.productivityAnalytics.completedInPeriod}
              completedOnTimeTasks={displayedReport.productivityAnalytics.completedOnTimeTasks}
              completedLateTasks={displayedReport.productivityAnalytics.completedLateTasks}
              overdueTasks={displayedReport.taskStatistics.overdueTasks}
            />
          </section>
        </div>
      )}

      {/* Saved Snapshots List */}
      {selectedWorkspaceId && (
        <section>
          <SnapshotsList
            snapshots={snapshots}
            boards={boards}
            selectedSnapshotId={selectedSnapshotId}
            isLoading={isSnapshotsLoading}
            onOpenSnapshot={(id) => {
              setSelectedSnapshotId(id);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        </section>
      )}

      {/* Create Snapshot Modal */}
      {selectedWorkspaceId && report && (
        <CreateSnapshotModal
          isOpen={isCreateSnapshotOpen}
          workspaceId={selectedWorkspaceId}
          report={report}
          boardTitle={activeBoard?.title || null}
          queryParams={queryParams}
          onClose={() => setIsCreateSnapshotOpen(false)}
        />
      )}

      {/* Share Report Modal */}
      {selectedWorkspaceId && report && (
        <ShareReportModal
          isOpen={isShareOpen}
          workspaceId={selectedWorkspaceId}
          report={report}
          queryParams={queryParams}
          onClose={() => setIsShareOpen(false)}
        />
      )}
    </div>
  );
}
