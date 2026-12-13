'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Database,
  FlaskConical,
  FolderGit2,
  Globe,
  Info,
  Loader2,
  Save,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { apiClient } from '../../lib/api-client';
import { Board, Workspace } from '../../types/kanban.types';
import { AutomationFrequency } from '../../types/automation.types';
import {
  CreateProjectSummaryPayload,
  ProjectSummaryCard,
  ProjectSummaryIncludedSections,
  ProjectSummaryType,
  ScriptExecutionOutcome,
  ScriptLanguage,
  SUMMARY_TYPE_LABELS,
} from '../../types/project-summary.types';
import {
  useCreateProjectSummaryMutation,
  useProjectSummaryCapabilitiesQuery,
  useTestCustomScriptMutation,
  useUpdateProjectSummaryMutation,
} from '../../hooks/useProjectSummaries';
import { ScriptCodeEditor } from './ScriptCodeEditor';
import {
  SummaryGenerationMode,
  SummaryModeCards,
} from './SummaryModeCards';

interface ProjectSummaryFormProps {
  mode: 'create' | 'edit';
  initialSummary?: ProjectSummaryCard;
}

const STARTER_SCRIPTS: Record<ScriptLanguage, string> = {
  javascript: `// Define custom input variables directly in your script
const targetCompletionPct = 80;
// Optional external HTTPS GET:
// const external = await helpers.fetchJson('https://api.example.com/status');

// Read-only selected project metrics are available in \`input\`
const { totalTasks = 0, completedTasks = 0, overdueTasks = 0 } = input.counts || {};
const completionRatio = totalTasks > 0
  ? helpers.round((completedTasks / totalTasks) * 100, 1)
  : 0;

return {
  targetCompletionPct,
  meetsTarget: completionRatio >= targetCompletionPct,
  customCompletionRatio: completionRatio,
  overdueRiskLevel: overdueTasks > 3 ? "HIGH" : overdueTasks > 0 ? "MEDIUM" : "LOW",
  topPendingCount: (input.pendingTasks || []).length,
};`,
  typescript: `// Define typed input variables directly in your script
const targetCompletionPct = 80;

interface CustomSummaryMetrics {
  targetCompletionPct: number;
  meetsTarget: boolean;
  customCompletionRatio: number;
  overdueRiskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  memberCount: number;
}

const { totalTasks = 0, completedTasks = 0, overdueTasks = 0 } = input.counts || {};
const completionRatio = totalTasks > 0
  ? helpers.round((completedTasks / totalTasks) * 100, 1)
  : 0;

const result: CustomSummaryMetrics = {
  targetCompletionPct,
  meetsTarget: completionRatio >= targetCompletionPct,
  customCompletionRatio: completionRatio,
  overdueRiskLevel: overdueTasks > 3 ? 'HIGH' : overdueTasks > 0 ? 'MEDIUM' : 'LOW',
  memberCount: (input.memberProductivity || []).length,
};

return result;`,
  python: `# Define custom input variables directly in your script
target_completion_pct = 80
# Optional external HTTPS GET:
# external = helpers.fetchJson("https://api.example.com/status")

# Read-only selected project data is available in \`input\` dict
counts = input.get("counts", {})
total = counts.get("totalTasks", 0)
completed = counts.get("completedTasks", 0)
overdue = counts.get("overdueTasks", 0)

ratio = round((completed / total) * 100, 1) if total > 0 else 0
result = {
    "targetCompletionPct": target_completion_pct,
    "meetsTarget": ratio >= target_completion_pct,
    "customCompletionRatio": ratio,
    "overdueRiskLevel": "HIGH" if overdue > 3 else ("MEDIUM" if overdue > 0 else "LOW"),
    "memberCount": len(input.get("memberProductivity", [])),
}`,
};

const DATA_OPTIONS: Array<{
  key: keyof ProjectSummaryIncludedSections;
  label: string;
}> = [
  { key: 'overview', label: 'Workspace Overview' },
  { key: 'completedTasks', label: 'Task Completion' },
  { key: 'pendingTasks', label: 'Pending Tasks' },
  { key: 'memberProductivity', label: 'Member-Wise Productivity' },
  { key: 'teamActivity', label: 'Team Activity' },
  { key: 'overdueTasks', label: 'Overdue Tasks' },
  { key: 'taskActivityHistory', label: 'Task Activity History' },
  { key: 'commentsAndDiscussions', label: 'Comments and Discussions' },
];

