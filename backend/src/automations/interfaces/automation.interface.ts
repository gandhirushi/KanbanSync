import { ReportPeriodType } from '../../shared/enums/report-period-type.enum';

export enum AutomationSourceMode {
  NATURAL_LANGUAGE = 'NATURAL_LANGUAGE',
  SCRIPT_ASSISTED = 'SCRIPT_ASSISTED',
}

export enum AutomationActionType {
  SEND_PROJECT_REPORT = 'SEND_PROJECT_REPORT',
  SEND_TASK_DIGEST = 'SEND_TASK_DIGEST',
  PROJECT_SUMMARY = 'PROJECT_SUMMARY',
}

export enum AutomationTriggerType {
  SCHEDULED = 'SCHEDULED',
}

export enum AutomationFrequency {
  DAILY = 'DAILY',
  WEEKLY = 'WEEKLY',
  MONTHLY = 'MONTHLY',
  CUSTOM = 'CUSTOM',
  MANUAL = 'MANUAL',
}

export enum AutomationExecutionStatus {
  PROCESSING = 'PROCESSING',
  SUCCESS = 'SUCCESS',
  FAILED = 'FAILED',
  SKIPPED = 'SKIPPED',
}

export enum AutomationExecutionTriggerSource {
  SCHEDULED = 'SCHEDULED',
  MANUAL = 'MANUAL',
}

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
  reportPeriod: ReportPeriodType;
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

export interface ScriptAnalysisResult {
  safe: boolean;
  blockedReasons: string[];
  recommendedActionType: AutomationActionType;
  mappedOperations: string[];
  detectedFrequency: AutomationFrequency | null;
  detectedReportPeriod: ReportPeriodType | null;
  detectedExecutionTime: string | null;
  detectedSections: AutomationReportSections;
  detectedEmails: string[];
  summary: string;
  snippetHash: string;
}
