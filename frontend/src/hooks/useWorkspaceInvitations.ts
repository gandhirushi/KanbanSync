import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../lib/api-client';
import {
  AcceptWorkspaceInvitationResponse,
  WorkspaceInvitation,
  WorkspaceInvitationPreview,
  WorkspaceRole,
} from '../types/kanban.types';

export interface CreateWorkspaceInvitationPayload {
  email: string;
  role: WorkspaceRole;
  personalMessage?: string;
}

export interface SendInvitationResponse {
  invitation: WorkspaceInvitation;
  emailSent: boolean;
  simulated: boolean;
}

export function useWorkspaceInvitationsQuery(
  workspaceId: string,
  enabled: boolean,
) {
  return useQuery<WorkspaceInvitation[]>({
    queryKey: ['workspace-invitations', workspaceId],
    queryFn: async () => {
      const res = await apiClient.get<WorkspaceInvitation[]>(
        `/workspaces/${workspaceId}/invitations`,
      );
      return res.data;
    },
    enabled: !!workspaceId && enabled,
  });
}

export function useSendWorkspaceInvitationMutation(
  workspaceId: string,
  workspaceSlug?: string,
) {
  const queryClient = useQueryClient();

  return useMutation<
    SendInvitationResponse,
    any,
    CreateWorkspaceInvitationPayload
  >({
    mutationFn: async (payload) => {
      const res = await apiClient.post<SendInvitationResponse>(
        `/workspaces/${workspaceId}/invitations`,
        payload,
      );
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ['workspace-invitations', workspaceId],
      });
      if (workspaceSlug) {
        queryClient.invalidateQueries({
          queryKey: ['workspace', workspaceSlug],
        });
      }
    },
  });
}

export function useResendWorkspaceInvitationMutation(workspaceId: string) {
  const queryClient = useQueryClient();

  return useMutation<SendInvitationResponse, any, string>({
    mutationFn: async (invitationId) => {
      const res = await apiClient.post<SendInvitationResponse>(
        `/workspaces/${workspaceId}/invitations/${invitationId}/resend`,
      );
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ['workspace-invitations', workspaceId],
      });
    },
  });
}

export function useRevokeWorkspaceInvitationMutation(workspaceId: string) {
  const queryClient = useQueryClient();

  return useMutation<WorkspaceInvitation, any, string>({
    mutationFn: async (invitationId) => {
      const res = await apiClient.delete<WorkspaceInvitation>(
        `/workspaces/${workspaceId}/invitations/${invitationId}`,
      );
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ['workspace-invitations', workspaceId],
      });
    },
  });
}

export function useInvitationPreviewQuery(token: string | null) {
  return useQuery<WorkspaceInvitationPreview>({
    queryKey: ['invitation-preview', token],
    queryFn: async () => {
      const res = await apiClient.get<WorkspaceInvitationPreview>(
        `/invitations/preview?token=${encodeURIComponent(token || '')}`,
      );
      return res.data;
    },
    enabled: !!token && token.trim().length > 0,
    retry: false,
  });
}

export function useAcceptWorkspaceInvitationMutation() {
  const queryClient = useQueryClient();

  return useMutation<AcceptWorkspaceInvitationResponse, any, string>({
    mutationFn: async (token) => {
      const res = await apiClient.post<AcceptWorkspaceInvitationResponse>(
        '/invitations/accept',
        { token },
      );
      return res.data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      if (data?.workspace?.id) {
        queryClient.invalidateQueries({
          queryKey: ['workspace-members', data.workspace.id],
        });
        queryClient.invalidateQueries({
          queryKey: ['workspace-invitations', data.workspace.id],
        });
      }
      if (data?.workspace?.slug) {
        queryClient.invalidateQueries({
          queryKey: ['workspace', data.workspace.slug],
        });
      }
    },
  });
}
