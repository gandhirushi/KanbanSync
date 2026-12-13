'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../lib/api-client';
import {
  CreateReportSnapshotRequest,
  ReportDataPayload,
  ReportPeriodType,
  ReportSnapshotDetail,
  ReportSnapshotSummary,
  ShareReportRequest,
  ShareReportResponse,
} from '../types/reports.types';

export interface ReportQueryParams {
  period: ReportPeriodType;
  boardId?: string;
  referenceDate?: string;
  startDate?: string;
  endDate?: string;
}

export function useReportQuery(
  workspaceId: string | null,
  params: ReportQueryParams,
) {
  const isCustomValid =
    params.period !== 'CUSTOM' ||
    (Boolean(params.startDate) &&
      Boolean(params.endDate) &&
      (params.startDate as string) <= (params.endDate as string));

  return useQuery<ReportDataPayload>({
    queryKey: [
      'workspace-report',
      workspaceId,
      params.boardId || 'all',
      params.period,
      params.period === 'CUSTOM' ? undefined : params.referenceDate,
      params.period === 'CUSTOM' ? params.startDate : undefined,
      params.period === 'CUSTOM' ? params.endDate : undefined,
    ],
    queryFn: async () => {
      const res = await apiClient.get<ReportDataPayload>(
        `/workspaces/${workspaceId}/reports`,
        { params },
      );
      return res.data;
    },
    enabled: Boolean(workspaceId) && isCustomValid,
    staleTime: 0,
    gcTime: 30_000,
  });
}

export function useShareReportMutation(workspaceId: string | null) {
  return useMutation<ShareReportResponse, any, ShareReportRequest>({
    mutationFn: async (payload) => {
      const res = await apiClient.post<ShareReportResponse>(
        `/workspaces/${workspaceId}/reports/share`,
        payload,
      );
      return res.data;
    },
  });
}

export function useReportSnapshotsQuery(
  workspaceId: string | null,
  boardId?: string,
) {
  return useQuery<ReportSnapshotSummary[]>({
    queryKey: ['report-snapshots', workspaceId, boardId || 'all'],
    queryFn: async () => {
      const res = await apiClient.get<ReportSnapshotSummary[]>(
        `/workspaces/${workspaceId}/reports/snapshots`,
        { params: boardId ? { boardId } : undefined },
      );
      return res.data;
    },
    enabled: Boolean(workspaceId),
  });
}

export function useReportSnapshotDetailQuery(
  workspaceId: string | null,
  snapshotId: string | null,
) {
  return useQuery<ReportSnapshotDetail>({
    queryKey: ['report-snapshot-detail', workspaceId, snapshotId],
    queryFn: async () => {
      const res = await apiClient.get<ReportSnapshotDetail>(
        `/workspaces/${workspaceId}/reports/snapshots/${snapshotId}`,
      );
      return res.data;
    },
    enabled: Boolean(workspaceId) && Boolean(snapshotId),
    staleTime: Infinity,
  });
}

export function useCreateReportSnapshotMutation(workspaceId: string | null) {
  const queryClient = useQueryClient();

  return useMutation<ReportSnapshotDetail, any, CreateReportSnapshotRequest>({
    mutationFn: async (payload) => {
      const res = await apiClient.post<ReportSnapshotDetail>(
        `/workspaces/${workspaceId}/reports/snapshots`,
        payload,
      );
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ['report-snapshots', workspaceId],
      });
    },
  });
}

export async function downloadReportPdf(
  workspaceId: string,
  params: ReportQueryParams,
  filenameFallback: string,
): Promise<void> {
  const res = await apiClient.get(
    `/workspaces/${workspaceId}/reports/export/pdf`,
    {
      params,
      responseType: 'blob',
    },
  );

  const blob = new Blob([res.data], { type: 'application/pdf' });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filenameFallback);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}
