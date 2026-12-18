'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  X,
  Clock,
  Globe,
  Mail,
  Plus,
  AlertCircle,
  Loader2,
  Workflow,
  Code2,
} from 'lucide-react';
import { apiClient } from '../../lib/api-client';
import { useAuth } from '../../providers/AuthProvider';
import { Board, Workspace } from '../../types/kanban.types';
import {
  AutomationActionType,
  AutomationAnalyzedScriptMeta,
  AutomationDraftPayload,
  AutomationFrequency,
  AutomationRecord,
  AutomationReportPeriod,
  AutomationSourceMode,
  AutomationTriggerType,
} from '../../types/automation.types';
import {
  useCreateAutomationMutation,
  useUpdateAutomationMutation,
} from '../../hooks/useAutomations';
import { Select } from '../ui/Select';

interface AutomationConfigModalProps {
  isOpen: boolean;
  workspaces: Workspace[];
  initialDraft?: AutomationDraftPayload | null;
  editingAutomation?: AutomationRecord | null;
  isLoadingDetails?: boolean;
  conversationId?: string | null;
  onClose: () => void;
  onSaved: (saved: AutomationRecord, message: string) => void;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const WEEKDAYS = [
  { value: 0, short: 'Sun', label: 'Sunday' },
  { value: 1, short: 'Mon', label: 'Monday' },
  { value: 2, short: 'Tue', label: 'Tuesday' },
  { value: 3, short: 'Wed', label: 'Wednesday' },
  { value: 4, short: 'Thu', label: 'Thursday' },
  { value: 5, short: 'Fri', label: 'Friday' },
  { value: 6, short: 'Sat', label: 'Saturday' },
];

const COMMON_TIMEZONES = [
  'UTC',
  'Asia/Kolkata',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Dubai',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
];

function getBrowserTz(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function AutomationConfigModal({
  isOpen,
  workspaces,
  initialDraft,
  editingAutomation,
  isLoadingDetails = false,
  conversationId,
  onClose,
  onSaved,
}: AutomationConfigModalProps) {
  const { user } = useAuth();
  const browserTz = useMemo(() => getBrowserTz(), []);
  const source = editingAutomation || initialDraft;
  const isEditingMemberAutomation = Boolean(
    editingAutomation && user?.id && editingAutomation.userId !== user.id,
  );
  const editingCreator = editingAutomation?.user || editingAutomation?.creator;
  const hydratedKeyRef = useRef<string | null>(null);
  const isDirtyRef = useRef(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [workspaceId, setWorkspaceId] = useState('');
  const [boardId, setBoardId] = useState('');
  const [sourceMode, setSourceMode] =
    useState<AutomationSourceMode>('NATURAL_LANGUAGE');
  const [triggerType, setTriggerType] =
    useState<AutomationTriggerType>('SCHEDULED');
  const [actionType, setActionType] = useState<AutomationActionType>('SEND_PROJECT_REPORT');
  const [reportPeriod, setReportPeriod] = useState<AutomationReportPeriod>('DAILY');
  const [customReportStartDate, setCustomReportStartDate] = useState('');
  const [customReportEndDate, setCustomReportEndDate] = useState('');
  const [customBodyIntro, setCustomBodyIntro] = useState('');
  const [analyzedScriptSummary, setAnalyzedScriptSummary] = useState('');
  const [analyzedScriptCode, setAnalyzedScriptCode] = useState('');
  const [analyzedScriptHash, setAnalyzedScriptHash] = useState('');
  const [analyzedScriptOperations, setAnalyzedScriptOperations] = useState<string[]>([]);
  const [frequency, setFrequency] = useState<AutomationFrequency>('DAILY');
  const [executionTime, setExecutionTime] = useState('09:00');
  const [timezone, setTimezone] = useState(browserTz);
  const [dayOfWeek, setDayOfWeek] = useState(1);
  const [dayOfMonth, setDayOfMonth] = useState(1);
  const [customDaysOfWeek, setCustomDaysOfWeek] = useState<number[]>([1, 3, 5]);
  const [customIntervalDays, setCustomIntervalDays] = useState<number>(2);
  const [customMode, setCustomMode] = useState<'DAYS' | 'INTERVAL'>('DAYS');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [recipientsInput, setRecipientsInput] = useState('');
  const [recipients, setRecipients] = useState<string[]>([]);
  const [ccInput, setCcInput] = useState('');
  const [ccEmails, setCcEmails] = useState<string[]>([]);
  const [emailSubject, setEmailSubject] = useState('');
  const [includeCompleted, setIncludeCompleted] = useState(true);
  const [includePending, setIncludePending] = useState(true);
  const [includeOverdue, setIncludeOverdue] = useState(true);
  const [includeMemberProductivity, setIncludeMemberProductivity] = useState(true);
  const [attachPdf, setAttachPdf] = useState(false);
  const [isEnabled, setIsEnabled] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  const createMutation = useCreateAutomationMutation();
  const updateMutation = useUpdateAutomationMutation();

  const workspaceOptions = useMemo(() => {
    const writable = workspaces.filter((w) => w.userRole !== 'VIEWER');
    const currentId = workspaceId || source?.workspaceId;
    if (currentId && !writable.some((w) => w.id === currentId)) {
      const fromAll = workspaces.find((w) => w.id === currentId);
      if (fromAll) {
        return [fromAll, ...writable];
      }
      if (editingAutomation?.workspace) {
        return [
          {
            id: editingAutomation.workspace.id,
            name: editingAutomation.workspace.name,
            slug: editingAutomation.workspace.slug,
            ownerId: editingAutomation.workspace.ownerId || editingAutomation.userId,
            createdAt: editingAutomation.createdAt,
            updatedAt: editingAutomation.updatedAt,
          } as Workspace,
          ...writable,
        ];
      }
    }
    return writable;
  }, [workspaces, workspaceId, source?.workspaceId, editingAutomation]);

  const timezoneOptions = useMemo(() => {
    const set = new Set(COMMON_TIMEZONES);
    if (browserTz) set.add(browserTz);
    if (source?.timezone) set.add(source.timezone);
    return Array.from(set);
  }, [browserTz, source?.timezone]);

  useEffect(() => {
    if (!isOpen) {
      hydratedKeyRef.current = null;
      isDirtyRef.current = false;
      return;
    }

    if (isLoadingDetails || !source) return;

    const sourceKey = editingAutomation
      ? `edit:${editingAutomation.id}:${editingAutomation.updatedAt}`
      : 'draft';

    if (hydratedKeyRef.current === sourceKey || isDirtyRef.current) {
      return;
    }

    hydratedKeyRef.current = sourceKey;
    setFormError(null);
    setRecipientsInput('');
    setCcInput('');

    setName(source.name || '');
    setDescription(source.description || '');
    setWorkspaceId(source.workspaceId || workspaces[0]?.id || '');
    setBoardId(source.boardId || '');
    setSourceMode(source.sourceMode || 'NATURAL_LANGUAGE');
    setTriggerType(source.triggerType || 'SCHEDULED');
    setActionType(
      source.actionType === 'SEND_TASK_DIGEST'
        ? 'SEND_TASK_DIGEST'
        : 'SEND_PROJECT_REPORT',
    );
    setReportPeriod(source.actionConfig?.reportPeriod || 'DAILY');
    setCustomReportStartDate(source.actionConfig?.customReportStartDate || '');
    setCustomReportEndDate(source.actionConfig?.customReportEndDate || '');
    setCustomBodyIntro(source.actionConfig?.customBodyIntro || '');
    setAnalyzedScriptSummary(source.actionConfig?.analyzedScript?.summary || '');
    setAnalyzedScriptCode(source.actionConfig?.analyzedScript?.originalScript || '');
    setAnalyzedScriptHash(
      source.actionConfig?.analyzedScript?.originalSnippetHash || '',
    );
    setAnalyzedScriptOperations(
      source.actionConfig?.analyzedScript?.mappedOperations || [],
    );
    setFrequency(source.frequency || 'DAILY');
    setExecutionTime(source.executionTime || '09:00');
    setTimezone(source.timezone || browserTz);
    setDayOfWeek(source.dayOfWeek ?? 1);
    setDayOfMonth(source.dayOfMonth ?? 1);
    if (source.customDaysOfWeek?.length) {
      setCustomMode('DAYS');
      setCustomDaysOfWeek(source.customDaysOfWeek);
    } else if (source.customIntervalDays) {
      setCustomMode('INTERVAL');
      setCustomIntervalDays(source.customIntervalDays);
    } else {
      setCustomMode('DAYS');
      setCustomDaysOfWeek([1, 3, 5]);
    }
    setStartDate(source.startDate || '');
    setEndDate(source.endDate || '');
    setRecipients(source.recipients || []);
    setCcEmails(source.ccEmails || []);
    setEmailSubject(source.actionConfig?.emailSubject || `${source.name} — KanbanSync`);
    setIncludeCompleted(source.actionConfig?.includeSections?.completedTasks ?? true);
    setIncludePending(source.actionConfig?.includeSections?.pendingTasks ?? true);
    setIncludeOverdue(source.actionConfig?.includeSections?.overdueTasks ?? true);
    setIncludeMemberProductivity(
      source.actionConfig?.includeSections?.memberProductivity ?? true,
    );
    setAttachPdf(Boolean(source.actionConfig?.attachPdf));
    setIsEnabled(source.isEnabled ?? true);
  }, [isOpen, isLoadingDetails, source, editingAutomation, workspaces, browserTz]);

  const { data: boards = [] } = useQuery<Board[]>({
    queryKey: ['workspace-boards', workspaceId],
    queryFn: async () => {
      const res = await apiClient.get<Board[]>(`/boards?workspaceId=${workspaceId}`);
      return res.data;
    },
    enabled: Boolean(isOpen && workspaceId),
  });

  if (!isOpen) return null;

  const isSaving = createMutation.isPending || updateMutation.isPending;

  const markDirty = () => {
    isDirtyRef.current = true;
  };

  const addEmails = (
    raw: string,
    target: 'to' | 'cc',
  ) => {
    markDirty();
    setFormError(null);
    const items = raw
      .split(/[\s,;]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (items.length === 0) return;

    for (const email of items) {
      if (!EMAIL_REGEX.test(email)) {
        setFormError(`Invalid email address: "${email}"`);
        return;
      }
    }

    if (target === 'to') {
      const next = Array.from(new Set([...recipients, ...items]));
      setRecipients(next);
      setCcEmails((prev) => prev.filter((c) => !next.includes(c)));
      setRecipientsInput('');
    } else {
      const filtered = items.filter((e) => !recipients.includes(e));
      setCcEmails(Array.from(new Set([...ccEmails, ...filtered])));
      setCcInput('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (name.trim().length < 2) {
      setFormError('Automation name must be at least 2 characters.');
      return;
    }

    if (!workspaceId) {
      setFormError('Please select a workspace.');
      return;
    }

    let finalRecipients = [...recipients];
    if (recipientsInput.trim()) {
      const candidate = recipientsInput.trim().toLowerCase();
      if (!EMAIL_REGEX.test(candidate)) {
        setFormError(`Invalid recipient email: "${candidate}"`);
        return;
      }
      if (!finalRecipients.includes(candidate)) finalRecipients.push(candidate);
    }
    if (finalRecipients.length === 0) {
      setFormError('At least one primary recipient email is required.');
      return;
    }

    let finalCc = [...ccEmails];
    if (ccInput.trim()) {
      const candidate = ccInput.trim().toLowerCase();
      if (!EMAIL_REGEX.test(candidate)) {
        setFormError(`Invalid CC email: "${candidate}"`);
        return;
      }
      if (!finalRecipients.includes(candidate) && !finalCc.includes(candidate)) {
        finalCc.push(candidate);
      }
    }

    if (startDate && endDate && startDate > endDate) {
      setFormError('Start date cannot be after End date.');
      return;
    }

    if (frequency === 'CUSTOM' && customMode === 'DAYS' && customDaysOfWeek.length === 0) {
      setFormError('Select at least one weekday for Custom frequency.');
      return;
    }

    if (reportPeriod === 'CUSTOM') {
      if (!customReportStartDate || !customReportEndDate) {
        setFormError('Both custom report start and end dates are required.');
        return;
      }
      if (customReportStartDate > customReportEndDate) {
        setFormError('Custom report start date cannot be after end date.');
        return;
      }
    }

    const hasAnalyzedScriptContent =
      Boolean(analyzedScriptSummary.trim()) ||
      Boolean(analyzedScriptCode.trim()) ||
      Boolean(analyzedScriptHash);

    const nextAnalyzedScript: AutomationAnalyzedScriptMeta | null =
      sourceMode === 'SCRIPT_ASSISTED' && hasAnalyzedScriptContent
        ? {
            summary:
              analyzedScriptSummary.trim() || 'Script-assisted automation',
            originalSnippetHash: analyzedScriptHash || 'edited-script',
            ...(analyzedScriptCode.trim()
              ? { originalScript: analyzedScriptCode }
              : {}),
            mappedOperations:
              analyzedScriptOperations.length > 0
                ? analyzedScriptOperations
                : ['format_and_send_email'],
          }
        : null;

    const payload: AutomationDraftPayload = {
      name: name.trim(),
      description: description.trim() || null,
      sourceMode,
      actionType,
      triggerType,
      frequency,
      executionTime,
      timezone,
      dayOfWeek: frequency === 'WEEKLY' ? dayOfWeek : null,
      dayOfMonth: frequency === 'MONTHLY' ? dayOfMonth : null,
      customDaysOfWeek:
        frequency === 'CUSTOM' && customMode === 'DAYS' ? customDaysOfWeek : null,
      customIntervalDays:
        frequency === 'CUSTOM' && customMode === 'INTERVAL' ? customIntervalDays : null,
      startDate: startDate || null,
      endDate: endDate || null,
      workspaceId,
      boardId: boardId || null,
      recipients: finalRecipients,
      ccEmails: finalCc,
      isEnabled,
      actionConfig: {
        reportPeriod,
        includeSections: {
          completedTasks: includeCompleted,
          pendingTasks: includePending,
          overdueTasks: includeOverdue,
          memberProductivity: includeMemberProductivity,
        },
        attachPdf,
        emailSubject: emailSubject.trim() || `${name.trim()} — KanbanSync`,
        customBodyIntro: customBodyIntro.trim() || null,
        customReportStartDate:
          reportPeriod === 'CUSTOM' ? customReportStartDate || null : null,
        customReportEndDate:
          reportPeriod === 'CUSTOM' ? customReportEndDate || null : null,
        analyzedScript: nextAnalyzedScript,
      },
    };

    try {
      if (editingAutomation) {
        const updated = await updateMutation.mutateAsync({
          id: editingAutomation.id,
          payload,
        });
        onSaved(updated, `Automation "${updated.name}" updated.`);
      } else {
        const created = await createMutation.mutateAsync({
          ...payload,
          conversationId: conversationId ?? null,
        });
        onSaved(created, `Automation "${created.name}" created.`);
      }
      onClose();
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        'Unable to save automation.';
      setFormError(Array.isArray(msg) ? msg.join(', ') : String(msg));
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white dark:bg-[#131722] border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden my-8">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-gradient-to-r from-indigo-50/70 to-purple-50/50 dark:from-indigo-500/5 dark:to-purple-500/5">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-2xl bg-indigo-600 text-white flex items-center justify-center">
              <Workflow className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingAutomation ? 'Edit Automation' : 'Edit & Create Automation'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Review or customize schedule, recipients, and report contents.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} onChange={markDirty} className="p-6 space-y-4 max-h-[78vh] overflow-y-auto text-xs">
          {isLoadingDetails && (
            <div className="py-8 flex items-center justify-center gap-2 text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
              <span>Loading automation configuration...</span>
            </div>
          )}

          {!isLoadingDetails && (
          <>
          {formError && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 px-3.5 py-2.5 flex items-start gap-2 text-rose-700 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {isEditingMemberAutomation && (
            <div className="rounded-xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/20 px-3.5 py-2 text-indigo-800 dark:text-indigo-200 text-[11px]">
              Editing member automation created by{' '}
              <strong>{editingCreator?.name || 'Workspace Member'}</strong>
              {editingCreator?.email ? ` (${editingCreator.email})` : ''}. Original creator and workspace association are preserved.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div className="sm:col-span-2 space-y-1">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Automation Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 px-3 py-2 text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 px-3 py-2">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Enabled</span>
              <input
                type="checkbox"
                checked={isEnabled}
                onChange={(e) => setIsEnabled(e.target.checked)}
                className="h-4 w-4 accent-indigo-600"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="font-semibold text-slate-700 dark:text-slate-300">
              Description (Optional)
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Briefly describe what this automation does"
              className="w-full rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 px-3 py-2 text-slate-900 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Workspace
              </label>
              <Select
                value={workspaceId}
                disabled={isEditingMemberAutomation}
                onChange={(e) => {
                  setWorkspaceId(e.target.value);
                  setBoardId('');
                }}
                className="bg-slate-50 dark:bg-[#0e131f] text-slate-900 dark:text-white disabled:opacity-60"
              >
                <option value="">Select Workspace</option>
                {workspaceOptions.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Board Scope
              </label>
              <Select
                value={boardId}
                onChange={(e) => setBoardId(e.target.value)}
                disabled={!workspaceId}
                className="bg-slate-50 dark:bg-[#0e131f] text-slate-900 dark:text-white"
              >
                <option value="">All Boards in Workspace</option>
                {boards.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Automation Mode
              </label>
              <Select
                value={sourceMode}
                onChange={(e) =>
                  setSourceMode(e.target.value as AutomationSourceMode)
                }
                className="bg-slate-50 dark:bg-[#0e131f] text-slate-900 dark:text-white"
              >
                <option value="NATURAL_LANGUAGE">Natural Language</option>
                <option value="SCRIPT_ASSISTED">Script-Assisted</option>
              </Select>
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Trigger Type
              </label>
              <Select
                value={triggerType}
                onChange={(e) =>
                  setTriggerType(e.target.value as AutomationTriggerType)
                }
                className="bg-slate-50 dark:bg-[#0e131f] text-slate-900 dark:text-white"
              >
                <option value="SCHEDULED">Scheduled</option>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Action Type
              </label>
              <Select
                value={actionType}
                onChange={(e) => setActionType(e.target.value as AutomationActionType)}
                className="bg-slate-50 dark:bg-[#0e131f] text-slate-900 dark:text-white"
              >
                <option value="SEND_PROJECT_REPORT">Project Progress Report Email</option>
                <option value="SEND_TASK_DIGEST">Workspace Task Digest Email</option>
              </Select>
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Report Period
              </label>
              <Select
                value={reportPeriod}
                onChange={(e) =>
                  setReportPeriod(e.target.value as AutomationReportPeriod)
                }
                className="bg-slate-50 dark:bg-[#0e131f] text-slate-900 dark:text-white"
              >
                <option value="DAILY">Daily</option>
                <option value="WEEKLY">Weekly</option>
                <option value="MONTHLY">Monthly</option>
                <option value="CUSTOM">Custom Date Range</option>
              </Select>
            </div>
          </div>

          {reportPeriod === 'CUSTOM' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Report Start Date
                </label>
                <input
                  type="date"
                  required
                  value={customReportStartDate}
                  onChange={(e) => setCustomReportStartDate(e.target.value)}
                  className="w-full rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 px-3 py-2"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Report End Date
                </label>
                <input
                  type="date"
                  required
                  value={customReportEndDate}
                  onChange={(e) => setCustomReportEndDate(e.target.value)}
                  className="w-full rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 px-3 py-2"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Frequency
              </label>
              <Select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as AutomationFrequency)}
                className="bg-slate-50 dark:bg-[#0e131f] text-slate-900 dark:text-white"
              >
                <option value="DAILY">Daily</option>
                <option value="WEEKLY">Weekly</option>
                <option value="MONTHLY">Monthly</option>
                <option value="CUSTOM">Custom</option>
              </Select>
            </div>
            <div className="space-y-1">
              <label className="flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-300">
                <Clock className="h-3.5 w-3.5 text-slate-400" /> Time
              </label>
              <input
                type="time"
                required
                value={executionTime}
                onChange={(e) => setExecutionTime(e.target.value)}
                className="w-full h-[38px] rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 px-3 py-2 text-slate-900 dark:text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-300">
                <Globe className="h-3.5 w-3.5 text-slate-400" /> Timezone
              </label>
              <Select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="bg-slate-50 dark:bg-[#0e131f] text-slate-900 dark:text-white"
              >
                {timezoneOptions.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {frequency === 'WEEKLY' && (
            <div className="space-y-1">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Day of Week
              </label>
              <Select
                value={dayOfWeek}
                onChange={(e) => setDayOfWeek(Number(e.target.value))}
                className="bg-slate-50 dark:bg-[#0e131f] text-slate-900 dark:text-white"
              >
                {WEEKDAYS.map((d) => (
                  <option key={d.value} value={d.value}>
                    Every {d.label}
                  </option>
                ))}
              </Select>
            </div>
          )}

          {frequency === 'MONTHLY' && (
            <div className="space-y-1">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Day of Month (1–31)
              </label>
              <input
                type="number"
                min={1}
                max={31}
                value={dayOfMonth}
                onChange={(e) =>
                  setDayOfMonth(
                    Math.max(1, Math.min(31, Number(e.target.value) || 1)),
                  )
                }
                className="w-full rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 px-3 py-2 text-slate-900 dark:text-white"
              />
            </div>
          )}

          {frequency === 'CUSTOM' && (
            <div className="rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 p-3 space-y-2">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    markDirty();
                    setCustomMode('DAYS');
                  }}
                  className={`px-2.5 py-1 rounded-lg font-semibold ${
                    customMode === 'DAYS'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-white dark:bg-[#131722] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Weekdays
                </button>
                <button
                  type="button"
                  onClick={() => {
                    markDirty();
                    setCustomMode('INTERVAL');
                  }}
                  className={`px-2.5 py-1 rounded-lg font-semibold ${
                    customMode === 'INTERVAL'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-white dark:bg-[#131722] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Every N Days
                </button>
              </div>
              {customMode === 'DAYS' ? (
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAYS.map((d) => {
                    const selected = customDaysOfWeek.includes(d.value);
                    return (
                      <button
                        key={d.value}
                        type="button"
                        onClick={() => {
                          markDirty();
                          setCustomDaysOfWeek((prev) =>
                            prev.includes(d.value)
                              ? prev.filter((x) => x !== d.value)
                              : [...prev, d.value].sort((a, b) => a - b),
                          );
                        }}
                        className={`px-2.5 py-1 rounded-lg font-semibold border ${
                          selected
                            ? 'bg-indigo-600 border-indigo-600 text-white'
                            : 'bg-white dark:bg-[#131722] border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {d.short}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <input
                  type="number"
                  min={1}
                  max={90}
                  value={customIntervalDays}
                  onChange={(e) =>
                    setCustomIntervalDays(
                      Math.max(1, Math.min(90, Number(e.target.value) || 1)),
                    )
                  }
                  className="w-24 rounded-lg bg-white dark:bg-[#131722] border border-slate-200 dark:border-slate-700 px-2.5 py-1"
                />
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Start Date (Optional)
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 px-3 py-2"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                End Date (Optional)
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 px-3 py-2"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-300">
              <Mail className="h-3.5 w-3.5 text-slate-400" /> Recipients (To)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={recipientsInput}
                onChange={(e) => setRecipientsInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault();
                    addEmails(recipientsInput, 'to');
                  }
                }}
                placeholder="manager@company.com"
                className="flex-1 rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 px-3 py-2"
              />
              <button
                type="button"
                onClick={() => addEmails(recipientsInput, 'to')}
                className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-semibold"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {recipients.map((email) => (
                <span
                  key={email}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/20"
                >
                  {email}
                  <button
                    type="button"
                    onClick={() => {
                      markDirty();
                      setRecipients((prev) => prev.filter((x) => x !== email));
                    }}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="font-semibold text-slate-700 dark:text-slate-300">
              CC Recipients (Optional)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={ccInput}
                onChange={(e) => setCcInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault();
                    addEmails(ccInput, 'cc');
                  }
                }}
                placeholder="teamlead@company.com"
                className="flex-1 rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 px-3 py-2"
              />
              <button
                type="button"
                onClick={() => addEmails(ccInput, 'cc')}
                className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-semibold"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ccEmails.map((email) => (
                <span
                  key={email}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                >
                  {email}
                  <button
                    type="button"
                    onClick={() => {
                      markDirty();
                      setCcEmails((prev) => prev.filter((x) => x !== email));
                    }}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <label className="font-semibold text-slate-700 dark:text-slate-300">
              Email Subject
            </label>
            <input
              type="text"
              required
              value={emailSubject}
              onChange={(e) => setEmailSubject(e.target.value)}
              className="w-full rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 px-3 py-2"
            />
          </div>

          <div className="space-y-1">
            <label className="font-semibold text-slate-700 dark:text-slate-300">
              Custom Email Intro (Optional)
            </label>
            <input
              type="text"
              value={customBodyIntro}
              onChange={(e) => setCustomBodyIntro(e.target.value)}
              placeholder="Optional note shown at the top of the report email"
              className="w-full rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 px-3 py-2"
            />
          </div>

          {(sourceMode === 'SCRIPT_ASSISTED' ||
            Boolean(analyzedScriptSummary) ||
            Boolean(analyzedScriptCode)) && (
            <div className="rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 p-3 space-y-2.5">
              <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
                <Code2 className="h-3.5 w-3.5 text-indigo-500" />
                <span>Analyzed Script Configuration</span>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Script Intent Summary
                </label>
                <input
                  type="text"
                  value={analyzedScriptSummary}
                  onChange={(e) => setAnalyzedScriptSummary(e.target.value)}
                  placeholder="Describe the sandboxed intent of this script"
                  className="w-full rounded-xl bg-white dark:bg-[#131722] border border-slate-200 dark:border-slate-700 px-3 py-2"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Script / Pseudocode (Statically Validated)
                </label>
                <textarea
                  rows={4}
                  value={analyzedScriptCode}
                  onChange={(e) => setAnalyzedScriptCode(e.target.value)}
                  placeholder="// Paste or update your safe automation script"
                  className="w-full rounded-xl bg-white dark:bg-[#131722] border border-slate-200 dark:border-slate-700 px-3 py-2 font-mono text-[11px]"
                />
              </div>
              {analyzedScriptOperations.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {analyzedScriptOperations.map((op) => (
                    <span
                      key={op}
                      className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/20 text-[10px] font-semibold"
                    >
                      {op}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 p-3 space-y-2">
            <p className="font-semibold text-slate-700 dark:text-slate-300">
              Report Includes
            </p>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={includeCompleted}
                  onChange={(e) => setIncludeCompleted(e.target.checked)}
                />
                <span>Completed tasks</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={includePending}
                  onChange={(e) => setIncludePending(e.target.checked)}
                />
                <span>Pending tasks</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={includeOverdue}
                  onChange={(e) => setIncludeOverdue(e.target.checked)}
                />
                <span>Overdue tasks</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={includeMemberProductivity}
                  onChange={(e) => setIncludeMemberProductivity(e.target.checked)}
                />
                <span>Member productivity</span>
              </label>
              <label className="flex items-center gap-2 col-span-2">
                <input
                  type="checkbox"
                  checked={attachPdf}
                  onChange={(e) => setAttachPdf(e.target.checked)}
                />
                <span>Attach PDF report</span>
              </label>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-semibold disabled:opacity-50"
            >
              {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {editingAutomation ? 'Save Changes' : 'Save & Create Automation'}
            </button>
          </div>
          </>
          )}
        </form>
      </div>
    </div>
  );
}
