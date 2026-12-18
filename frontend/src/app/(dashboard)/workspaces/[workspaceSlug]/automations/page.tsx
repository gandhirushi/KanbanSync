'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  Bot,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Code2,
  Crown,
  Loader2,
  Mail,
  MoreVertical,
  Pause,
  Pencil,
  Play,
  Search,
  ShieldAlert,
  Trash2,
  User as UserIcon,
  Workflow,
} from 'lucide-react';
import { apiClient } from '../../../../../lib/api-client';
import { useAuth } from '../../../../../providers/AuthProvider';
import { Workspace } from '../../../../../types/kanban.types';
import { AutomationRecord } from '../../../../../types/automation.types';
import {
  useAutomationDetailQuery,
  useDeleteAutomationMutation,
  useToggleAutomationMutation,
  useWorkspaceOwnerAutomationsQuery,
} from '../../../../../hooks/useAutomations';
import {
  useDeleteProjectSummaryMutation,
  useToggleProjectSummaryMutation,
} from '../../../../../hooks/useProjectSummaries';
import { AutomationConfigModal } from '../../../../../components/ai-assistant/AutomationConfigModal';
import { ConfirmDialog } from '../../../../../components/workspace/ConfirmDialog';
import { Select } from '../../../../../components/ui/Select';

type AutomationStatusFilter = 'ALL' | 'ACTIVE' | 'PAUSED' | 'INACTIVE';
type AutomationTypeFilter = 'ALL' | 'AI_RESEARCH' | 'SCRIPT';

function getAutomationStatus(auto: AutomationRecord): 'Active' | 'Paused' | 'Inactive' {
  if (auto.isEnabled) return 'Active';
  if (auto.frequency === 'MANUAL') return 'Inactive';
  return 'Paused';
}

function getAutomationTypeInfo(auto: AutomationRecord): {
  category: 'AI_RESEARCH' | 'SCRIPT';
  label: string;
} {
  if (auto.actionType === 'PROJECT_SUMMARY') {
    const scriptEnabled = Boolean(auto.actionConfig?.scriptConfig?.enabled);
    return scriptEnabled
      ? { category: 'SCRIPT', label: 'Script' }
      : { category: 'AI_RESEARCH', label: 'AI Research' };
  }
  if (auto.sourceMode === 'SCRIPT_ASSISTED') {
    return { category: 'SCRIPT', label: 'Script' };
  }
  return { category: 'AI_RESEARCH', label: 'AI Research' };
}

function getTriggerSummary(auto: AutomationRecord): {
  triggerLabel: string;
  scheduleText: string;
} {
  if (auto.frequency === 'MANUAL') {
    return { triggerLabel: 'Manual', scheduleText: 'Manual execution only' };
  }
  return {
    triggerLabel: auto.triggerType === 'SCHEDULED' ? 'Scheduled' : auto.triggerType,
    scheduleText: `${auto.frequency} at ${auto.executionTime} (${auto.timezone})`,
  };
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  try {
    return new Date(value).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return value;
  }
}

