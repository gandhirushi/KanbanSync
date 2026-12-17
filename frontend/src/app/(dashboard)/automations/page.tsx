'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  Workflow,
  Bot,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { apiClient } from '../../../lib/api-client';
import { Workspace } from '../../../types/kanban.types';
import { AutomationRecord } from '../../../types/automation.types';
import {
  useAutomationDetailQuery,
  useAutomationExecutionsQuery,
  useAutomationsQuery,
  useDeleteAutomationMutation,
  useRunAutomationNowMutation,
  useToggleAutomationMutation,
} from '../../../hooks/useAutomations';
import { AutomationDetailPanel } from '../../../components/automations/AutomationDetailPanel';
import { AutomationConfigModal } from '../../../components/ai-assistant/AutomationConfigModal';
import { ConfirmDialog } from '../../../components/workspace/ConfirmDialog';

function AutomationsPageContent() {
  const searchParams = useSearchParams();
  const initialId = searchParams.get('id');

  const [selectedId, setSelectedId] = useState<string | null>(initialId);
  const [editingAutomationId, setEditingAutomationId] = useState<string | null>(
    null,
  );
  const [deletingAutomation, setDeletingAutomation] =
    useState<AutomationRecord | null>(null);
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

  const { data: automations = [], isLoading } = useAutomationsQuery();
  const toggleMutation = useToggleAutomationMutation();
  const deleteMutation = useDeleteAutomationMutation();
  const runNowMutation = useRunAutomationNowMutation();

  useEffect(() => {
    if (initialId) {
      setSelectedId(initialId);
    } else if (!selectedId && automations.length > 0) {
      setSelectedId(automations[0].id);
    }
  }, [initialId, automations, selectedId]);

  const selectedAutomation = useMemo(
    () => automations.find((a) => a.id === selectedId) || null,
    [automations, selectedId],
  );

  const { data: executions = [], isLoading: isExecutionsLoading } =
    useAutomationExecutionsQuery(selectedAutomation?.id || null);

  const { data: editingDetail, isFetching: isEditingDetailFetching } =
    useAutomationDetailQuery(editingAutomationId);

  const editingAutomation = useMemo(() => {
    if (!editingAutomationId) return null;
    return (
      editingDetail?.automation ??
      automations.find((a) => a.id === editingAutomationId) ??
      null
    );
  }, [editingAutomationId, editingDetail, automations]);

  const handleToggle = async (automation: AutomationRecord) => {
    setFeedback(null);
    try {
      await toggleMutation.mutateAsync({
        id: automation.id,
        isEnabled: !automation.isEnabled,
      });
      setFeedback({
        type: 'success',
        message: `"${automation.name}" ${!automation.isEnabled ? 'enabled' : 'paused'}.`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.response?.data?.message || 'Unable to toggle automation.',
      });
    }
  };

  const handleRunNow = async (id: string) => {
    setFeedback(null);
    try {
      const outcome = await runNowMutation.mutateAsync(id);
      setFeedback({ type: 'success', message: outcome.message });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.response?.data?.message || 'Manual execution failed.',
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingAutomation) return;
    setFeedback(null);
    try {
      await deleteMutation.mutateAsync(deletingAutomation.id);
      if (selectedId === deletingAutomation.id) {
        setSelectedId(null);
      }
      setFeedback({
        type: 'success',
        message: `Automation "${deletingAutomation.name}" deleted.`,
      });
      setDeletingAutomation(null);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.response?.data?.message || 'Failed to delete automation.',
      });
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-2xl bg-gradient-to-tr from-indigo-500 to-purple-600 flex items-center justify-center shadow-md shadow-indigo-500/20 text-white shrink-0">
            <Workflow className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Automations
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Manage scheduled workflows and inspect execution history.
            </p>
          </div>
        </div>

        <Link
          href="/ai-assistant"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-semibold shadow-sm shadow-indigo-500/20"
        >
          <Bot className="h-4 w-4" />
          Build with AI Assistant
        </Link>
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

      {isLoading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
          Loading automations...
        </div>
      ) : automations.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131722] p-12 text-center space-y-3">
          <Workflow className="h-10 w-10 text-slate-400 mx-auto" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            No Automations Yet
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Describe what you want in natural language or paste a script + description in the AI Assistant to create your first automation.
          </p>
          <Link
            href="/ai-assistant"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
          >
            <Bot className="h-3.5 w-3.5" />
            Open AI Assistant
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="space-y-2.5">
            {automations.map((auto) => {
              const active = auto.id === selectedAutomation?.id;
              return (
                <button
                  key={auto.id}
                  type="button"
                  onClick={() => setSelectedId(auto.id)}
                  className={`w-full text-left rounded-2xl border p-4 transition-all space-y-1.5 ${
                    active
                      ? 'bg-indigo-50/70 dark:bg-indigo-500/10 border-indigo-300 dark:border-indigo-500/40 shadow-2xs'
                      : 'bg-white dark:bg-[#131722] border-slate-200/80 dark:border-slate-800 hover:border-indigo-300/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {auto.name}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${
                        auto.isEnabled
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                          : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {auto.isEnabled ? 'Active' : 'Paused'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <Clock className="h-3 w-3" />
                    <span>
                      {auto.frequency} at {auto.executionTime} ({auto.timezone})
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {auto.workspace?.name || 'Workspace'} • To: {auto.recipients.join(', ')}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-2">
            {selectedAutomation && (
              <AutomationDetailPanel
                automation={selectedAutomation}
                executions={executions}
                isExecutionsLoading={isExecutionsLoading}
                isRunning={runNowMutation.isPending}
                onRunNow={handleRunNow}
                onEdit={(a) => setEditingAutomationId(a.id)}
                onDelete={(a) => setDeletingAutomation(a)}
                onToggle={handleToggle}
              />
            )}
          </div>
        </div>
      )}

      <AutomationConfigModal
        isOpen={Boolean(editingAutomationId)}
        workspaces={workspaces}
        editingAutomation={editingAutomation}
        isLoadingDetails={Boolean(
          editingAutomationId && isEditingDetailFetching && !editingDetail?.automation,
        )}
        onClose={() => setEditingAutomationId(null)}
        onSaved={(saved, msg) => {
          setSelectedId(saved.id);
          setFeedback({ type: 'success', message: msg });
        }}
      />

      <ConfirmDialog
        isOpen={Boolean(deletingAutomation)}
        title="Delete Automation?"
        message={`Are you sure you want to delete "${deletingAutomation?.name || ''}"? Scheduled runs will stop immediately.`}
        confirmText="Delete"
        isDestructive
        isLoading={deleteMutation.isPending}
        onCancel={() => setDeletingAutomation(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}

export default function AutomationsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 flex items-center justify-center text-xs text-slate-500 gap-2">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
          Loading automations...
        </div>
      }
    >
      <AutomationsPageContent />
    </Suspense>
  );
}
