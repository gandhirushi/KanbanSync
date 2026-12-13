import { ReportPeriodType } from '../../shared/enums/report-period-type.enum';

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
  overdueCount: number;
  completionRate: number;
  activityCount: number;
  commentsCount: number;
}

export interface ReportTimeSeriesPoint {
  dateKey: string;
  label: string;
  createdCount: number;
  completedCount: number;
}

export interface ReportActivityItem {
  id: string;
  action: string;
  actorId: string;
  actorName: string;
  actorAvatarUrl: string | null;
  taskId: string | null;
  taskTitle: string | null;
  boardTitle: string | null;
  details: string;
  createdAt: string;
}

export interface ReportObservation {
  type: 'positive' | 'warning' | 'info';
  title: string;
  message: string;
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
    createdVsCompletedRatio: number | null;
    carriedForwardTasksCount: number;
    averageCompletionTimeHours: number | null;
    completedSampleSize: number;
    timeSeries: ReportTimeSeriesPoint[];
    statusBreakdown: {
      name: string;
      value: number;
      color: string;
    }[];
  };
  activitySummary: {
    totalActivitiesCount: number;
    tasksCreatedCount: number;
    tasksMovedCount: number;
    assignmentsCount: number;
    commentsCount: number;
    completedTransitionsCount: number;
    reopenedTasksCount: number;
    recentActivities: ReportActivityItem[];
  };
  observations: ReportObservation[];
}
