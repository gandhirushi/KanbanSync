'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../lib/api-client';
import {
  CreateProjectSummaryPayload,
  ProjectSummaryCapabilities,
  ProjectSummaryCard,
  ProjectSummaryDetailResponse,
  ProjectSummaryType,
  ScriptExecutionOutcome,
  ScriptLanguage,
} from '../types/project-summary.types';

export const PROJECT_SUMMARIES_QUERY_KEY = ['project-summaries'];

export function useProjectSummaryCapabilitiesQuery() {
  return useQuery<ProjectSummaryCapabilities>({
    queryKey: ['project-summary-capabilities'],
    queryFn: async () => {
      const res = await apiClient.get<ProjectSummaryCapabilities>(
        '/project-summaries/capabilities',
      );
      return res.data;
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function useProjectSummariesQuery(workspaceId?: string | null) {
  return useQuery<ProjectSummaryCard[]>({
    queryKey: [...PROJECT_SUMMARIES_QUERY_KEY, workspaceId || 'all'],
    queryFn: async () => {
      const url = workspaceId
        ? `/project-summaries?workspaceId=${workspaceId}`
        : '/project-summaries';
      const res = await apiClient.get<ProjectSummaryCard[]>(url);
      return res.data;
    },
  });
}

export function useProjectSummaryDetailQuery(
  summaryId: string | null,
  executionId?: string | null,
) {
  return useQuery<ProjectSummaryDetailResponse>({
    queryKey: ['project-summary-detail', summaryId, executionId || 'latest'],
    queryFn: async () => {
      const url = executionId
        ? `/project-summaries/${summaryId}?executionId=${executionId}`
        : `/project-summaries/${summaryId}`;
      const res = await apiClient.get<ProjectSummaryDetailResponse>(url);
      return res.data;
    },
    enabled: Boolean(summaryId),
  });
}

export function useCreateProjectSummaryMutation() {
  const queryClient = useQueryClient();
  return useMutation<ProjectSummaryCard, any, CreateProjectSummaryPayload>({
    mutationFn: async (payload) => {
      const res = await apiClient.post<ProjectSummaryCard>(
        '/project-summaries',
        payload,
      );
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: PROJECT_SUMMARIES_QUERY_KEY });
    },
  });
}

export function useUpdateProjectSummaryMutation() {
  const queryClient = useQueryClient();
  return useMutation<
    ProjectSummaryCard,
    any,
    { id: string; payload: Partial<CreateProjectSummaryPayload> }
  >({
    mutationFn: async ({ id, payload }) => {
      const res = await apiClient.patch<ProjectSummaryCard>(
        `/project-summaries/${id}`,
        payload,
      );
      return res.data;
    },
    onSuccess: async (_, vars) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: PROJECT_SUMMARIES_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: ['workspace-owner-automations'] }),
        queryClient.invalidateQueries({
          queryKey: ['project-summary-detail', vars.id],
        }),
      ]);
    },
  });
}

export function useToggleProjectSummaryMutation() {
  const queryClient = useQueryClient();
  return useMutation<
    ProjectSummaryCard,
    any,
    { id: string; isEnabled: boolean }
  >({
    mutationFn: async ({ id, isEnabled }) => {
      const res = await apiClient.patch<ProjectSummaryCard>(
        `/project-summaries/${id}/toggle`,
        { isEnabled },
      );
      return res.data;
    },
    onSuccess: async (_, vars) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: PROJECT_SUMMARIES_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: ['workspace-owner-automations'] }),
        queryClient.invalidateQueries({
          queryKey: ['project-summary-detail', vars.id],
        }),
      ]);
    },
  });
}

export function useDeleteProjectSummaryMutation() {
  const queryClient = useQueryClient();
  return useMutation<{ deleted: boolean; id: string }, any, string>({
    mutationFn: async (id) => {
      const res = await apiClient.delete<{ deleted: boolean; id: string }>(
        `/project-summaries/${id}`,
      );
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: PROJECT_SUMMARIES_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['workspace-owner-automations'] });
    },
  });
}

export function useRunProjectSummaryNowMutation() {
  const queryClient = useQueryClient();
  return useMutation<
    { executionId: string; status: string; message: string },
    any,
    string
  >({
    mutationFn: async (id) => {
      const res = await apiClient.post<{
        executionId: string;
        status: string;
        message: string;
      }>(`/project-summaries/${id}/run`, {}, { timeout: 60000 });
      return res.data;
    },
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: PROJECT_SUMMARIES_QUERY_KEY });
      queryClient.invalidateQueries({
        queryKey: ['project-summary-detail', id],
      });
    },
  });
}

export function useTestCustomScriptMutation() {
  return useMutation<
    ScriptExecutionOutcome,
    any,
    {
      workspaceId: string;
      boardId?: string | null;
      summaryType?: ProjectSummaryType;
      language: ScriptLanguage;
      code: string;
      inputConfig?: Record<string, any>;
      allowExternalApi?: boolean;
      allowedDomains?: string[];
    }
  >({
    mutationFn: async (payload) => {
      const res = await apiClient.post<ScriptExecutionOutcome>(
        '/project-summaries/scripts/test',
        payload,
        { timeout: 15000 },
      );
      return res.data;
    },
  });
}

export function useCaptureCodebaseSnapshotMutation() {
  return useMutation<
    {
      snapshotId: string;
      capturedAt: string;
      fileCount: number;
      createdNew: boolean;
      hasGit: boolean;
    },
    any,
    string
  >({
    mutationFn: async (workspaceId) => {
      const res = await apiClient.post(
        '/project-summaries/codebase/snapshot',
        { workspaceId },
        { timeout: 30000 },
      );
      return res.data;
    },
  });
}
