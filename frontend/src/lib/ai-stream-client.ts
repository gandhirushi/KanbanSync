import {
  AiCitation,
  AiMessageMetadata,
  AiPendingActionPreview,
} from '../types/ai-assistant.types';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export interface StreamCallbacks {
  onStatus?: (message: string) => void;
  onToolStart?: (data: { toolName: string; label: string }) => void;
  onToolResult?: (data: { toolName: string; ok: boolean; summary?: string }) => void;
  onDelta?: (token: string) => void;
  onCitations?: (citations: AiCitation[]) => void;
  onConfirmationRequired?: (preview: AiPendingActionPreview) => void;
  onDone?: (data: {
    conversationId: string;
    userMessageId: string;
    assistantMessageId: string;
    content?: string;
    createdAt?: string;
    title?: string;
    provider?: string;
    model?: string;
    toolsUsed?: string[];
    citations?: AiCitation[];
    metadata?: AiMessageMetadata;
    pendingAction?: AiPendingActionPreview | null;
  }) => void;
  onError?: (message: string) => void;
}

async function refreshAccessToken(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  const refreshToken = localStorage.getItem('refresh_token');
  if (!refreshToken) return null;

  const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ refreshToken }),
  });

  if (!res.ok) return null;
  const json = await res.json();
  const payload = json?.data || json;
  if (payload?.accessToken) {
    localStorage.setItem('access_token', payload.accessToken);
    if (payload.refreshToken) {
      localStorage.setItem('refresh_token', payload.refreshToken);
    }
    return payload.accessToken;
  }
  return null;
}

export async function streamAiMessage(params: {
  conversationId: string;
  message: string;
  workspaceId?: string | null;
  signal: AbortSignal;
  callbacks: StreamCallbacks;
}): Promise<void> {
  const executeFetch = async (token: string | null) =>
    fetch(
      `${API_BASE_URL}/ai-assistant/conversations/${params.conversationId}/messages/stream`,
      {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          message: params.message,
          ...(params.workspaceId !== undefined
            ? { workspaceId: params.workspaceId }
            : {}),
        }),
        signal: params.signal,
      },
    );

  let token =
    typeof window !== 'undefined' ? localStorage.getItem('access_token') : null;
  let response = await executeFetch(token);

  if (response.status === 401) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      token = newToken;
      response = await executeFetch(token);
    }
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    let parsedMsg = `Request failed (${response.status})`;
    try {
      const json = JSON.parse(errText);
      parsedMsg = json?.message || json?.error || parsedMsg;
    } catch {
      if (errText) parsedMsg = errText;
    }
    throw new Error(parsedMsg);
  }

  if (!response.body) {
    throw new Error('Streaming response body was empty.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  const processFrame = (frame: string) => {
    const lines = frame.split(/\r?\n/);
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length === 0) return;
    let payload: any;
    try {
      payload = JSON.parse(dataLines.join('\n'));
    } catch {
      return;
    }

    switch (eventName) {
      case 'status':
        params.callbacks.onStatus?.(payload.message);
        break;
      case 'tool_start':
        params.callbacks.onToolStart?.(payload);
        break;
      case 'tool_result':
        params.callbacks.onToolResult?.(payload);
        break;
      case 'delta':
        if (typeof payload.token === 'string') {
          params.callbacks.onDelta?.(payload.token);
        }
        break;
      case 'citations':
        params.callbacks.onCitations?.(payload.citations || []);
        break;
      case 'confirmation_required':
        params.callbacks.onConfirmationRequired?.(payload);
        break;
      case 'done':
        params.callbacks.onDone?.(payload);
        break;
      case 'error':
        params.callbacks.onError?.(payload.message || 'AI streaming failed.');
        break;
      default:
        break;
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const frames = buffer.split(/\r?\n\r?\n/);
    buffer = frames.pop() || '';
    for (const frame of frames) {
      if (frame.trim()) {
        processFrame(frame);
      }
    }
  }

  if (buffer.trim()) {
    processFrame(buffer);
  }
}
