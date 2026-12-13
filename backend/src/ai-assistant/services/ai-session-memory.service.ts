import { Injectable } from '@nestjs/common';

export interface VolatileConversationTurn {
  userMessageId?: string;
  userPrompt?: string;
  assistantReply: string;
  createdAt: number;
}

const DEFAULT_SESSION_TTL_MS = 30 * 60 * 1000;
const MAX_TURNS_PER_CONVERSATION = 20;

/**
 * Volatile in-memory (RAM-only) turn buffer for active-session multi-turn context.
 * Never persisted to PostgreSQL, Redis, disk, or logs, and never returned by
 * conversation history endpoints (which return stored user prompts only).
 */
@Injectable()
export class AiSessionMemoryService {
  private readonly store = new Map<
    string,
    { turns: VolatileConversationTurn[]; expiresAt: number }
  >();

  private key(userId: string, conversationId: string): string {
    return `${userId}:${conversationId}`;
  }

  appendTurn(
    userId: string,
    conversationId: string,
    turn: Omit<VolatileConversationTurn, 'createdAt'>,
  ): void {
    const reply = turn.assistantReply.trim();
    if (!reply) return;

    this.pruneExpired();
    const k = this.key(userId, conversationId);
    const existing = this.store.get(k);
    const turns = existing ? [...existing.turns] : [];
    turns.push({ ...turn, assistantReply: reply, createdAt: Date.now() });

    const trimmed =
      turns.length > MAX_TURNS_PER_CONVERSATION
        ? turns.slice(-MAX_TURNS_PER_CONVERSATION)
        : turns;

    this.store.set(k, {
      turns: trimmed,
      expiresAt: Date.now() + DEFAULT_SESSION_TTL_MS,
    });
  }

  getTurns(userId: string, conversationId: string): VolatileConversationTurn[] {
    const k = this.key(userId, conversationId);
    const entry = this.store.get(k);
    if (!entry) return [];
    if (entry.expiresAt <= Date.now()) {
      this.store.delete(k);
      return [];
    }
    return [...entry.turns];
  }

  clearConversation(userId: string, conversationId: string): void {
    this.store.delete(this.key(userId, conversationId));
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [k, v] of this.store.entries()) {
      if (v.expiresAt <= now) {
        this.store.delete(k);
      }
    }
  }
}
