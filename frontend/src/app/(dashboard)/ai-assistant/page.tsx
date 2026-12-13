'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../../lib/api-client';
import { Workspace } from '../../../types/kanban.types';
import { AiPendingActionPreview } from '../../../types/ai-assistant.types';
import {
  useAiChatStream,
  useAiConversationsQuery,
  useClearConversationMutation,
  useConfirmAiActionMutation,
  useCreateConversationMutation,
  useDeleteConversationMutation,
  useRejectAiActionMutation,
  useUpdateConversationMutation,
} from '../../../hooks/useAiAssistant';
import { ConversationSidebar } from '../../../components/ai-assistant/ConversationSidebar';
import { ChatMessageBubble } from '../../../components/ai-assistant/ChatMessageBubble';
import { ChatComposer } from '../../../components/ai-assistant/ChatComposer';
import { AutomationConfigModal } from '../../../components/ai-assistant/AutomationConfigModal';
import {
  Sparkles,
  Eraser,
  AlertCircle,
  Loader2,
  BarChart3,
  Globe,
  MessageSquarePlus,
  Workflow,
  CheckCircle2,
  ExternalLink,
} from 'lucide-react';

const STARTER_PROMPTS = [
  {
    icon: Workflow,
    label: 'Build Automation',
    prompt: 'I want to send a daily project progress report to my manager.',
    requiresWorkspace: true,
  },
  {
    icon: BarChart3,
    label: 'Project Data',
    prompt: 'Which team member currently has the most pending tasks, and what tasks are overdue?',
    requiresWorkspace: true,
  },
  {
    icon: Globe,
    label: 'External Web Search',
    prompt: 'Find the top 5 technology and AI news stories today with sources.',
    requiresWorkspace: false,
  },
  {
    icon: Sparkles,
    label: 'Create Task Action',
    prompt: 'Create a high-priority task "Review overdue sprint items" in To Do.',
    requiresWorkspace: true,
  },
];

