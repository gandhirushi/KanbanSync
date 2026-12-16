'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  FileSpreadsheet,
  Plus,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Search,
} from 'lucide-react';
import { apiClient } from '../../../lib/api-client';
import { Workspace } from '../../../types/kanban.types';
import { ProjectSummaryCard as ProjectSummaryCardType } from '../../../types/project-summary.types';
import {
  useDeleteProjectSummaryMutation,
  useProjectSummariesQuery,
  useRunProjectSummaryNowMutation,
  useToggleProjectSummaryMutation,
} from '../../../hooks/useProjectSummaries';
import { ProjectSummaryCard } from '../../../components/project-summary/ProjectSummaryCard';
import { ConfirmDialog } from '../../../components/workspace/ConfirmDialog';
import { Select } from '../../../components/ui/Select';

export default function ProjectSummaryPage() {
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [runningId, setRunningId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deletingCard, setDeletingCard] =
    useState<ProjectSummaryCardType | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const { data: workspaces = [] } = useQuery<Workspace[]>({
    queryKey: ['workspaces'],
    queryFn: async () => {
      const res = await apiClient.get<Workspace[]>('/workspaces');
      return res.data;
    },
  });

  const { data: summaries = [], isLoading } = useProjectSummariesQuery(
    selectedWorkspaceId || null,
  );
  const toggleMutation = useToggleProjectSummaryMutation();
  const deleteMutation = useDeleteProjectSummaryMutation();
  const runNowMutation = useRunProjectSummaryNowMutation();

  const filteredSummaries = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return summaries;
    return summaries.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        (s.description || '').toLowerCase().includes(q) ||
        (s.workspace?.name || '').toLowerCase().includes(q),
    );
  }, [summaries, searchTerm]);

  const handleToggle = async (card: ProjectSummaryCardType) => {
    setFeedback(null);
    setTogglingId(card.id);
    try {
      await toggleMutation.mutateAsync({
        id: card.id,
        isEnabled: !card.isEnabled,
      });
      setFeedback({
        type: 'success',
        message: `"${card.title}" is now ${!card.isEnabled ? 'Active' : 'Inactive'}.`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message:
          err?.response?.data?.message || 'Unable to update summary status.',
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handleRunNow = async (id: string) => {
    setFeedback(null);
    setRunningId(id);
    try {
      const outcome = await runNowMutation.mutateAsync(id);
      setFeedback({ type: 'success', message: outcome.message });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message:
          err?.response?.data?.message || 'Summary generation failed.',
      });
    } finally {
      setRunningId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingCard) return;
    setFeedback(null);
    try {
      await deleteMutation.mutateAsync(deletingCard.id);
      setFeedback({
        type: 'success',
        message: `Summary "${deletingCard.title}" deleted.`,
      });
      setDeletingCard(null);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message:
          err?.response?.data?.message || 'Failed to delete summary card.',
      });
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Header Section */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-2xl bg-gradient-to-tr from-indigo-500 to-purple-600 flex items-center justify-center shadow-md shadow-indigo-500/20 text-white shrink-0">
            <FileSpreadsheet className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Project Summary
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Create customized project summaries combining workspace metrics, optional AI external research, and sandboxed scripts.
            </p>
          </div>
        </div>

        <Link
          href="/project-summary/new"
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-semibold shadow-sm shadow-indigo-500/20 shrink-0"
        >
          <Plus className="h-4 w-4" />
          Quick Add
        </Link>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Filter summaries by title or workspace..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-white dark:bg-[#131722] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <Select
          aria-label="Filter by Workspace"
          value={selectedWorkspaceId}
          onChange={(e) => setSelectedWorkspaceId(e.target.value)}
          fullWidth={false}
          containerClassName="w-full sm:w-auto"
          className="bg-white dark:bg-[#131722] text-slate-700 dark:text-slate-200"
        >
          <option value="">All Workspaces</option>
          {workspaces.map((ws) => (
            <option key={ws.id} value={ws.id}>
              {ws.name}
            </option>
          ))}
        </Select>
      </div>

      {feedback && (
        <div
          className={`rounded-2xl border px-4 py-3 flex items-center justify-between gap-2 text-xs ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/20 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/20 text-rose-800 dark:text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-semibold opacity-75 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Summary Cards Grid */}
      {isLoading ? (
        <div className="py-16 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
          Loading project summaries...
        </div>
      ) : filteredSummaries.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131722] p-12 text-center space-y-3">
          <FileSpreadsheet className="h-10 w-10 text-slate-400 mx-auto" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            No Project Summaries Yet
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Create your first customized project summary card using workspace metrics, optional AI external research, or custom scripts.
          </p>
          <Link
            href="/project-summary/new"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
          >
            <Plus className="h-3.5 w-3.5" />
            Quick Add Summary
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredSummaries.map((card) => (
            <ProjectSummaryCard
              key={card.id}
              card={card}
              isRunning={runningId === card.id}
              isToggling={togglingId === card.id}
              onRunNow={handleRunNow}
              onToggle={handleToggle}
              onDelete={setDeletingCard}
            />
          ))}
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(deletingCard)}
        title="Delete Project Summary"
        message={`Are you sure you want to delete "${deletingCard?.title || ''}"? All generated summary history for this card will also be removed.`}
        confirmText="Delete Summary"
        isDestructive
        isLoading={deleteMutation.isPending}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingCard(null)}
      />
    </div>
  );
}
