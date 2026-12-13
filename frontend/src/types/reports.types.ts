export type ReportPeriodType = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM';

export interface MemberTaskMetrics {
  userId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: string;
  assignedCount: number;
  completedCount: number;
  inProgressCount: number;
  pendingCount: number;
  completionRate: number;
}

export interface ReportDataPayload {
  schemaVersion?: number;
  workspace: {
    id: string;
    name: string;
    slug: string;
    description: string | null;
  };
  period: {
    type: ReportPeriodType;
    key: string;
    label: string;
    startDate: string;
    endDate: string;
    timeZone: string;
  };
  generatedAt: string;
  taskStatistics: {
    totalTasks: number;
    completedTasks: number;
    pendingTasks: number;
    inProgressTasks: number;
    overdueTasks: number;
    newlyCreatedTasks: number;
    memberTaskCounts: MemberTaskMetrics[];
  };
  productivityAnalytics: {
    completionPercentage: number;
    createdInPeriod: number;
    completedInPeriod: number;
    completedOnTimeTasks: number;
    completedLateTasks: number;
  };
}

export interface ShareReportRequest {
  period: ReportPeriodType;
  boardId?: string;
  referenceDate?: string;
  startDate?: string;
  endDate?: string;
  recipients: string[];
  subject: string;
  customMessage?: string;
}

export interface ShareReportResponse {
  queued: boolean;
  recipientCount: number;
  smtpConfigured: boolean;
  message: string;
}

export interface ReportSnapshotSummary {
  id: string;
  workspaceId: string;
  boardId: string | null;
  name: string | null;
  createdAt: string;
}

export interface ReportSnapshotDetail extends ReportSnapshotSummary {
  data: ReportDataPayload;
  updatedAt?: string;
}

export interface CreateReportSnapshotRequest {
  period: ReportPeriodType;
  boardId?: string;
  referenceDate?: string;
  startDate?: string;
  endDate?: string;
  name?: string;
}
