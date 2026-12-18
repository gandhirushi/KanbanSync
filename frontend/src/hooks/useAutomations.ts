'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../lib/api-client';
import {
  AutomationDetailResponse,
  AutomationDraftPayload,
  AutomationExecutionLog,
  AutomationRecord,
  AutomationRunOutcome,
} from '../types/automation.types';

export const AUTOMATIONS_QUERY_KEY = ['automations'];
export const WORKSPACE_OWNER_AUTOMATIONS_QUERY_KEY = ['workspace-owner-automations'];

export function useAutomationsQuery(workspaceId?: string | null) {
  return useQuery<AutomationRecord[]>({
    queryKey: [...AUTOMATIONS_QUERY_KEY, workspaceId || 'all'],
    queryFn: async () => {
      const url = workspaceId
        ? `/automations?workspaceId=${workspaceId}`
        : '/automations';
      const res = await apiClient.get<AutomationRecord[]>(url);
      return res.data;
    },
  });
}

export function useWorkspaceOwnerAutomationsQuery(
  workspaceId: string | null,
  enabled = true,
) {
  return useQuery<AutomationRecord[]>({
    queryKey: [...WORKSPACE_OWNER_AUTOMATIONS_QUERY_KEY, workspaceId],
    queryFn: async () => {
      const res = await apiClient.get<AutomationRecord[]>(
        `/automations/workspace/${workspaceId}`,
      );
      return res.data;
    },
    enabled: Boolean(workspaceId && enabled),
  });
}

export function useAutomationDetailQuery(automationId: string | null) {
  return useQuery<AutomationDetailResponse>({
    queryKey: ['automation-detail', automationId],
    queryFn: async () => {
      const res = await apiClient.get<AutomationDetailResponse>(
        `/automations/${automationId}`,
      );
      return res.data;
    },
    enabled: Boolean(automationId),
    staleTime: 0,
  });
}

export function useAutomationExecutionsQuery(automationId: string | null) {
  return useQuery<AutomationExecutionLog[]>({
    queryKey: ['automation-executions', automationId],
    queryFn: async () => {
      const res = await apiClient.get<AutomationExecutionLog[]>(
        `/automations/${automationId}/executions`,
      );
      return res.data;
    },
    enabled: Boolean(automationId),
  });
}

export function useCreateAutomationMutation() {
  const queryClient = useQueryClient();
  return useMutation<
    AutomationRecord,
    any,
    AutomationDraftPayload & { conversationId?: string | null }
  >({
    mutationFn: async (payload) => {
      const res = await apiClient.post<AutomationRecord>('/automations', payload);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: AUTOMATIONS_QUERY_KEY });
      queryClient.invalidateQueries({
        queryKey: WORKSPACE_OWNER_AUTOMATIONS_QUERY_KEY,
      });
    },
  });
}

export function useUpdateAutomationMutation() {
  const queryClient = useQueryClient();
  return useMutation<
    AutomationRecord,
    any,
    { id: string; payload: Partial<AutomationDraftPayload> }
  >({
    mutationFn: async ({ id, payload }) => {
      const res = await apiClient.patch<AutomationRecord>(
        `/automations/${id}`,
        payload,
      );
      return res.data;
    },
    onSuccess: async (updated, vars) => {
      queryClient.setQueryData<AutomationDetailResponse>(
        ['automation-detail', vars.id],
        (prev) => (prev ? { ...prev, automation: updated } : prev),
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AUTOMATIONS_QUERY_KEY }),
        queryClient.invalidateQueries({
          queryKey: WORKSPACE_OWNER_AUTOMATIONS_QUERY_KEY,
        }),
        queryClient.invalidateQueries({
          queryKey: ['automation-detail', vars.id],
        }),
      ]);
    },
  });
}

export function useToggleAutomationMutation() {
  const queryClient = useQueryClient();
  return useMutation<
    AutomationRecord,
    any,
    { id: string; isEnabled: boolean }
  >({
    mutationFn: async ({ id, isEnabled }) => {
      const res = await apiClient.patch<AutomationRecord>(
        `/automations/${id}/toggle`,
        { isEnabled },
      );
      return res.data;
    },
    onSuccess: async (updated, vars) => {
      queryClient.setQueryData<AutomationDetailResponse>(
        ['automation-detail', vars.id],
        (prev) => (prev ? { ...prev, automation: updated } : prev),
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AUTOMATIONS_QUERY_KEY }),
        queryClient.invalidateQueries({
          queryKey: WORKSPACE_OWNER_AUTOMATIONS_QUERY_KEY,
        }),
        queryClient.invalidateQueries({
          queryKey: ['automation-detail', vars.id],
        }),
      ]);
    },
  });
}

export function useDeleteAutomationMutation() {
  const queryClient = useQueryClient();
  return useMutation<{ deleted: boolean; id: string }, any, string>({
    mutationFn: async (id) => {
      const res = await apiClient.delete<{ deleted: boolean; id: string }>(
        `/automations/${id}`,
      );
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: AUTOMATIONS_QUERY_KEY });
      queryClient.invalidateQueries({
        queryKey: WORKSPACE_OWNER_AUTOMATIONS_QUERY_KEY,
      });
    },
  });
}

export function useRunAutomationNowMutation() {
  const queryClient = useQueryClient();
  return useMutation<AutomationRunOutcome, any, string>({
    mutationFn: async (id) => {
      const res = await apiClient.post<AutomationRunOutcome>(
        `/automations/${id}/run`,
        {},
        { timeout: 60000 },
      );
      return res.data;
    },
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: AUTOMATIONS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['automation-detail', id] });
      queryClient.invalidateQueries({ queryKey: ['automation-executions', id] });
    },
  });
}
