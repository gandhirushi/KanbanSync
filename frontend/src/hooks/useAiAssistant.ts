'use client';

import { useCallback, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../lib/api-client';
import { streamAiMessage } from '../lib/ai-stream-client';
import {
  ActiveToolStatus,
  AiChatMessage,
  AiCitation,
  AiConversation,
  AiPendingActionPreview,
} from '../types/ai-assistant.types';

export const AI_CONVERSATIONS_KEY = ['ai-assistant', 'conversations'];

export function useAiConversationsQuery() {
  return useQuery<AiConversation[]>({
    queryKey: AI_CONVERSATIONS_KEY,
    queryFn: async () => {
      const res = await apiClient.get<AiConversation[]>(
        '/ai-assistant/conversations',
      );
      return res.data;
    },
  });
}

export function useCreateConversationMutation() {
  const queryClient = useQueryClient();
  return useMutation<
    AiConversation,
    any,
    { workspaceId?: string | null; title?: string }
  >({
    mutationFn: async (payload) => {
      const res = await apiClient.post<AiConversation>(
        '/ai-assistant/conversations',
        payload,
      );
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: AI_CONVERSATIONS_KEY });
    },
  });
}

export function useUpdateConversationMutation() {
  const queryClient = useQueryClient();
  return useMutation<
    AiConversation,
    any,
    { id: string; title?: string; workspaceId?: string | null }
  >({
    mutationFn: async ({ id, ...payload }) => {
      const res = await apiClient.patch<AiConversation>(
        `/ai-assistant/conversations/${id}`,
        payload,
      );
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: AI_CONVERSATIONS_KEY });
    },
  });
}

export function useClearConversationMutation() {
  const queryClient = useQueryClient();
  return useMutation<{ cleared: boolean }, any, string>({
    mutationFn: async (id) => {
      const res = await apiClient.post<{ cleared: boolean }>(
        `/ai-assistant/conversations/${id}/messages/clear`,
      );
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: AI_CONVERSATIONS_KEY });
    },
  });
}

export function useDeleteConversationMutation() {
  const queryClient = useQueryClient();
  return useMutation<{ deleted: boolean }, any, string>({
    mutationFn: async (id) => {
      const res = await apiClient.delete<{ deleted: boolean }>(
        `/ai-assistant/conversations/${id}`,
      );
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: AI_CONVERSATIONS_KEY });
    },
  });
}

export function useConfirmAiActionMutation(
  conversationId: string | null,
  onResolved?: (convId: string, data: any) => void,
) {
  const queryClient = useQueryClient();
  return useMutation<any, any, string>({
    mutationFn: async (executionId) => {
      const res = await apiClient.post(
        `/ai-assistant/actions/${executionId}/confirm`,
      );
      return res.data;
    },
    onSuccess: (data) => {
      const targetConvId =
        data?.followUpMessage?.conversationId || conversationId;
      if (targetConvId) {
        onResolved?.(targetConvId, data);
      }
      queryClient.invalidateQueries({ queryKey: AI_CONVERSATIONS_KEY });
      if (data?.result?.boardId) {
        queryClient.invalidateQueries({ queryKey: ['board', data.result.boardId] });
      }
      if (data?.result?.automationId) {
        queryClient.invalidateQueries({ queryKey: ['automations'] });
      }
      queryClient.invalidateQueries({ queryKey: ['reports'] });
    },
  });
}

export function useRejectAiActionMutation(
  conversationId: string | null,
  onResolved?: (convId: string, data: any) => void,
) {
  const queryClient = useQueryClient();
  return useMutation<any, any, string>({
    mutationFn: async (executionId) => {
      const res = await apiClient.post(
        `/ai-assistant/actions/${executionId}/reject`,
      );
      return res.data;
    },
    onSuccess: (data) => {
      const targetConvId =
        data?.followUpMessage?.conversationId || conversationId;
      if (targetConvId) {
        onResolved?.(targetConvId, data);
      }
      queryClient.invalidateQueries({ queryKey: AI_CONVERSATIONS_KEY });
    },
  });
}