const WEEKDAYS = [
  { value: 0, label: 'Sunday' },
  { value: 1, label: 'Monday' },
  { value: 2, label: 'Tuesday' },
  { value: 3, label: 'Wednesday' },
  { value: 4, label: 'Thursday' },
  { value: 5, label: 'Friday' },
  { value: 6, label: 'Saturday' },
];

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function getBrowserTz(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

function resolveInitialMode(
  initialSummary?: ProjectSummaryCard,
): SummaryGenerationMode {
  if (initialSummary?.config?.scriptConfig?.enabled) {
    return 'AI_SCRIPT';
  }
  return 'AI_RESEARCH';
}

export function ProjectSummaryForm({
  mode,
  initialSummary,
}: ProjectSummaryFormProps) {
  const router = useRouter();
  const browserTz = useMemo(() => getBrowserTz(), []);

  const { data: workspaces = [], isLoading: isWorkspacesLoading } = useQuery<
    Workspace[]
  >({
    queryKey: ['workspaces'],
    queryFn: async () => {
      const res = await apiClient.get<Workspace[]>('/workspaces');
      return res.data;
    },
  });

  const { data: capabilities } = useProjectSummaryCapabilitiesQuery();

  const writableWorkspaces = useMemo(
    () => workspaces.filter((w) => w.userRole !== 'VIEWER'),
    [workspaces],
  );

  // 1. Basic Information
  const [title, setTitle] = useState(initialSummary?.title || '');
  const [description, setDescription] = useState(
    initialSummary?.description || '',
  );
  const [workspaceId, setWorkspaceId] = useState(
    initialSummary?.workspaceId || '',
  );
  const [boardId, setBoardId] = useState(initialSummary?.boardId || '');

  // 2. Generation Mode (2 compact cards: AI_RESEARCH | AI_SCRIPT)
  const [generationMode, setGenerationMode] = useState<SummaryGenerationMode>(
    () => resolveInitialMode(initialSummary),
  );

  // 3. Select Data to Include (nothing selected by default in create mode)
  const [includeSections, setIncludeSections] =
    useState<ProjectSummaryIncludedSections>(() => ({
      overview: initialSummary?.config?.includeSections?.overview ?? false,
      completedTasks:
        initialSummary?.config?.includeSections?.completedTasks ?? false,
      pendingTasks:
        initialSummary?.config?.includeSections?.pendingTasks ?? false,
      overdueTasks:
        initialSummary?.config?.includeSections?.overdueTasks ?? false,
      memberProductivity:
        initialSummary?.config?.includeSections?.memberProductivity ?? false,
      teamActivity:
        initialSummary?.config?.includeSections?.teamActivity ?? false,
      taskActivityHistory:
        initialSummary?.config?.includeSections?.taskActivityHistory ?? false,
      commentsAndDiscussions:
        initialSummary?.config?.includeSections?.commentsAndDiscussions ?? false,
    }));

  const [useCustomDateRange, setUseCustomDateRange] = useState(
    initialSummary?.summaryType === 'CUSTOM_DATE_RANGE',
  );
  const [summaryTimeframe, setSummaryTimeframe] = useState<ProjectSummaryType>(
    initialSummary?.summaryType &&
      initialSummary.summaryType !== 'CUSTOM_DATE_RANGE'
      ? initialSummary.summaryType
      : 'WEEKLY_ACTIVITY',
  );
  const [customStartDate, setCustomStartDate] = useState(
    initialSummary?.config?.customStartDate || getTodayIso(),
  );
  const [customEndDate, setCustomEndDate] = useState(
    initialSummary?.config?.customEndDate || getTodayIso(),
  );

  // 4A. AI Research Configuration
  const [aiPrompt, setAiPrompt] = useState(
    initialSummary?.config?.aiConfig?.prompt || '',
  );

  const selectedWorkspace = useMemo(
    () => workspaces.find((w) => w.id === workspaceId) || null,
    [workspaces, workspaceId],
  );

  // 4B. AI + Script Configuration
  const [scriptName, setScriptName] = useState(
    initialSummary?.config?.scriptConfig?.name || 'Custom Metrics Script',
  );
  const [scriptDescription, setScriptDescription] = useState(
    initialSummary?.config?.scriptConfig?.description || '',
  );
  const [scriptLanguage, setScriptLanguage] = useState<ScriptLanguage>(
    initialSummary?.config?.scriptConfig?.language || 'javascript',
  );
  const [scriptCode, setScriptCode] = useState(
    initialSummary?.config?.scriptConfig?.code || STARTER_SCRIPTS.javascript,
  );
  const [scriptSavedNotice, setScriptSavedNotice] = useState<string | null>(
    null,
  );
  const [scriptLastTestedAt, setScriptLastTestedAt] = useState<string | null>(
    initialSummary?.config?.scriptConfig?.lastTestedAt || null,
  );
  const [testOutcome, setTestOutcome] = useState<ScriptExecutionOutcome | null>(
    null,
  );

  // 5. Scheduling Configuration
  const [isEnabled, setIsEnabled] = useState(initialSummary?.isEnabled ?? true);
  const [frequency, setFrequency] = useState<AutomationFrequency | 'MANUAL'>(
    initialSummary?.frequency || 'MANUAL',
  );
  const [executionTime, setExecutionTime] = useState(
    initialSummary?.executionTime || '09:00',
  );
  const [timezone, setTimezone] = useState(
    initialSummary?.timezone || browserTz,
  );
  const [dayOfWeek, setDayOfWeek] = useState(initialSummary?.dayOfWeek ?? 1);
  const [dayOfMonth, setDayOfMonth] = useState(
    initialSummary?.dayOfMonth ?? 1,
  );

  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!workspaceId && writableWorkspaces.length > 0 && mode === 'create') {
      setWorkspaceId(writableWorkspaces[0].id);
    }
  }, [workspaceId, writableWorkspaces, mode]);

  const { data: boards = [] } = useQuery<Board[]>({
    queryKey: ['workspace-boards', workspaceId],
    queryFn: async () => {
      const res = await apiClient.get<Board[]>(
        `/boards?workspaceId=${workspaceId}`,
      );
      return res.data;
    },
    enabled: Boolean(workspaceId),
  });

  const createMutation = useCreateProjectSummaryMutation();
  const updateMutation = useUpdateProjectSummaryMutation();
  const testScriptMutation = useTestCustomScriptMutation();

  const supportedLanguages = useMemo(
    () =>
      capabilities?.supportedLanguages || [
        {
          id: 'javascript' as ScriptLanguage,
          label: 'JavaScript (Node.js Sandbox)',
          version: 'Node',
          available: true,
        },
        {
          id: 'typescript' as ScriptLanguage,
          label: 'TypeScript (Transpiled Sandbox)',
          version: 'TS 5.x',
          available: true,
        },
      ],
    [capabilities],
  );

  const effectiveSummaryType: ProjectSummaryType = useCustomDateRange
    ? 'CUSTOM_DATE_RANGE'
    : summaryTimeframe;

  const legacyInputConfig = useMemo(
    () =>
      mode === 'edit'
        ? initialSummary?.config?.scriptConfig?.inputConfig || {}
        : {},
    [mode, initialSummary],
  );

  const legacyAllowedDomains = useMemo(
    () =>
      mode === 'edit'
        ? initialSummary?.config?.scriptConfig?.allowedDomains || []
        : [],
    [mode, initialSummary],
  );

  const handleLanguageChange = (nextLang: ScriptLanguage) => {
    const currentStarter = STARTER_SCRIPTS[scriptLanguage];
    setScriptLanguage(nextLang);
    if (!scriptCode.trim() || scriptCode.trim() === currentStarter.trim()) {
      setScriptCode(STARTER_SCRIPTS[nextLang]);
    }
    setTestOutcome(null);
    setScriptSavedNotice(null);
  };

  const handleTestScript = async () => {
    setFormError(null);
    setScriptSavedNotice(null);
    if (!workspaceId) {
      setFormError('Select a workspace first to test your script.');
      return;
    }

    try {
      const res = await testScriptMutation.mutateAsync({
        workspaceId,
        boardId: boardId || null,
        summaryType: effectiveSummaryType,
        language: scriptLanguage,
        code: scriptCode,
        inputConfig: legacyInputConfig,
        allowedDomains: legacyAllowedDomains,
      });
      setTestOutcome(res);
      if (res.ok) {
        setScriptLastTestedAt(new Date().toISOString());
      }
    } catch (err: any) {
      setTestOutcome({
        ok: false,
        language: scriptLanguage,
        durationMs: 0,
        data: null,
        logs: [],
        error:
          err?.response?.data?.message ||
          err?.message ||
          'Unable to test script.',
      });
    }
  };

  const handleSaveScriptSection = () => {
    setFormError(null);
    if (!scriptName.trim()) {
      setFormError('Enter a Script Name before saving the script configuration.');
      return;
    }
    if (!scriptCode.trim()) {
      setFormError('Enter script code before saving.');
      return;
    }
    setScriptSavedNotice(
      `Script "${scriptName.trim()}" validated and ready. Click "${mode === 'create' ? 'Create Summary' : 'Save Changes'}" below to persist.`,
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!title.trim() || title.trim().length < 2) {
      setFormError('Summary Title must be at least 2 characters.');
      return;
    }
    if (!workspaceId) {
      setFormError('Please select a workspace.');
      return;
    }

    if (useCustomDateRange) {
      if (!customStartDate || !customEndDate || customStartDate > customEndDate) {
        setFormError('Provide a valid Custom Date Range (Start <= End).');
        return;
      }
    }

    const isScriptMode = generationMode === 'AI_SCRIPT';

    if (isScriptMode && !scriptCode.trim()) {
      setFormError('Script code is required.');
      return;
    }

    const trimmedAiPrompt = aiPrompt.trim();

    const payload: CreateProjectSummaryPayload = {
      title: title.trim(),
      description: description.trim() || null,
      workspaceId,
      boardId: boardId || null,
      summaryType: effectiveSummaryType,
      includeSections,
      customStartDate: useCustomDateRange ? customStartDate : null,
      customEndDate: useCustomDateRange ? customEndDate : null,
      aiConfig: {
        enabled: true,
        includeExternalResearch: Boolean(trimmedAiPrompt),
        researchScope: 'AUTO',
        prompt: trimmedAiPrompt || null,
      },
      scriptConfig: {
        enabled: isScriptMode,
        name: scriptName.trim() || 'Custom Script',
        description: scriptDescription.trim() || null,
        language: scriptLanguage,
        code: isScriptMode ? scriptCode : '',
        inputConfig: isScriptMode ? legacyInputConfig : {},
        allowExternalApi: isScriptMode ? true : false,
        allowedDomains: isScriptMode ? legacyAllowedDomains : [],
        lastTestedAt: isScriptMode ? scriptLastTestedAt : null,
      },
      isEnabled,
      frequency,
      executionTime,
      timezone,
      dayOfWeek: frequency === 'WEEKLY' ? dayOfWeek : null,
      dayOfMonth: frequency === 'MONTHLY' ? dayOfMonth : null,
    };

    try {
      if (mode === 'create') {
        const created = await createMutation.mutateAsync(payload);
        router.push(`/project-summary/${created.id}`);
      } else if (initialSummary) {
        const { workspaceId: _immutableWorkspaceId, ...updatePayload } = payload;
        await updateMutation.mutateAsync({
          id: initialSummary.id,
          payload: updatePayload,
        });
        router.push(`/project-summary/${initialSummary.id}`);
      }
    } catch (err: any) {
      const raw = err?.response?.data?.message;
      setFormError(
        Array.isArray(raw)
          ? raw.join(', ')
          : raw || 'Failed to save project summary.',
      );
    }
  };

  const isSubmitting = createMutation.isPending || updateMutation.isPending;

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Page Header */}
      <div className="space-y-1">
        <Link
          href="/project-summary"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors mb-1"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Project Summary</span>
        </Link>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          {mode === 'create' ? 'Create Project Summary' : 'Edit Project Summary'}
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          Configure how you want your project information to be collected and summarized.
        </p>
      </div>

      {formError && (
        <div className="rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 px-4 py-3 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{formError}</span>
        </div>
      )}

      {/* 1. Basic Information */}
      <section className="rounded-3xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800 p-5 shadow-2xs space-y-4">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 pb-2.5">
          Basic Information
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
          <div className="md:col-span-6">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Summary Title <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Weekly Engineering Sprint Summary"
              className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>

          <div className="md:col-span-6">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Short Description
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional note on who or what this summary is for"
              className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>

          <div className="md:col-span-6">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Workspace <span className="text-rose-500">*</span>
            </label>
            <select
              required
              disabled={mode === 'edit' || isWorkspacesLoading}
              value={workspaceId}
              onChange={(e) => {
                setWorkspaceId(e.target.value);
                setBoardId('');
              }}
              className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 disabled:opacity-60"
            >
              <option value="">Select workspace...</option>
              {writableWorkspaces.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name} ({ws.userRole})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-6">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Board <span className="text-slate-400 font-normal">(Optional)</span>
            </label>
            <select
              value={boardId}
              onChange={(e) => setBoardId(e.target.value)}
              disabled={!workspaceId}
              className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 disabled:opacity-60"
            >
              <option value="">All Boards in Workspace</option>
              {boards.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* 2. Choose Summary Generation Mode (Two small cards only) */}
      <section className="space-y-2.5">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
          Choose Summary Generation Mode
        </h2>
        <SummaryModeCards
          selectedMode={generationMode}
          onSelectMode={(nextMode) => {
            setGenerationMode(nextMode);
            setFormError(null);
          }}
        />
      </section>

      {/* 3. Select Data to Include */}
      <section className="rounded-3xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800 p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-indigo-500" />
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Select Data to Include
            </h2>
          </div>

          {!useCustomDateRange && (
            <select
              value={summaryTimeframe}
              onChange={(e) =>
                setSummaryTimeframe(e.target.value as ProjectSummaryType)
              }
              aria-label="Summary Timeframe"
              className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              {(Object.entries(SUMMARY_TYPE_LABELS) as Array<[ProjectSummaryType, string]>)
                .filter(([key]) => key !== 'CUSTOM_DATE_RANGE')
                .map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
            </select>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {DATA_OPTIONS.map(({ key, label }) => {
            const checked = Boolean(includeSections[key]);
            return (
              <button
                key={key}
                type="button"
                role="checkbox"
                aria-checked={checked}
                onClick={() =>
                  setIncludeSections((prev) => ({
                    ...prev,
                    [key]: !checked,
                  }))
                }
                className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl border text-xs font-semibold transition-all text-left ${
                  checked
                    ? 'bg-indigo-50/70 dark:bg-indigo-500/15 border-indigo-400/80 dark:border-indigo-500/40 text-indigo-700 dark:text-indigo-200'
                    : 'bg-slate-50/70 dark:bg-[#0e131f] border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <span>{label}</span>
                <span
                  className={`h-4 w-4 rounded-md flex items-center justify-center border shrink-0 transition-colors ${
                    checked
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'border-slate-300 dark:border-slate-700 text-transparent'
                  }`}
                >
                  <Check className="h-3 w-3 stroke-[2.5]" />
                </span>
              </button>
            );
          })}

          <button
            type="button"
            role="checkbox"
            aria-checked={useCustomDateRange}
            onClick={() => setUseCustomDateRange((prev) => !prev)}
            className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl border text-xs font-semibold transition-all text-left ${
              useCustomDateRange
                ? 'bg-indigo-50/70 dark:bg-indigo-500/15 border-indigo-400/80 dark:border-indigo-500/40 text-indigo-700 dark:text-indigo-200'
                : 'bg-slate-50/70 dark:bg-[#0e131f] border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <span>Custom Date Range</span>
            <span
              className={`h-4 w-4 rounded-md flex items-center justify-center border shrink-0 transition-colors ${
                useCustomDateRange
                  ? 'bg-indigo-600 border-indigo-600 text-white'
                  : 'border-slate-300 dark:border-slate-700 text-transparent'
              }`}
            >
              <Check className="h-3 w-3 stroke-[2.5]" />
            </span>
          </button>
        </div>

        {useCustomDateRange && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Start Date
              </label>
              <input
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                End Date
              </label>
              <input
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>
        )}
      </section>

      {/* 4. Dynamic Configuration (AI Research always shown; Script shown when AI + Script selected) */}
      {(generationMode === 'AI_RESEARCH' || generationMode === 'AI_SCRIPT') && (
        <section className="rounded-3xl bg-white dark:bg-[#131722] border border-indigo-200/80 dark:border-indigo-500/30 p-5 shadow-2xs space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
            <div className="flex items-center gap-2.5">
              <Globe className="h-4 w-4 text-indigo-500" />
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                AI Research Configuration
              </h2>
            </div>

            {selectedWorkspace?.repositoryConfig?.localPath ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-500/20">
                <FolderGit2 className="h-3.5 w-3.5" />
                Local Codebase Connected
                {selectedWorkspace.repositoryConfig.label
                  ? `: ${selectedWorkspace.repositoryConfig.label}`
                  : ''}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-slate-100 dark:bg-[#0e131f] text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-800">
                <FolderGit2 className="h-3.5 w-3.5" />
                No local folder linked (configure in Workspace Settings)
              </span>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              What additional information should AI research?{' '}
              <span className="text-slate-400 font-normal">(Optional)</span>
            </label>
            <textarea
              rows={3}
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              placeholder="e.g. Give me a summary of my project, check what features were added last week, or research external technology trends."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
            <div className="flex flex-wrap items-center gap-1.5 mt-2">
              <span className="text-[10px] font-semibold text-slate-400">
                Try asking:
              </span>
              {[
                'Give me a summary of my project.',
                'What features were added in my project last week?',
                'What development activities happened in my project today?',
                'Find the latest technology trends related to our project stack.',
              ].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => setAiPrompt(sample)}
                  className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-[#0e131f] hover:bg-indigo-50 dark:hover:bg-indigo-500/15 text-[10px] text-slate-600 dark:text-slate-300 hover:text-indigo-700 dark:hover:text-indigo-300 border border-slate-200/80 dark:border-slate-800 transition-colors text-left"
                >
                  {sample}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-400 mt-1.5">
              Leave blank to generate an AI summary using selected internal workspace data only. When you ask a question, AI automatically determines whether to analyze your connected project codebase, search external web sources, or use both.
            </p>
          </div>

          {capabilities && !capabilities.webSearchConfigured && (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200 flex items-center gap-2">
              <Info className="h-3.5 w-3.5 shrink-0" />
              <span>
                External web search requires <code>TAVILY_API_KEY</code> in the backend environment; local project analysis and internal workspace synthesis still work without it.
              </span>
            </div>
          )}
        </section>
      )}

      {generationMode === 'AI_SCRIPT' && (
        <section className="rounded-3xl bg-white dark:bg-[#131722] border border-indigo-200/80 dark:border-indigo-500/30 p-5 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-2.5">
            <div className="flex items-center gap-2.5">
              <Code2 className="h-4 w-4 text-indigo-500" />
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Script Configuration
              </h2>
            </div>

            <button
              type="button"
              onClick={() => setScriptCode(STARTER_SCRIPTS[scriptLanguage])}
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Load Starter Template
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Script Name
              </label>
              <input
                type="text"
                value={scriptName}
                onChange={(e) => setScriptName(e.target.value)}
                placeholder="e.g. Custom Sprint Velocity Calculator"
                className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Programming Language
              </label>
              <select
                value={scriptLanguage}
                onChange={(e) =>
                  handleLanguageChange(e.target.value as ScriptLanguage)
                }
                className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
              >
                {supportedLanguages.map((lang) => (
                  <option key={lang.id} value={lang.id}>
                    {lang.label} ({lang.version})
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Script Description
              </label>
              <input
                type="text"
                value={scriptDescription}
                onChange={(e) => setScriptDescription(e.target.value)}
                placeholder="Describe what additional metric or calculation this script performs..."
                className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Code Editor (Isolated Sandbox • 5s timeout • 64 MB limit)
            </label>
            <ScriptCodeEditor
              value={scriptCode}
              onChange={(v) => {
                setScriptCode(v);
                setScriptSavedNotice(null);
              }}
              language={scriptLanguage}
              height="260px"
            />
            <p className="text-[11px] text-slate-400 mt-1.5">
              Define input variables directly inside your script, read selected workspace data via{' '}
              <code>input.*</code>, and call public HTTPS JSON APIs via{' '}
              <code>helpers.fetchJson(&apos;https://...&apos;)</code>{' '}
              (or add <code>{scriptLanguage === 'python' ? '# @allow-domains: host' : '// @allow-domains: host'}</code> for dynamic URLs).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={testScriptMutation.isPending}
              onClick={handleTestScript}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold disabled:opacity-50 transition-colors"
            >
              {testScriptMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FlaskConical className="h-3.5 w-3.5" />
              )}
              Test Script
            </button>

            <button
              type="button"
              onClick={handleSaveScriptSection}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <Save className="h-3.5 w-3.5 text-indigo-500" />
              Save Script
            </button>
          </div>

          {scriptSavedNotice && (
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{scriptSavedNotice}</span>
            </div>
          )}

          {testOutcome && (
            <div
              className={`rounded-2xl border p-4 space-y-2 text-xs ${
                testOutcome.ok
                  ? 'bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/20'
                  : 'bg-rose-50/70 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/20'
              }`}
            >
              <div className="flex items-center justify-between font-bold">
                <span
                  className={
                    testOutcome.ok
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-rose-700 dark:text-rose-300'
                  }
                >
                  {testOutcome.ok
                    ? `Test Passed (${testOutcome.durationMs}ms)`
                    : 'Test Failed'}
                </span>
                {testOutcome.astMetadata?.functions &&
                  testOutcome.astMetadata.functions.length > 0 && (
                    <span className="text-[11px] font-normal text-slate-500">
                      Functions: {testOutcome.astMetadata.functions.join(', ')}
                    </span>
                  )}
              </div>
              {testOutcome.error && (
                <p className="text-rose-700 dark:text-rose-300">
                  {testOutcome.error}
                </p>
              )}
              {testOutcome.ok && (
                <pre className="p-3 rounded-xl bg-[#0c0d12] text-emerald-300 overflow-x-auto text-[11px]">
                  {JSON.stringify(testOutcome.data, null, 2)}
                </pre>
              )}
              {testOutcome.logs.length > 0 && (
                <pre className="p-2.5 rounded-xl bg-white/80 dark:bg-[#0c0d12] text-slate-700 dark:text-slate-300 text-[11px] overflow-x-auto">
                  {testOutcome.logs.join('\n')}
                </pre>
              )}
            </div>
          )}
        </section>
      )}

      {/* 5. Scheduling Configuration */}
      <section className="rounded-3xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800 p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-indigo-500" />
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Scheduling Configuration
            </h2>
          </div>

          <div className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-[#0c0d12] p-1 border border-slate-200/80 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setIsEnabled(true)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                isEnabled
                  ? 'bg-emerald-600 text-white shadow-2xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Active
            </button>
            <button
              type="button"
              onClick={() => setIsEnabled(false)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                !isEnabled
                  ? 'bg-slate-700 text-white shadow-2xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Inactive
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Schedule Frequency
            </label>
            <select
              value={frequency}
              onChange={(e) => setFrequency(e.target.value as any)}
              className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
            >
              <option value="MANUAL">Manual Run Only</option>
              <option value="DAILY">Daily</option>
              <option value="WEEKLY">Weekly</option>
              <option value="MONTHLY">Monthly</option>
              {frequency === 'CUSTOM' && (
                <option value="CUSTOM">Custom Schedule</option>
              )}
            </select>
          </div>

          {frequency !== 'MANUAL' ? (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Execution Time (24h)
                </label>
                <input
                  type="time"
                  value={executionTime}
                  onChange={(e) => setExecutionTime(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Timezone
                </label>
                <input
                  type="text"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  placeholder="UTC or Asia/Kolkata"
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                />
              </div>

              {frequency === 'WEEKLY' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Day of Week
                  </label>
                  <select
                    value={dayOfWeek}
                    onChange={(e) => setDayOfWeek(Number(e.target.value))}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                  >
                    {WEEKDAYS.map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {frequency === 'MONTHLY' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Day of Month (1–31)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={dayOfMonth}
                    onChange={(e) => setDayOfMonth(Number(e.target.value))}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                  />
                </div>
              )}
            </>
          ) : (
            <div className="sm:col-span-1 lg:col-span-2 flex items-end pb-2 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" />
                Summary will run manually when you click Run Now.
              </span>
            </div>
          )}
        </div>
      </section>

      {/* 6. Create Summary Button */}
      <div className="flex items-center justify-end gap-3 pt-1">
        <Link
          href="/project-summary"
          className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
        >
          Cancel
        </Link>
        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-semibold shadow-md shadow-indigo-500/20 disabled:opacity-50 transition-all"
        >
          {isSubmitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          {mode === 'create' ? 'Create Summary' : 'Save Changes'}
        </button>
      </div>
    </form>
  );
}
