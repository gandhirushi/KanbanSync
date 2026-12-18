export type AutomationSourceMode = 'NATURAL_LANGUAGE' | 'SCRIPT_ASSISTED';

export type AutomationActionType =
  | 'SEND_PROJECT_REPORT'
  | 'SEND_TASK_DIGEST'
  | 'PROJECT_SUMMARY';

export type AutomationTriggerType = 'SCHEDULED';

export type AutomationFrequency = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM' | 'MANUAL';

export type AutomationExecutionStatus =
  | 'PROCESSING'
  | 'SUCCESS'
  | 'FAILED'
  | 'SKIPPED';

export type AutomationExecutionTriggerSource = 'SCHEDULED' | 'MANUAL';

export type AutomationReportPeriod = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM';

export interface AutomationReportSections {
  completedTasks: boolean;
  pendingTasks: boolean;
  overdueTasks: boolean;
  memberProductivity: boolean;
}

export interface AutomationAnalyzedScriptMeta {
  summary: string;
  originalSnippetHash: string;
  originalScript?: string;
  mappedOperations: string[];
}

export interface AutomationActionConfig {
  reportPeriod: AutomationReportPeriod;
  includeSections: AutomationReportSections;
  attachPdf: boolean;
  emailSubject: string;
  customBodyIntro?: string | null;
  customReportStartDate?: string | null;
  customReportEndDate?: string | null;
  analyzedScript?: AutomationAnalyzedScriptMeta | null;
}

export interface AutomationDraftPayload {
  name: string;
  description?: string | null;
  sourceMode: AutomationSourceMode;
  actionType: AutomationActionType;
  triggerType: AutomationTriggerType;
  frequency: AutomationFrequency;
  executionTime: string;
  timezone: string;
  dayOfWeek?: number | null;
  dayOfMonth?: number | null;
  customDaysOfWeek?: number[] | null;
  customIntervalDays?: number | null;
  startDate?: string | null;
  endDate?: string | null;
  workspaceId: string;
  boardId?: string | null;
  recipients: string[];
  ccEmails: string[];
  isEnabled: boolean;
  actionConfig: AutomationActionConfig;
}

export interface AutomationUserSummary {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
}

export interface AutomationRecord extends Omit<AutomationDraftPayload, 'actionConfig'> {
  id: string;
  userId: string;
  createdBy?: string | null;
  updatedBy?: string | null;
  conversationId: string | null;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastStatus: AutomationExecutionStatus | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
  actionConfig: AutomationActionConfig & Record<string, any>;
  user?: AutomationUserSummary | null;
  creator?: AutomationUserSummary | null;
  updater?: AutomationUserSummary | null;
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
}

export interface AutomationExecutionLog {
  id: string;
  automationId: string;
  triggerSource: AutomationExecutionTriggerSource;
  status: AutomationExecutionStatus;
  scheduledFor: string | null;
  startedAt: string;
  finishedAt: string | null;
  recipientCount: number;
  resultSummary: Record<string, any> | null;
  errorMessage: string | null;
  attempt: number;
  createdAt: string;
}

export interface AutomationDetailResponse {
  automation: AutomationRecord;
  executions: AutomationExecutionLog[];
}

export interface AutomationRunOutcome {
  executionId: string;
  status: AutomationExecutionStatus;
  recipientCount: number;
  simulated: boolean;
  message: string;
}
