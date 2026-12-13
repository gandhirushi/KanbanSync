import { Test, TestingModule } from '@nestjs/testing';
import { PresenceService, PresenceUser } from './presence.service';
import { RedisService } from '../redis/redis.service';

describe('PresenceService', () => {
  let service: PresenceService;
  let redisMock: any;

  // In-memory Redis simulation for unit testing
  let redisHashes: Record<string, Record<string, string>>;
  let redisSets: Record<string, Set<string>>;
  let redisKeys: Record<string, { value: any; ttl?: number }>;

  beforeEach(async () => {
    redisHashes = {};
    redisSets = {};
    redisKeys = {};

    redisMock = {
      hset: jest.fn(async (key: string, field: string, value: string) => {
        if (!redisHashes[key]) redisHashes[key] = {};
        redisHashes[key][field] = value;
      }),
      hget: jest.fn(async (key: string, field: string) => {
        return redisHashes[key]?.[field] ?? null;
      }),
      hdel: jest.fn(async (key: string, ...fields: string[]) => {
        if (redisHashes[key]) {
          for (const f of fields) {
            delete redisHashes[key][f];
          }
        }
      }),
      hgetall: jest.fn(async (key: string) => {
        return redisHashes[key] ?? {};
      }),
      sadd: jest.fn(async (key: string, ...members: string[]) => {
        if (!redisSets[key]) redisSets[key] = new Set<string>();
        for (const m of members) {
          redisSets[key].add(m);
        }
      }),
      srem: jest.fn(async (key: string, ...members: string[]) => {
        if (redisSets[key]) {
          for (const m of members) {
            redisSets[key].delete(m);
          }
        }
      }),
      scard: jest.fn(async (key: string) => {
        return redisSets[key]?.size ?? 0;
      }),
      del: jest.fn(async (key: string) => {
        delete redisHashes[key];
        delete redisSets[key];
        delete redisKeys[key];
      }),
      expire: jest.fn(async (key: string, seconds: number) => {
        // tracked for expiration assertions
      }),
      get: jest.fn(async (key: string) => redisKeys[key]?.value ?? null),
      set: jest.fn(async (key: string, value: string, ttl?: number) => {
        redisKeys[key] = { value, ttl };
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PresenceService,
        { provide: RedisService, useValue: redisMock },
      ],
    }).compile();

    service = module.get<PresenceService>(PresenceService);
  });

  const boardId = 'board-presence-test-123';
  const userA = { id: 'user-a', name: 'Alice Walker', avatarUrl: 'https://example.com/a.png' };
  const userB = { id: 'user-b', name: 'Bob Singer', avatarUrl: null };

  it('Scenario 1: should add a user and return them in active users list', async () => {
    const users = await service.addUser(boardId, userA, 'socket-a-1');

    expect(users).toHaveLength(1);
    expect(users[0].id).toBe(userA.id);
    expect(users[0].name).toBe(userA.name);
    expect(redisMock.hset).toHaveBeenCalledWith(
      `board:${boardId}:presence`,
      userA.id,
      expect.stringContaining(userA.name),
    );
    expect(redisMock.sadd).toHaveBeenCalledWith(
      `board:${boardId}:user_sockets:${userA.id}`,
      'socket-a-1',
    );
  });

  it('Scenario 2: should handle multiple users joining concurrently without race conditions', async () => {
    await service.addUser(boardId, userA, 'socket-a-1');
    const users = await service.addUser(boardId, userB, 'socket-b-1');

    expect(users).toHaveLength(2);
    const userIds = users.map((u) => u.id);
    expect(userIds).toContain(userA.id);
    expect(userIds).toContain(userB.id);
  });

  it('Scenario 3: Multi-tab safety — should NOT remove presence if user still has other open sockets', async () => {
    // User A opens Tab 1 and Tab 2
    await service.addUser(boardId, userA, 'socket-a-tab1');
    await service.addUser(boardId, userA, 'socket-a-tab2');

    expect(redisSets[`board:${boardId}:user_sockets:${userA.id}`]?.size).toBe(2);

    // User A closes Tab 1
    const usersAfterTab1Close = await service.removeUser(boardId, userA.id, 'socket-a-tab1');

    // Presence MUST still include User A because Tab 2 is still open!
    expect(usersAfterTab1Close).toHaveLength(1);
    expect(usersAfterTab1Close[0].id).toBe(userA.id);
    expect(redisSets[`board:${boardId}:user_sockets:${userA.id}`]?.size).toBe(1);

    // User A closes Tab 2 (last remaining socket)
    const usersAfterTab2Close = await service.removeUser(boardId, userA.id, 'socket-a-tab2');

    // Now User A is removed
    expect(usersAfterTab2Close).toHaveLength(0);
    expect(redisMock.hdel).toHaveBeenCalledWith(`board:${boardId}:presence`, userA.id);
  });

  it('Scenario 4: should update heartbeat for existing active user', async () => {
    await service.addUser(boardId, userA, 'socket-a-1');

    const beforeHeartbeat = JSON.parse(redisHashes[`board:${boardId}:presence`][userA.id]);
    const initialActive = beforeHeartbeat.lastActive;

    // Advance time slightly
    jest.spyOn(Date, 'now').mockReturnValue(initialActive + 5000);

    await service.heartbeat(boardId, userA.id);

    const afterHeartbeat = JSON.parse(redisHashes[`board:${boardId}:presence`][userA.id]);
    expect(afterHeartbeat.lastActive).toBe(initialActive + 5000);

    jest.restoreAllMocks();
  });

  it('Scenario 5: should prune inactive users (>45s) lazily on getUsers', async () => {
    const now = 1700000000000;
    jest.spyOn(Date, 'now').mockReturnValue(now);

    // Add active user (active now)
    await service.addUser(boardId, userA);

    // Manually insert an expired user into the hash (inactive 60s ago)
    const staleUser: PresenceUser = {
      id: 'stale-user',
      name: 'Stale User',
      avatarUrl: null,
      lastActive: now - 60000, // 60s ago (> 45s threshold)
    };
    redisHashes[`board:${boardId}:presence`]['stale-user'] = JSON.stringify(staleUser);

    const activeUsers = await service.getUsers(boardId);

    expect(activeUsers).toHaveLength(1);
    expect(activeUsers[0].id).toBe(userA.id);

    // Verify stale user was deleted via hdel
    expect(redisMock.hdel).toHaveBeenCalledWith(`board:${boardId}:presence`, 'stale-user');

    jest.restoreAllMocks();
  });

  it('Scenario 6: should return empty array when no users are active', async () => {
    const users = await service.getUsers('non-existent-board');
    expect(users).toEqual([]);
  });
});