export function useAiChatStream(conversationId: string | null) {
  const queryClient = useQueryClient();
  const abortRef = useRef<AbortController | null>(null);
  const streamingTextRef = useRef('');
  const streamingCitationsRef = useRef<AiCitation[]>([]);
  const pendingActionRef = useRef<AiPendingActionPreview | null>(null);

  const [isStreaming, setIsStreaming] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [streamingText, setStreamingText] = useState('');
  const [streamingCitations, setStreamingCitations] = useState<AiCitation[]>([]);
  const [pendingAction, setPendingAction] =
    useState<AiPendingActionPreview | null>(null);
  const [toolStatuses, setToolStatuses] = useState<ActiveToolStatus[]>([]);
  const [optimisticUserMsg, setOptimisticUserMsg] =
    useState<AiChatMessage | null>(null);
  const [streamError, setStreamError] = useState<string | null>(null);
  // Session-only (in-memory) messages; never persisted to PostgreSQL or localStorage
  const [sessionMessagesByConvId, setSessionMessagesByConvId] = useState<
    Record<string, AiChatMessage[]>
  >({});

  const clearSessionMessages = useCallback((targetConvId: string) => {
    setSessionMessagesByConvId((prev) => {
      if (!(targetConvId in prev)) return prev;
      const next = { ...prev };
      delete next[targetConvId];
      return next;
    });
  }, []);

  const applyActionResolution = useCallback((targetConvId: string, data: any) => {
    setSessionMessagesByConvId((prev) => {
      const existing = prev[targetConvId] || [];
      const updated = existing.map((msg) => {
        const pending = msg.pendingAction;
        if (!pending || pending.executionId !== data?.executionId) {
          return msg;
        }
        return {
          ...msg,
          pendingAction: {
            ...pending,
            ...(data?.preview || {}),
            status: data?.status || pending.status,
            ...(data?.result?.automationId
              ? {
                  automationId: data.result.automationId,
                  nextRunAt: data.result.nextRunAt ?? null,
                }
              : {}),
          },
        };
      });

      if (data?.followUpMessage) {
        const followUp: AiChatMessage = {
          ...data.followUpMessage,
          isEphemeral: true,
        };
        return {
          ...prev,
          [targetConvId]: [...updated, followUp],
        };
      }

      return {
        ...prev,
        [targetConvId]: updated,
      };
    });
  }, []);

  const stopStreaming = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsStreaming(false);
    setStatusMessage(null);
  }, []);

  const sendMessage = useCallback(
    async (params: {
      conversationIdOverride?: string;
      message: string;
      workspaceId?: string | null;
    }) => {
      const targetConvId = params.conversationIdOverride || conversationId;
      if (!targetConvId || !params.message.trim()) return;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      streamingTextRef.current = '';
      streamingCitationsRef.current = [];
      pendingActionRef.current = null;

      setIsStreaming(true);
      setStreamError(null);
      setStatusMessage('Connecting...');
      setStreamingText('');
      setStreamingCitations([]);
      setPendingAction(null);
      setToolStatuses([]);
      setOptimisticUserMsg({
        id: `temp-user-${Date.now()}`,
        conversationId: targetConvId,
        role: 'user',
        content: params.message.trim(),
        citations: [],
        createdAt: new Date().toISOString(),
      });

      let receivedError = false;

      try {
        await streamAiMessage({
          conversationId: targetConvId,
          message: params.message.trim(),
          workspaceId: params.workspaceId,
          signal: controller.signal,
          callbacks: {
            onStatus: (msg) => setStatusMessage(msg),
            onToolStart: ({ toolName, label }) => {
              setStatusMessage(label);
              setToolStatuses((prev) => [
                ...prev,
                { toolName, label, status: 'running' },
              ]);
            },
            onToolResult: ({ toolName, ok, summary }) => {
              setToolStatuses((prev) =>
                prev.map((t, idx) =>
                  idx === prev.length - 1 && t.toolName === toolName
                    ? { ...t, status: ok ? 'done' : 'error', summary }
                    : t,
                ),
              );
            },
            onDelta: (token) => {
              setStatusMessage(null);
              streamingTextRef.current += token;
              setStreamingText((prev) => prev + token);
            },
            onCitations: (citations) => {
              streamingCitationsRef.current = citations;
              setStreamingCitations(citations);
            },
            onConfirmationRequired: (preview) => {
              pendingActionRef.current = preview;
              setPendingAction(preview);
            },
            onError: (msg) => {
              receivedError = true;
              setStreamError(msg);
            },
            onDone: async (doneData) => {
              const finalContent =
                doneData?.content || streamingTextRef.current.trim();
              const finalCitations =
                doneData?.citations && doneData.citations.length > 0
                  ? doneData.citations
                  : streamingCitationsRef.current;
              const finalPending =
                doneData?.pendingAction ?? pendingActionRef.current ?? null;

              const userEntry: AiChatMessage = {
                id:
                  doneData?.userMessageId ||
                  `ephemeral-user-${Date.now()}`,
                conversationId: targetConvId,
                role: 'user',
                content: params.message.trim(),
                citations: [],
                createdAt: doneData?.createdAt || new Date().toISOString(),
                isEphemeral: true,
              };

              const newMessages: AiChatMessage[] = [userEntry];

              if (finalContent) {
                const sessionReply: AiChatMessage = {
                  id:
                    doneData?.assistantMessageId ||
                    `ephemeral-assistant-${Date.now()}`,
                  conversationId: targetConvId,
                  role: 'assistant',
                  content: finalContent,
                  citations: finalCitations || [],
                  metadata: doneData?.metadata || {
                    provider: doneData?.provider as any,
                    model: doneData?.model,
                    toolsUsed: doneData?.toolsUsed || [],
                  },
                  pendingAction: finalPending,
                  createdAt: doneData?.createdAt || new Date().toISOString(),
                  afterUserMessageId: doneData?.userMessageId,
                  isEphemeral: true,
                };
                newMessages.push(sessionReply);
              }

              setSessionMessagesByConvId((prev) => ({
                ...prev,
                [targetConvId]: [...(prev[targetConvId] || []), ...newMessages],
              }));

              await queryClient.invalidateQueries({
                queryKey: AI_CONVERSATIONS_KEY,
              });
            },
          },
        });
      } catch (err: any) {
        if (!controller.signal.aborted && !receivedError) {
          setStreamError(err?.message || 'Unable to stream AI response.');
        }
      } finally {
        setIsStreaming(false);
        setStatusMessage(null);
        setOptimisticUserMsg(null);
        setStreamingText('');
        setToolStatuses([]);
        setStreamingCitations([]);
        setPendingAction(null);
        streamingTextRef.current = '';
        streamingCitationsRef.current = [];
        pendingActionRef.current = null;
        abortRef.current = null;
      }
    },
    [conversationId, queryClient],
  );

  return {
    isStreaming,
    statusMessage,
    streamingText,
    streamingCitations,
    pendingAction,
    toolStatuses,
    optimisticUserMsg,
    streamError,
    sessionMessagesByConvId,
    clearSessionMessages,
    applyActionResolution,
    clearError: () => setStreamError(null),
    sendMessage,
    stopStreaming,
  };
}
