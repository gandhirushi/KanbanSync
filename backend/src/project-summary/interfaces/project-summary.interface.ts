import { AiCitation } from '../../ai-assistant/interfaces/ai-assistant.interface';
import { AutomationExecutionStatus, AutomationExecutionTriggerSource, AutomationFrequency } from '../../automations/interfaces/automation.interface';

export enum ProjectSummaryType {
  WORKSPACE_OVERVIEW = 'WORKSPACE_OVERVIEW',
  DAILY_ACTIVITY = 'DAILY_ACTIVITY',
  WEEKLY_ACTIVITY = 'WEEKLY_ACTIVITY',
  MONTHLY_ACTIVITY = 'MONTHLY_ACTIVITY',
  TASK_COMPLETION = 'TASK_COMPLETION',
  PENDING_TASKS = 'PENDING_TASKS',
  MEMBER_PRODUCTIVITY = 'MEMBER_PRODUCTIVITY',
  TEAM_ACTIVITY = 'TEAM_ACTIVITY',
  OVERDUE_TASKS = 'OVERDUE_TASKS',
  CUSTOM_DATE_RANGE = 'CUSTOM_DATE_RANGE',
}

export type ScriptLanguage = 'javascript' | 'typescript' | 'python';

export interface ProjectSummaryIncludedSections {
  overview: boolean;
  completedTasks: boolean;
  pendingTasks: boolean;
  overdueTasks: boolean;
  memberProductivity: boolean;
  teamActivity: boolean;
  taskActivityHistory?: boolean;
  commentsAndDiscussions?: boolean;
}

export type ProjectSummaryResearchScope = 'AUTO' | 'CODEBASE' | 'WEB' | 'BOTH';

export interface ProjectSummaryAiConfig {
  enabled: boolean;
  includeExternalResearch: boolean;
  researchScope?: ProjectSummaryResearchScope;
  prompt: string | null;
}

export interface ProjectSummaryScriptConfig {
  enabled: boolean;
  name: string;
  description: string | null;
  language: ScriptLanguage;
  code: string;
  inputConfig: Record<string, any>;
  allowExternalApi: boolean;
  allowedDomains: string[];
  lastTestedAt?: string | null;
}

export interface ProjectSummaryActionConfig {
  summaryType: ProjectSummaryType;
  includeSections: ProjectSummaryIncludedSections;
  customStartDate?: string | null;
  customEndDate?: string | null;
  aiConfig: ProjectSummaryAiConfig;
  scriptConfig: ProjectSummaryScriptConfig;
}

export interface ScriptAstMetadata {
  language: ScriptLanguage;
  validSyntax: boolean;
  safe: boolean;
  functions: string[];
  variables: string[];
  imports: string[];
  blockedReasons: string[];
  syntaxError?: string | null;
  usesExternalApi?: boolean;
  allowedDomains?: string[];
}

export interface ScriptExecutionOutcome {
  ok: boolean;
  language: ScriptLanguage;
  durationMs: number;
  data: any;
  logs: string[];
  error?: string | null;
  astMetadata?: ScriptAstMetadata;
}

export interface InternalTaskSummaryItem {
  id: string;
  title: string;
  boardTitle: string | null;
  columnTitle: string | null;
  priority: string;
  assignees: string[];
  dueDate: string | null;
  completedAt: string | null;
  daysOverdue?: number;
}

export interface InternalProjectSnapshot {
  summaryType: ProjectSummaryType;
  includedSections?: ProjectSummaryIncludedSections;
  hasInternalData?: boolean;
  workspace: {
    id: string;
    name: string;
    slug: string;
    description: string | null;
  };
  board: {
    id: string;
    title: string;
  } | null;
  period: {
    type: string;
    label: string;
    startDate: string;
    endDate: string;
    timeZone: string;
  };
  counts: {
    boardsCount?: number;
    membersCount?: number;
    totalTasks?: number;
    completedTasks?: number;
    pendingTasks?: number;
    inProgressTasks?: number;
    overdueTasks?: number;
    completionPercentage?: number;
    newlyCreatedTasks?: number;
    totalActivitiesCount?: number;
  };
  completedTasks: InternalTaskSummaryItem[];
  pendingTasks: InternalTaskSummaryItem[];
  overdueTasks: InternalTaskSummaryItem[];
  memberProductivity: Array<{
    userId: string;
    name: string;
    role: string;
    assignedCount: number;
    completedCount: number;
    inProgressCount: number;
    pendingCount: number;
    overdueCount: number;
    completionRate: number;
    activityCount: number;
    commentsCount: number;
  }>;
  teamActivity?: {
    totalActivitiesCount: number;
    tasksCreatedCount: number;
    tasksMovedCount: number;
    assignmentsCount: number;
    commentsCount: number;
    completedTransitionsCount: number;
    reopenedTasksCount: number;
    recentActivities: Array<{
      action: string;
      actorName: string;
      taskTitle: string | null;
      boardTitle: string | null;
      createdAt: string;
    }>;
  };
  recentComments?: Array<{
    authorName: string;
    taskTitle: string;
    boardTitle: string | null;
    excerpt: string;
    createdAt: string;
  }>;
  observations: Array<{
    type: 'positive' | 'warning' | 'info';
    title: string;
    message: string;
  }>;
}

