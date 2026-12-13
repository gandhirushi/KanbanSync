import type { AutomationDraftPayload } from './automation.types';

export type AiMessageRole = 'user' | 'assistant';

export type AiToolExecutionStatus =
  | 'PENDING_CONFIRMATION'
  | 'CONFIRMED'
  | 'REJECTED'
  | 'EXECUTED'
  | 'FAILED'
  | 'EXPIRED';

export interface AiCitation {
  title: string;
  url: string;
  sourceName: string;
  publishedDate: string | null;
  snippet: string;
}

export interface AiPendingActionPreview {
  executionId: string;
  toolName: string;
  actionTitle: string;
  summary: string;
  workspaceId: string;
  workspaceName?: string;
  details: Record<string, string | string[] | null | undefined>;
  status: AiToolExecutionStatus;
  expiresAt: string | null;
  automationDraft?: AutomationDraftPayload;
  automationId?: string;
  nextRunAt?: string | null;
}

export interface AiMessageMetadata {
  provider?: 'openai' | 'gemini';
  model?: string;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  toolsUsed?: string[];
  latencyMs?: number;
  pendingExecutionId?: string;
  pendingActionPreview?: AiPendingActionPreview;
  aborted?: boolean;
}

export interface AiConversation {
  id: string;
  title: string;
  workspaceId: string | null;
  workspaceName: string | null;
  messageCount: number;
  lastMessageAt: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AiChatMessage {
  id: string;
  conversationId: string;
  role: AiMessageRole;
  content: string;
  citations: AiCitation[];
  metadata?: AiMessageMetadata | null;
  pendingAction?: AiPendingActionPreview | null;
  createdAt: string;
  afterUserMessageId?: string;
  isEphemeral?: boolean;
}

export interface ActiveToolStatus {
  toolName: string;
  label: string;
  status: 'running' | 'done' | 'error';
  summary?: string;
}