export default function WorkspaceManageAutomationsPage() {
  const params = useParams();
  const router = useRouter();
  const slug = params.workspaceSlug as string;
  const { user } = useAuth();

  const [searchTerm, setSearchTerm] = useState('');
  const [creatorFilter, setCreatorFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<AutomationStatusFilter>('ALL');
  const [typeFilter, setTypeFilter] = useState<AutomationTypeFilter>('ALL');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [editingAutomationId, setEditingAutomationId] = useState<string | null>(
    null,
  );
  const [deletingAutomation, setDeletingAutomation] =
    useState<AutomationRecord | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (!target?.closest('[data-automation-menu]')) {
        setOpenMenuId(null);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenMenuId(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const { data: workspaces = [] } = useQuery<Workspace[]>({
    queryKey: ['workspaces'],
    queryFn: async () => {
      const res = await apiClient.get<Workspace[]>('/workspaces');
      return res.data;
    },
  });

  const {
    data: workspace,
    isLoading: isWsLoading,
    isError: isWsError,
  } = useQuery<Workspace>({
    queryKey: ['workspace', slug],
    queryFn: async () => {
      const res = await apiClient.get<Workspace>(`/workspaces/${slug}`);
      return res.data;
    },
  });

  const currentUserId = user?.id || '';
  const currentMember = workspace?.members?.find(
    (m) => m.userId === currentUserId,
  );
  const isOwner = Boolean(
    workspace &&
      currentUserId &&
      (workspace.ownerId === currentUserId || currentMember?.role === 'OWNER'),
  );

  const {
    data: automations = [],
    isLoading: isAutomationsLoading,
    error: automationsError,
  } = useWorkspaceOwnerAutomationsQuery(workspace?.id || null, isOwner);

  const toggleAutomationMutation = useToggleAutomationMutation();
  const deleteAutomationMutation = useDeleteAutomationMutation();
  const toggleSummaryMutation = useToggleProjectSummaryMutation();
  const deleteSummaryMutation = useDeleteProjectSummaryMutation();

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

  const creatorOptions = useMemo(() => {
    const map = new Map<string, { id: string; name: string; email: string }>();
    for (const auto of automations) {
      const creator = auto.user || auto.creator;
      const id = creator?.id || auto.userId;
      if (!map.has(id)) {
        map.set(id, {
          id,
          name: creator?.name || 'Workspace Member',
          email: creator?.email || '',
        });
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  }, [automations]);

  const filteredAutomations = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return automations.filter((auto) => {
      const creator = auto.user || auto.creator;
      const creatorId = creator?.id || auto.userId;
      const status = getAutomationStatus(auto);
      const typeInfo = getAutomationTypeInfo(auto);

      if (creatorFilter !== 'ALL' && creatorId !== creatorFilter) {
        return false;
      }
      if (statusFilter === 'ACTIVE' && status !== 'Active') return false;
      if (statusFilter === 'PAUSED' && status !== 'Paused') return false;
      if (statusFilter === 'INACTIVE' && status !== 'Inactive') return false;
      if (typeFilter !== 'ALL' && typeInfo.category !== typeFilter) {
        return false;
      }

      if (!q) return true;
      return (
        auto.name.toLowerCase().includes(q) ||
        (auto.description || '').toLowerCase().includes(q) ||
        (creator?.name || '').toLowerCase().includes(q) ||
        (creator?.email || '').toLowerCase().includes(q)
      );
    });
  }, [automations, searchTerm, creatorFilter, statusFilter, typeFilter]);

  const activeCount = useMemo(
    () => automations.filter((a) => a.isEnabled).length,
    [automations],
  );
  const pausedOrInactiveCount = automations.length - activeCount;

  const handleEdit = (auto: AutomationRecord) => {
    setOpenMenuId(null);
    if (auto.actionType === 'PROJECT_SUMMARY') {
      router.push(
        `/project-summary/${auto.id}/edit?returnTo=/workspaces/${slug}/automations`,
      );
      return;
    }
    setEditingAutomationId(auto.id);
  };

  const handleToggle = async (auto: AutomationRecord) => {
    setOpenMenuId(null);
    setFeedback(null);
    const nextEnabled = !auto.isEnabled;
    try {
      if (auto.actionType === 'PROJECT_SUMMARY') {
        await toggleSummaryMutation.mutateAsync({
          id: auto.id,
          isEnabled: nextEnabled,
        });
      } else {
        await toggleAutomationMutation.mutateAsync({
          id: auto.id,
          isEnabled: nextEnabled,
        });
      }
      setFeedback({
        type: 'success',
        message: `"${auto.name}" ${nextEnabled ? 'started' : 'paused'}.`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message:
          err?.response?.data?.message || 'Unable to update automation status.',
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingAutomation) return;
    setFeedback(null);
    try {
      if (deletingAutomation.actionType === 'PROJECT_SUMMARY') {
        await deleteSummaryMutation.mutateAsync(deletingAutomation.id);
      } else {
        await deleteAutomationMutation.mutateAsync(deletingAutomation.id);
      }
      setFeedback({
        type: 'success',
        message: `Automation "${deletingAutomation.name}" deleted.`,
      });
      setDeletingAutomation(null);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message:
          err?.response?.data?.message || 'Failed to delete automation.',
      });
    }
  };

  if (isWsLoading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-slate-500 dark:text-slate-400">
        <Loader2 className="h-6 w-6 animate-spin text-indigo-600 mb-3" />
        <p className="text-xs font-semibold">Loading workspace automations...</p>
      </div>
    );
  }

  if (isWsError || !workspace) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-slate-500 dark:text-slate-400 text-sm p-8 text-center">
        <Building2 className="h-12 w-12 text-slate-300 dark:text-slate-700 mb-3" />
        <h3 className="text-base font-bold text-slate-800 dark:text-white">
          Workspace not found
        </h3>
        <p className="text-xs text-slate-500 mt-1 max-w-sm">
          This workspace may not exist or you do not have permission to access it.
        </p>
        <Link
          href="/workspaces"
          className="mt-4 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <ChevronLeft className="h-4 w-4" /> Back to Workspaces
        </Link>
      </div>
    );
  }

  if (!isOwner) {
    return (
      <div className="flex-1 p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto w-full">
        <div className="rounded-3xl bg-white dark:bg-[#131722] border border-amber-200 dark:border-amber-500/30 p-8 text-center space-y-4 shadow-xs">
          <div className="h-12 w-12 rounded-2xl bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div className="space-y-1">
            <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">
              Workspace Owner Access Required
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Only the owner of <strong>{workspace.name}</strong> can access Manage Automations to view and manage automations created by workspace members.
            </p>
          </div>
          <Link
            href={`/workspaces/${workspace.slug}`}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
          >
            <ChevronLeft className="h-4 w-4" />
            Back to {workspace.name}
          </Link>
        </div>
      </div>
    );
  }

  const isDeleting =
    deleteAutomationMutation.isPending || deleteSummaryMutation.isPending;

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full space-y-6 custom-scrollbar">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-xs">
        <Link
          href="/workspaces"
          className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white font-medium transition-colors"
        >
          Workspaces
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400 dark:text-slate-600 shrink-0" />
        <Link
          href={`/workspaces/${workspace.slug}`}
          className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white font-medium transition-colors truncate max-w-[180px]"
        >
          {workspace.name}
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400 dark:text-slate-600 shrink-0" />
        <span className="font-semibold text-slate-900 dark:text-white">
          Manage Automations
        </span>
      </div>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200/80 dark:border-slate-800/80">
        <div className="flex items-start sm:items-center gap-3.5">
          <div className="h-11 w-11 rounded-2xl bg-gradient-to-tr from-indigo-600 to-purple-600 flex items-center justify-center shadow-md shadow-indigo-500/20 text-white shrink-0">
            <Workflow className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                Manage Automations
              </h1>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 inline-flex items-center gap-1">
                <Crown className="h-3 w-3" /> Owner Authority
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              View, edit, pause, resume, and delete all member automations in{' '}
              <strong className="text-slate-700 dark:text-slate-200">
                {workspace.name}
              </strong>
              .
            </p>
          </div>
        </div>

        <Link
          href={`/workspaces/${workspace.slug}`}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131722] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold shadow-2xs self-start sm:self-auto"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Back to Workspace
        </Link>
      </div>

      {/* Feedback Banner */}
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

      {automationsError && (
        <div className="rounded-2xl border border-rose-200 dark:border-rose-500/20 bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>
            {(automationsError as any)?.response?.data?.message ||
              'Failed to load workspace automations.'}
          </span>
        </div>
      )}

      {/* Summary Bar + Search & Filters */}
      <div className="rounded-3xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800/80 p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold">
              Total: {automations.length}
            </span>
            <span className="px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold">
              Active: {activeCount}
            </span>
            <span className="px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-semibold">
              Paused / Inactive: {pausedOrInactiveCount}
            </span>
            <span className="px-3 py-1 rounded-full bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 font-semibold">
              Creators: {creatorOptions.length}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search name, description, or member..."
              aria-label="Search automations"
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>

          <Select
            value={creatorFilter}
            onChange={(e) => setCreatorFilter(e.target.value)}
            aria-label="Filter by creator"
            className="bg-slate-50 dark:bg-[#0e131f] text-slate-900 dark:text-white text-xs"
          >
            <option value="ALL">All Creators</option>
            {creatorOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.email ? ` (${c.email})` : ''}
              </option>
            ))}
          </Select>

          <Select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as AutomationStatusFilter)
            }
            aria-label="Filter by status"
            className="bg-slate-50 dark:bg-[#0e131f] text-slate-900 dark:text-white text-xs"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="PAUSED">Paused</option>
            <option value="INACTIVE">Inactive</option>
          </Select>

          <Select
            value={typeFilter}
            onChange={(e) =>
              setTypeFilter(e.target.value as AutomationTypeFilter)
            }
            aria-label="Filter by automation type"
            className="bg-slate-50 dark:bg-[#0e131f] text-slate-900 dark:text-white text-xs"
          >
            <option value="ALL">All Automation Types</option>
            <option value="AI_RESEARCH">AI Research</option>
            <option value="SCRIPT">Script</option>
          </Select>
        </div>
      </div>

      {/* Automations List */}
      {isAutomationsLoading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
          Loading workspace automations...
        </div>
      ) : filteredAutomations.length === 0 ? (
        <div className="rounded-3xl border-2 border-dashed border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-[#131722]/60 p-12 text-center space-y-2.5">
          <Workflow className="h-10 w-10 text-slate-400 mx-auto" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            {automations.length === 0
              ? 'No Member Automations Yet'
              : 'No Automations Match Your Filters'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {automations.length === 0
              ? 'When workspace members create automations in this workspace, they will automatically appear here for management.'
              : 'Try adjusting your search query or creator, status, or type filters.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredAutomations.map((auto) => {
            const status = getAutomationStatus(auto);
            const typeInfo = getAutomationTypeInfo(auto);
            const triggerInfo = getTriggerSummary(auto);
            const creator = auto.user || auto.creator;
            const creatorName = creator?.name || 'Workspace Member';
            const creatorEmail = creator?.email || 'No email';
            const isMenuOpen = openMenuId === auto.id;

            return (
              <div
                key={auto.id}
                className="relative rounded-3xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800/80 p-5 shadow-xs hover:border-indigo-300/70 dark:hover:border-indigo-500/40 transition-all flex flex-col justify-between gap-4"
              >
                <div className="space-y-3.5">
                  {/* Top Row: Badges & Action Dropdown */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          typeInfo.category === 'SCRIPT'
                            ? 'bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-500/20'
                            : 'bg-purple-50 dark:bg-purple-500/10 text-purple-700 dark:text-purple-300 border border-purple-200/70 dark:border-purple-500/20'
                        }`}
                      >
                        {typeInfo.category === 'SCRIPT' ? (
                          <Code2 className="h-3 w-3" />
                        ) : (
                          <Bot className="h-3 w-3" />
                        )}
                        {typeInfo.label}
                      </span>

                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          status === 'Active'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                            : status === 'Paused'
                              ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
                              : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {status}
                      </span>

                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {triggerInfo.triggerLabel}
                      </span>
                    </div>

                    {/* Dropdown Action Menu */}
                    <div className="relative" data-automation-menu>
                      <button
                        type="button"
                        onClick={() =>
                          setOpenMenuId(isMenuOpen ? null : auto.id)
                        }
                        aria-label={`Actions for ${auto.name}`}
                        className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                      >
                        <MoreVertical className="h-4 w-4" />
                      </button>

                      {isMenuOpen && (
                        <div className="absolute right-0 mt-1.5 w-48 rounded-2xl bg-white dark:bg-[#1a2030] border border-slate-200 dark:border-slate-700 shadow-xl py-1.5 z-20 text-xs">
                          <button
                            type="button"
                            onClick={() => handleEdit(auto)}
                            className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
                          >
                            <Pencil className="h-3.5 w-3.5 text-indigo-500" />
                            <span>Edit Automation</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggle(auto)}
                            className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
                          >
                            {auto.isEnabled ? (
                              <>
                                <Pause className="h-3.5 w-3.5 text-amber-500" />
                                <span>Pause Automation</span>
                              </>
                            ) : (
                              <>
                                <Play className="h-3.5 w-3.5 text-emerald-500" />
                                <span>Start / Resume</span>
                              </>
                            )}
                          </button>

                          <div className="my-1 border-t border-slate-100 dark:border-slate-700/70" />

                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setDeletingAutomation(auto);
                            }}
                            className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 font-medium"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Delete Automation</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Name & Description */}
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white line-clamp-1">
                      {auto.name}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                      {auto.description || 'No description provided'}
                    </p>
                  </div>

                  {/* Creator Info */}
                  <div className="rounded-2xl bg-indigo-50/60 dark:bg-indigo-500/10 border border-indigo-200/70 dark:border-indigo-500/20 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-2 min-w-0">
                      <UserIcon className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <span className="text-slate-600 dark:text-slate-300 truncate">
                        Created by:{' '}
                        <strong className="text-slate-900 dark:text-white">
                          {creatorName}
                        </strong>
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 truncate">
                      <Mail className="h-3 w-3 shrink-0" />
                      {creatorEmail}
                    </span>
                  </div>

                  {/* Metadata Grid */}
                  <div className="rounded-2xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200/70 dark:border-slate-800 p-3.5 space-y-1.5 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                        <Clock className="h-3 w-3 text-indigo-500" />
                        Schedule
                      </span>
                      <span className="font-semibold text-slate-700 dark:text-slate-200 text-right">
                        {triggerInfo.scheduleText}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                        <Play className="h-3 w-3 text-emerald-500" />
                        Next Run
                      </span>
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {!auto.isEnabled
                          ? status
                          : auto.frequency === 'MANUAL'
                            ? 'Manual Only'
                            : formatDateTime(auto.nextRunAt)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                        <Calendar className="h-3 w-3 text-slate-400" />
                        Created
                      </span>
                      <span className="text-slate-600 dark:text-slate-300">
                        {formatDateTime(auto.createdAt)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">
                        Last Updated
                      </span>
                      <span className="text-slate-600 dark:text-slate-300 text-right">
                        {formatDateTime(auto.updatedAt)}
                        {auto.updater?.name ? ` by ${auto.updater.name}` : ''}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Quick Footer Actions */}
                <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => handleToggle(auto)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    {auto.isEnabled ? (
                      <>
                        <Pause className="h-3.5 w-3.5" />
                        Pause
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" />
                        Resume
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEdit(auto)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-2xs transition-colors"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeletingAutomation(auto)}
                    className="p-2 rounded-xl border border-rose-200 dark:border-rose-500/20 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
                    title="Delete Automation"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Existing Edit Modal for Standard Automations */}
      <AutomationConfigModal
        isOpen={Boolean(editingAutomationId)}
        workspaces={workspaces}
        editingAutomation={editingAutomation}
        isLoadingDetails={Boolean(
          editingAutomationId &&
            isEditingDetailFetching &&
            !editingDetail?.automation,
        )}
        onClose={() => setEditingAutomationId(null)}
        onSaved={(_saved, msg) => {
          setFeedback({ type: 'success', message: msg });
        }}
      />

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deletingAutomation)}
        title="Delete Automation?"
        message={`Are you sure you want to delete "${deletingAutomation?.name || ''}"? Scheduled runs will stop immediately and cannot be undone.`}
        confirmText="Delete"
        isDestructive
        isLoading={isDeleting}
        onCancel={() => setDeletingAutomation(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