export default function AiAssistantPage() {
  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    null,
  );
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string | null>(
    null,
  );
  const [draft, setDraft] = useState('');
  const [editingAction, setEditingAction] = useState<AiPendingActionPreview | null>(null);
  const [createdAutomationBanner, setCreatedAutomationBanner] = useState<{
    id: string;
    name: string;
    nextRunAt: string | null;
  } | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const { data: workspaces = [] } = useQuery<Workspace[]>({
    queryKey: ['workspaces'],
    queryFn: async () => {
      const res = await apiClient.get<Workspace[]>('/workspaces');
      return res.data;
    },
  });

  const {
    data: conversations = [],
    isLoading: isConversationsLoading,
  } = useAiConversationsQuery();

  const createConv = useCreateConversationMutation();
  const updateConv = useUpdateConversationMutation();
  const clearConv = useClearConversationMutation();
  const deleteConv = useDeleteConversationMutation();

  const {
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
    clearError,
    sendMessage,
    stopStreaming,
  } = useAiChatStream(activeConversationId);

  const confirmAction = useConfirmAiActionMutation(
    activeConversationId,
    applyActionResolution,
  );
  const rejectAction = useRejectAiActionMutation(
    activeConversationId,
    applyActionResolution,
  );

  // Select first workspace by default on initial load
  useEffect(() => {
    if (selectedWorkspaceId === null && workspaces.length > 0 && !activeConversationId) {
      setSelectedWorkspaceId(workspaces[0].id);
    }
  }, [workspaces, selectedWorkspaceId, activeConversationId]);

  // Select most recent conversation if none active yet
  useEffect(() => {
    if (!activeConversationId && conversations.length > 0) {
      setActiveConversationId(conversations[0].id);
      setSelectedWorkspaceId(conversations[0].workspaceId);
    }
  }, [conversations, activeConversationId]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) || null,
    [conversations, activeConversationId],
  );

  // Keep workspace dropdown synced when switching conversations
  useEffect(() => {
    if (activeConversation) {
      setSelectedWorkspaceId(activeConversation.workspaceId);
    }
  }, [activeConversation]);

  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w.id === selectedWorkspaceId) || null,
    [workspaces, selectedWorkspaceId],
  );

  const messages = useMemo(
    () =>
      activeConversationId
        ? sessionMessagesByConvId[activeConversationId] || []
        : [],
    [activeConversationId, sessionMessagesByConvId],
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streamingText, statusMessage, pendingAction]);

  const handleNewConversation = async () => {
    if (isStreaming) stopStreaming();
    clearError();
    const created = await createConv.mutateAsync({
      workspaceId: selectedWorkspaceId,
      title: 'New Conversation',
    });
    setActiveConversationId(created.id);
  };

  const handleSelectConversation = (id: string) => {
    if (isStreaming) stopStreaming();
    clearError();
    setActiveConversationId(id);
  };

  const handleSelectWorkspace = async (workspaceId: string | null) => {
    setSelectedWorkspaceId(workspaceId);
    if (activeConversationId) {
      await updateConv.mutateAsync({
        id: activeConversationId,
        workspaceId,
      });
    }
  };

  const handleClearConversation = async () => {
    if (!activeConversationId || isStreaming) return;
    await clearConv.mutateAsync(activeConversationId);
    clearSessionMessages(activeConversationId);
  };

  const handleDeleteConversation = async (id: string) => {
    if (isStreaming && id === activeConversationId) stopStreaming();
    await deleteConv.mutateAsync(id);
    clearSessionMessages(id);
    if (id === activeConversationId) {
      const remaining = conversations.filter((c) => c.id !== id);
      setActiveConversationId(remaining[0]?.id || null);
    }
  };

  const handleSend = async (promptOverride?: string) => {
    const text = (promptOverride ?? draft).trim();
    if (!text || isStreaming) return;
    if (!promptOverride) setDraft('');
    clearError();

    let convId = activeConversationId;
    if (!convId) {
      const created = await createConv.mutateAsync({
        workspaceId: selectedWorkspaceId,
        title: text.slice(0, 56),
      });
      convId = created.id;
      setActiveConversationId(convId);
    }

    await sendMessage({
      conversationIdOverride: convId,
      message: text,
      workspaceId: selectedWorkspaceId,
    });
  };

  const showEmptyWelcome =
    !isConversationsLoading && messages.length === 0 && !optimisticUserMsg && !isStreaming;

  return (
    <div className="h-[calc(100vh-5.5rem)] flex flex-col lg:flex-row overflow-hidden">
      <ConversationSidebar
        conversations={conversations}
        activeConversationId={activeConversationId}
        workspaces={workspaces}
        selectedWorkspaceId={selectedWorkspaceId}
        onSelectWorkspace={handleSelectWorkspace}
        onSelectConversation={handleSelectConversation}
        onNewConversation={handleNewConversation}
        onRenameConversation={(id, title) => updateConv.mutate({ id, title })}
        onDeleteConversation={handleDeleteConversation}
        isCreating={createConv.isPending}
      />

      <section className="flex-1 flex flex-col min-w-0 bg-white dark:bg-[#0e131f]">
        {/* Top Chat Bar */}
        <div className="px-4 sm:px-6 py-3 border-b border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-indigo-500 to-purple-600 flex items-center justify-center text-white shadow-sm shrink-0">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                {activeConversation?.title || 'KanbanSync AI Assistant'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {activeWorkspace
                  ? `Connected to ${activeWorkspace.name} (${activeWorkspace.userRole || 'MEMBER'})`
                  : 'General Chat & External Web Search'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/automations"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-500/10 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 text-xs font-semibold text-indigo-700 dark:text-indigo-300 transition-colors"
              title="Manage Automations"
            >
              <Workflow className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Automations</span>
            </Link>
            {activeConversationId && messages.length > 0 && (
              <button
                type="button"
                onClick={handleClearConversation}
                disabled={isStreaming || clearConv.isPending}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#f8f9fb] dark:bg-[#131722] hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 disabled:opacity-50 transition-colors"
                title="Clear conversation messages"
              >
                <Eraser className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Clear Chat</span>
              </button>
            )}
          </div>
        </div>

        {/* Chat Messages Scroll Area */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 custom-scrollbar">
          <div className="max-w-4xl mx-auto space-y-5">
            {isConversationsLoading && (
              <div className="flex items-center justify-center py-12 text-xs text-slate-500 gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
                <span>Loading conversation...</span>
              </div>
            )}

            {showEmptyWelcome && (
              <div className="py-8 sm:py-12 text-center space-y-6">
                <div className="space-y-2">
                  <div className="h-14 w-14 rounded-2xl bg-gradient-to-tr from-indigo-500 via-indigo-600 to-purple-600 text-white flex items-center justify-center mx-auto shadow-lg shadow-indigo-500/25">
                    <MessageSquarePlus className="h-7 w-7" />
                  </div>
                  <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    How can I help you today?
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
                    Ask general questions, analyze real tasks & team workload in{' '}
                    <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                      {activeWorkspace?.name || 'your workspace'}
                    </span>
                    , search live websites, or ask me to create and update tasks.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left max-w-2xl mx-auto">
                  {STARTER_PROMPTS.map((item) => {
                    const Icon = item.icon;
                    const disabled = item.requiresWorkspace && !selectedWorkspaceId;
                    return (
                      <button
                        key={item.label}
                        type="button"
                        disabled={disabled || isStreaming}
                        onClick={() => handleSend(item.prompt)}
                        className="p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-[#f8f9fb] dark:bg-[#131722] hover:border-indigo-400/70 dark:hover:border-indigo-500/40 hover:bg-indigo-50/40 dark:hover:bg-indigo-500/5 transition-all disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white mb-1">
                          <Icon className="h-3.5 w-3.5 text-indigo-500" />
                          <span>{item.label}</span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                          {item.prompt}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {messages.map((msg) => (
              <ChatMessageBubble
                key={msg.id}
                message={msg}
                onConfirmAction={(execId) => confirmAction.mutate(execId)}
                onRejectAction={(execId) => rejectAction.mutate(execId)}
                onEditAction={(act) => setEditingAction(act)}
                isConfirming={confirmAction.isPending}
                isRejecting={rejectAction.isPending}
              />
            ))}

            {optimisticUserMsg && (
              <ChatMessageBubble message={optimisticUserMsg} />
            )}

            {isStreaming && (
              <ChatMessageBubble
                message={{
                  id: 'streaming-assistant',
                  conversationId: activeConversationId || '',
                  role: 'assistant',
                  content:
                    streamingText ||
                    (statusMessage ? `*${statusMessage}*` : '*Thinking...*'),
                  citations: streamingCitations,
                  pendingAction,
                  createdAt: new Date().toISOString(),
                }}
                isStreaming
                liveToolStatuses={toolStatuses}
                onConfirmAction={(execId) => confirmAction.mutate(execId)}
                onRejectAction={(execId) => rejectAction.mutate(execId)}
                onEditAction={(act) => setEditingAction(act)}
                isConfirming={confirmAction.isPending}
                isRejecting={rejectAction.isPending}
              />
            )}

            {createdAutomationBanner && (
              <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-800 dark:text-emerald-200">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>
                    Automation <strong>{createdAutomationBanner.name}</strong> created
                    {createdAutomationBanner.nextRunAt
                      ? ` • Next run: ${new Date(createdAutomationBanner.nextRunAt).toLocaleString()}`
                      : ''}
                  </span>
                </div>
                <Link
                  href={`/automations?id=${createdAutomationBanner.id}`}
                  className="inline-flex items-center gap-1 font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  View Automation Details
                  <ExternalLink className="h-3 w-3" />
                </Link>
              </div>
            )}

            {streamError && (
              <div className="rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 p-3.5 flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-200">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">AI Assistant Error</p>
                  <p className="mt-0.5 opacity-90">{streamError}</p>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        </div>

        <ChatComposer
          value={draft}
          onChange={setDraft}
          onSend={(override) => handleSend(override)}
          onStop={stopStreaming}
          isStreaming={isStreaming}
          workspaceName={activeWorkspace?.name || null}
        />
      </section>

      <AutomationConfigModal
        isOpen={Boolean(editingAction?.automationDraft)}
        workspaces={workspaces}
        initialDraft={editingAction?.automationDraft || null}
        conversationId={activeConversationId}
        onClose={() => setEditingAction(null)}
        onSaved={(saved) => {
          setCreatedAutomationBanner({
            id: saved.id,
            name: saved.name,
            nextRunAt: saved.nextRunAt,
          });
        }}
      />
    </div>
  );
}
