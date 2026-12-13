import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';

export interface PresenceUser {
  id: string;
  name: string;
  avatarUrl?: string | null;
  lastActive: number;
}

@Injectable()
export class PresenceService {
  private readonly logger = new Logger(PresenceService.name);
  private readonly PRESENCE_TTL = 120; // 2 minutes Redis key TTL
  private readonly INACTIVITY_THRESHOLD = 45000; // 45 seconds

  constructor(private readonly redis: RedisService) {}

  private getPresenceKey(boardId: string): string {
    return `board:${boardId}:presence`;
  }

  private getSocketsKey(boardId: string, userId: string): string {
    return `board:${boardId}:user_sockets:${userId}`;
  }

  /**
   * Adds or updates a user in the board's presence tracker.
   * Uses Redis Hashes to avoid read-modify-write race conditions when multiple
   * clients connect simultaneously. Also tracks active socket IDs per user to support
   * multi-tab sessions cleanly.
   */
  async addUser(
    boardId: string,
    user: { id: string; name: string; avatarUrl?: string | null },
    socketId?: string,
  ): Promise<PresenceUser[]> {
    const presenceKey = this.getPresenceKey(boardId);

    if (socketId) {
      const socketsKey = this.getSocketsKey(boardId, user.id);
      await this.redis.sadd(socketsKey, socketId);
      await this.redis.expire(socketsKey, this.PRESENCE_TTL);
    }

    const presenceUser: PresenceUser = {
      id: user.id,
      name: user.name,
      avatarUrl: user.avatarUrl,
      lastActive: Date.now(),
    };

    // Atomic HSET on board presence hash
    await this.redis.hset(presenceKey, user.id, JSON.stringify(presenceUser));
    await this.redis.expire(presenceKey, this.PRESENCE_TTL);

    return this.getUsers(boardId);
  }

  /**
   * Removes a user (or closes one of their socket sessions).
   * If a socketId is provided and the user has other active sockets (other browser tabs open),
   * their presence is preserved. Only when the last socket is closed is the user removed.
   */
  async removeUser(
    boardId: string,
    userId: string,
    socketId?: string,
  ): Promise<PresenceUser[]> {
    const presenceKey = this.getPresenceKey(boardId);

    if (socketId) {
      const socketsKey = this.getSocketsKey(boardId, userId);
      await this.redis.srem(socketsKey, socketId);
      const remainingSockets = await this.redis.scard(socketsKey);

      if (remainingSockets > 0) {
        // User still has another active tab on this board
        return this.getUsers(boardId);
      }
      // Last socket closed — clean up socket key
      await this.redis.del(socketsKey);
    }

    // Atomic HDEL from board presence hash
    await this.redis.hdel(presenceKey, userId);

    return this.getUsers(boardId);
  }

  /**
   * Returns all currently active users on the board.
   * Lazily cleans up users that have not reported a heartbeat within INACTIVITY_THRESHOLD.
   */
  async getUsers(boardId: string): Promise<PresenceUser[]> {
    const presenceKey = this.getPresenceKey(boardId);
    const rawMap = await this.redis.hgetall(presenceKey);

    if (!rawMap || Object.keys(rawMap).length === 0) {
      return [];
    }

    const now = Date.now();
    const activeUsers: PresenceUser[] = [];
    const staleUserIds: string[] = [];

    for (const [userId, rawJson] of Object.entries(rawMap)) {
      try {
        const user: PresenceUser = JSON.parse(rawJson);
        if (now - user.lastActive < this.INACTIVITY_THRESHOLD) {
          activeUsers.push(user);
        } else {
          staleUserIds.push(userId);
        }
      } catch (err) {
        this.logger.error(`Failed to parse presence item for user ${userId} on board ${boardId}`, err);
        staleUserIds.push(userId);
      }
    }

    // Background cleanup of inactive entries
    if (staleUserIds.length > 0) {
      await this.redis.hdel(presenceKey, ...staleUserIds);
    }

    return activeUsers;
  }

  /**
   * Refreshes the lastActive timestamp for the user.
   * Atomic HSET without modifying other users' data.
   */
  async heartbeat(boardId: string, userId: string): Promise<void> {
    const presenceKey = this.getPresenceKey(boardId);
    const raw = await this.redis.hget(presenceKey, userId);

    if (raw) {
      try {
        const user: PresenceUser = JSON.parse(raw);
        user.lastActive = Date.now();
        await this.redis.hset(presenceKey, userId, JSON.stringify(user));
        await this.redis.expire(presenceKey, this.PRESENCE_TTL);

        const socketsKey = this.getSocketsKey(boardId, userId);
        await this.redis.expire(socketsKey, this.PRESENCE_TTL);
      } catch (err) {
        this.logger.error(`Failed to update heartbeat for user ${userId} on board ${boardId}`, err);
      }
    }
  }
}
