import { WorkspaceRole } from '../../shared/enums/workspace-role.enum';
import type { AutomationDraftPayload } from '../../automations/interfaces/automation.interface';

export enum AiMessageRole {
  USER = 'user',
  ASSISTANT = 'assistant',
  TOOL = 'tool',
}

export enum AiToolExecutionStatus {
  PENDING_CONFIRMATION = 'PENDING_CONFIRMATION',
  CONFIRMED = 'CONFIRMED',
  REJECTED = 'REJECTED',
  EXECUTED = 'EXECUTED',
  FAILED = 'FAILED',
  EXPIRED = 'EXPIRED',
}

export interface AiCitation {
  title: string;
  url: string;
  sourceName: string;
  publishedDate: string | null;
  snippet: string;
}

export interface AiToolCallRecord {
  id: string;
  name: string;
  arguments: Record<string, any>;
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

export interface AiExecutionContext {
  userId: string;
  userName: string;
  userEmail: string;
  conversationId: string;
  workspaceId: string | null;
  workspaceName: string | null;
  workspaceRole: WorkspaceRole | null;
  timeZone: string;
}

export interface AiToolDefinition {
  name: string;
  description: string;
  parametersJsonSchema: Record<string, any>;
  requiresWorkspace: boolean;
  requiresConfirmation: boolean;
  allowedRoles?: WorkspaceRole[];
  statusLabel: string;
}

export type AiSseEvent =
  | { event: 'status'; data: { message: string } }
  | { event: 'tool_start'; data: { toolName: string; label: string } }
  | { event: 'tool_result'; data: { toolName: string; ok: boolean; summary?: string } }
  | { event: 'delta'; data: { token: string } }
  | { event: 'citations'; data: { citations: AiCitation[] } }
  | { event: 'confirmation_required'; data: AiPendingActionPreview }
  | {
      event: 'done';
      data: {
        conversationId: string;
        userMessageId: string;
        assistantMessageId: string;
        content: string;
        createdAt: string;
        title?: string;
        provider?: string;
        model?: string;
        toolsUsed?: string[];
        citations?: AiCitation[];
        metadata?: AiMessageMetadata;
        pendingAction?: AiPendingActionPreview | null;
      };
    }
  | { event: 'error'; data: { message: string; code?: string } };