export interface ExternalResearchPayload {
  enabled: boolean;
  executed: boolean;
  queries: string[];
  requestedCount?: number | null;
  summary: string | null;
  citations: AiCitation[];
  warning?: string | null;
}

export type CodebaseTrackingMode = 'git' | 'snapshot' | 'none';
export type CodebaseFileStatus = 'created' | 'modified' | 'deleted' | 'renamed';

export interface CodebaseFileChange {
  path: string;
  previousPath?: string | null;
  status: CodebaseFileStatus;
  additions: number;
  deletions: number;
  committed: boolean;
  modifiedAt?: string | null;
}

export interface CodebaseCommitInfo {
  hash: string;
  shortHash: string;
  authorName: string;
  timestamp: string;
  subject: string;
  body: string | null;
  filesCount: number;
}

export interface CodebaseDependencyChange {
  manifest: string;
  packageName: string;
  changeType: 'added' | 'updated' | 'removed';
  previousVersion?: string | null;
  newVersion?: string | null;
}

export interface CodebaseApiHint {
  file: string;
  method?: string | null;
  routeOrSymbol: string;
  kind: 'api' | 'function' | 'class' | 'component';
}

export interface CodebaseDiffSnippet {
  path: string;
  status: CodebaseFileStatus;
  committed: boolean;
  diff: string;
  truncated: boolean;
}

export interface CodebaseProjectOverview {
  projectName: string | null;
  projectDescription: string | null;
  readmeExcerpt: string | null;
  technologies: string[];
  functionalAreas: string[];
  architectureSummary: string;
  totalSourceFiles: number;
}

export interface CodebaseAnalysisPayload {
  enabled: boolean;
  executed: boolean;
  intent: 'CODEBASE' | 'WEB' | 'BOTH';
  trackingMode: CodebaseTrackingMode;
  projectOverview?: CodebaseProjectOverview | null;
  repository: {
    label: string | null;
    hasGit: boolean;
    branch: string | null;
    headSha?: string | null;
    snapshotBaselineAt?: string | null;
    snapshotTargetAt?: string | null;
    snapshotNote?: string | null;
  };
  period: {
    label: string;
    sinceIso: string;
    untilIso: string;
    timeZone: string;
    interpretedFromPrompt: boolean;
  };
  committedSummary: {
    commitCount: number;
    commits: CodebaseCommitInfo[];
    createdFiles: CodebaseFileChange[];
    modifiedFiles: CodebaseFileChange[];
    deletedFiles: CodebaseFileChange[];
    renamedFiles: CodebaseFileChange[];
  };
  uncommittedChanges: {
    available: boolean;
    hasChanges: boolean;
    stagedFiles: CodebaseFileChange[];
    unstagedFiles: CodebaseFileChange[];
    untrackedFiles: CodebaseFileChange[];
  };
  dependencyChanges: CodebaseDependencyChange[];
  apiAndSymbolHints: CodebaseApiHint[];
  diffSnippets: CodebaseDiffSnippet[];
  moduleSummaries?: Array<{ module: string; summary: string }>;
  coverageMeta: {
    totalCommitsInRange: number;
    analyzedCommitsCount: number;
    totalFilesChanged: number;
    analyzedDiffFilesCount: number;
    truncated: boolean;
    warning?: string | null;
  };
  warning?: string | null;
}

export interface GeneratedProjectSummaryResult {
  summaryType: ProjectSummaryType;
  generatedAt: string;
  triggerSource: AutomationExecutionTriggerSource;
  finalSummaryMarkdown: string;
  aiUsed: boolean;
  aiProvider?: string | null;
  aiModel?: string | null;
  tokenUsage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  } | null;
  internalData: InternalProjectSnapshot;
  scriptResult: ScriptExecutionOutcome | null;
  externalResearch: ExternalResearchPayload | null;
  codebaseAnalysis?: CodebaseAnalysisPayload | null;
}

export interface ProjectSummaryCapabilities {
  supportedLanguages: Array<{
    id: ScriptLanguage;
    label: string;
    version: string;
    available: boolean;
  }>;
  maxScriptLength: number;
  maxExecutionTimeoutMs: number;
  maxMemoryMb: number;
  maxOutputBytes: number;
  webSearchConfigured: boolean;
  aiConfigured: boolean;
  codebaseAnalysisConfigured: boolean;
}

export interface ProjectSummaryCardDto {
  id: string;
  userId: string;
  workspaceId: string;
  boardId: string | null;
  title: string;
  description: string | null;
  summaryType: ProjectSummaryType;
  isEnabled: boolean;
  frequency: AutomationFrequency;
  executionTime: string;
  timezone: string;
  dayOfWeek: number | null;
  dayOfMonth: number | null;
  customDaysOfWeek: number[] | null;
  customIntervalDays: number | null;
  startDate: string | null;
  endDate: string | null;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastStatus: AutomationExecutionStatus | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy?: string | null;
  updatedBy?: string | null;
  user?: {
    id: string;
    name: string;
    email: string;
    avatarUrl?: string | null;
  } | null;
  updater?: {
    id: string;
    name: string;
    email: string;
    avatarUrl?: string | null;
  } | null;
  workspace?: {
    id: string;
    name: string;
    slug: string;
    ownerId?: string;
  };
  board?: {
    id: string;
    title: string;
  } | null;
  config: ProjectSummaryActionConfig;
  canEdit: boolean;
  canRun: boolean;
  hasLatestResult: boolean;
}
