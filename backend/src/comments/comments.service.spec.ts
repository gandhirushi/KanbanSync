import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException, ForbiddenException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CommentsService } from './comments.service';
import { CommentEntity } from './entities/comment.entity';
import { TaskEntity } from '../tasks/entities/task.entity';
import { UserEntity } from '../users/entities/user.entity';
import { WorkspaceMemberEntity } from '../workspaces/entities/workspace-member.entity';
import { ActivityLogEntity } from '../activity-logs/entities/activity-log.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { BoardGateway } from '../websocket/board.gateway';
import { NotificationType } from '../shared/enums/notification-type.enum';
import { OptimizeCommentMentionsToJsonb1740000000000 } from '../database/migrations/1740000000000-OptimizeCommentMentionsToJsonb';

describe('CommentsService with JSONB @Mentions', () => {
  let service: CommentsService;
  let commentRepo: any;
  let taskRepo: any;
  let userRepo: any;
  let workspaceMemberRepo: any;
  let activityLogRepo: any;
  let dataSource: any;
  let mockManager: any;
  let notificationsService: any;
  let boardGateway: any;

  const mockUserA = {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Alice Author',
    email: 'alice@test.com',
    avatarUrl: null,
  };
  const mockUserB = {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'Bob Teammate',
    email: 'bob@test.com',
    avatarUrl: null,
  };
  const mockUserD = {
    id: '44444444-4444-4444-8444-444444444444',
    name: 'Diana Reviewer',
    email: 'diana@test.com',
    avatarUrl: 'https://example.com/diana.png',
  };
  const mockUserOutsider = {
    id: '33333333-3333-4333-8333-333333333333',
    name: 'Charlie Outsider',
    email: 'charlie@test.com',
    avatarUrl: null,
  };

  const mockWorkspaceId = 'ws-uuid-1';
  const mockBoardId = 'board-uuid-1';
  const mockTaskId = 'task-uuid-1';

  const mockTask = {
    id: mockTaskId,
    title: 'Design Checkout Flow',
    boardId: mockBoardId,
    board: { id: mockBoardId, workspaceId: mockWorkspaceId },
  };

  const mockWsMembers = [
    {
      id: 'wm-1',
      workspaceId: mockWorkspaceId,
      userId: mockUserA.id,
      user: mockUserA,
    },
    {
      id: 'wm-2',
      workspaceId: mockWorkspaceId,
      userId: mockUserB.id,
      user: mockUserB,
    },
    {
      id: 'wm-3',
      workspaceId: mockWorkspaceId,
      userId: mockUserD.id,
      user: mockUserD,
    },
  ];

  let storedComments: Record<string, any>;

  beforeEach(async () => {
    storedComments = {};

    commentRepo = {
      create: jest.fn().mockImplementation((dto) => ({ id: 'comment-1', ...dto })),
      save: jest.fn().mockImplementation((c) => {
        const saved = { id: c.id || 'comment-1', ...c };
        storedComments[saved.id] = { ...saved };
        return Promise.resolve({ ...saved });
      }),
      find: jest.fn().mockImplementation(async () =>
        Object.values(storedComments).map((c) => ({ ...c })),
      ),
      findOne: jest.fn().mockImplementation(async ({ where }) => {
        const found = storedComments[where.id];
        if (!found) return null;
        return {
          ...found,
          author: mockUserA,
          task: mockTask,
        };
      }),
      remove: jest.fn().mockImplementation(async (c) => {
        delete storedComments[c.id];
      }),
    };

    taskRepo = {
      findOne: jest.fn().mockResolvedValue(mockTask),
    };

    userRepo = {
      find: jest.fn().mockImplementation(async ({ where }) => {
        const requestedIds: string[] = where?.id?._value || [];
        const allUsers = [mockUserA, mockUserB, mockUserD, mockUserOutsider];
        return allUsers.filter((u) => requestedIds.includes(u.id));
      }),
    };

    workspaceMemberRepo = {
      find: jest.fn().mockResolvedValue(mockWsMembers),
      findOne: jest.fn().mockImplementation(({ where }) => {
        const found = mockWsMembers.find(
          (m) => m.workspaceId === where.workspaceId && m.userId === where.userId,
        );
        return Promise.resolve(found || null);
      }),
    };

    activityLogRepo = {
      create: jest.fn().mockImplementation((dto) => dto),
      save: jest.fn().mockImplementation((a) => Promise.resolve(a)),
    };

    mockManager = {
      create: jest.fn().mockImplementation((_entityClass, dto) => dto),
      save: jest.fn().mockImplementation((entityClass, dto) => {
        if (entityClass === CommentEntity) {
          const saved = { id: 'comment-1', ...dto };
          storedComments[saved.id] = { ...saved };
          return Promise.resolve({ ...saved });
        }
        return Promise.resolve({ id: 'activity-1', ...dto });
      }),
    };

    dataSource = {
      transaction: jest.fn().mockImplementation(async (cb) => cb(mockManager)),
    };

    notificationsService = {
      create: jest.fn().mockImplementation(async (payload) => ({
        id: `notif-${payload.userId}`,
        ...payload,
      })),
    };

    boardGateway = {
      broadcastNotification: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CommentsService,
        { provide: getRepositoryToken(CommentEntity), useValue: commentRepo },
        { provide: getRepositoryToken(TaskEntity), useValue: taskRepo },
        { provide: getRepositoryToken(UserEntity), useValue: userRepo },
        {
          provide: getRepositoryToken(WorkspaceMemberEntity),
          useValue: workspaceMemberRepo,
        },
        {
          provide: getRepositoryToken(ActivityLogEntity),
          useValue: activityLogRepo,
        },
        { provide: DataSource, useValue: dataSource },
        { provide: NotificationsService, useValue: notificationsService },
        { provide: BoardGateway, useValue: boardGateway },
      ],
    }).compile();

    service = module.get<CommentsService>(CommentsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create comment with JSONB @mentions', () => {
    it('should create a standard comment without mentions', async () => {
      const result = await service.create(mockUserA.id, {
        taskId: mockTaskId,
        content: 'Plain comment without mentions',
      });

      expect(result).toBeDefined();
      expect(result.content).toBe('Plain comment without mentions');
      expect(result.mentionedUserIds).toEqual([]);
      expect(result.mentionedUsers).toEqual([]);
      expect(storedComments['comment-1'].mentionedUserIds).toEqual([]);
      expect(notificationsService.create).not.toHaveBeenCalled();
    });

    it('should store only user IDs in JSONB and canonical tokens in DB, while returning resolved @username', async () => {
      const result = await service.create(mockUserA.id, {
        taskId: mockTaskId,
        content: `Hey @[${mockUserB.name}](${mockUserB.id}), please review this!`,
      });

      // Stored record contains ONLY user IDs — no duplicated user names or emails
      expect(storedComments['comment-1'].mentionedUserIds).toEqual([mockUserB.id]);
      expect(storedComments['comment-1'].content).toBe(
        `Hey @<${mockUserB.id}>, please review this!`,
      );

      // Returned API payload resolves display names cleanly
      expect(result.content).toBe(`Hey @${mockUserB.name}, please review this!`);
      expect(result.mentionedUsers).toEqual([
        {
          id: mockUserB.id,
          name: mockUserB.name,
          email: mockUserB.email,
          avatarUrl: mockUserB.avatarUrl,
        },
      ]);

      expect(notificationsService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: mockUserB.id,
          actorId: mockUserA.id,
          type: NotificationType.COMMENT_ADDED,
          title: expect.stringContaining(
            'Alice Author mentioned you in "Design Checkout Flow"',
          ),
          message: `Hey @${mockUserB.name}, please review this!`,
          link: `/boards/${mockBoardId}?taskId=${mockTaskId}`,
        }),
      );
      expect(boardGateway.broadcastNotification).toHaveBeenCalledWith(
        mockUserB.id,
        expect.anything(),
      );
    });

    it('should support clean display name mentions (@name without user ID) using explicit mentionUserIds', async () => {
      const result = await service.create(mockUserA.id, {
        taskId: mockTaskId,
        content: `Hey @${mockUserB.name}, please review this!`,
        mentionUserIds: [mockUserB.id],
      });

      expect(storedComments['comment-1'].mentionedUserIds).toEqual([mockUserB.id]);
      expect(result.content).toBe(`Hey @${mockUserB.name}, please review this!`);
      expect(notificationsService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: mockUserB.id,
          actorId: mockUserA.id,
          type: NotificationType.COMMENT_ADDED,
          message: `Hey @${mockUserB.name}, please review this!`,
        }),
      );
    });

    it('should extract mentions from plain @Name without explicit mentionUserIds', async () => {
      const result = await service.create(mockUserA.id, {
        taskId: mockTaskId,
        content: 'Please check with @Bob Teammate on this',
      });

      expect(storedComments['comment-1'].mentionedUserIds).toEqual([mockUserB.id]);
      expect(result.content).toBe('Please check with @Bob Teammate on this');
      expect(notificationsService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: mockUserB.id,
          actorId: mockUserA.id,
          type: NotificationType.COMMENT_ADDED,
        }),
      );
    });

    it('should handle legacy @Name-id mentions properly without exposing IDs', async () => {
      const result = await service.create(mockUserA.id, {
        taskId: mockTaskId,
        content: 'Checking with @Bob Teammate-6adRff now',
      });

      expect(storedComments['comment-1'].mentionedUserIds).toEqual([mockUserB.id]);
      expect(result.content).toBe('Checking with @Bob Teammate now');
      expect(notificationsService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: mockUserB.id,
          message: 'Checking with @Bob Teammate now',
        }),
      );
    });

    it('should support multiple mentions in a single comment and notify all non-author teammates once', async () => {
      const result = await service.create(mockUserA.id, {
        taskId: mockTaskId,
        content: `Hey @${mockUserB.name}, @${mockUserD.name}, and @${mockUserA.name} — cc @${mockUserB.name}!`,
        mentionUserIds: [mockUserB.id, mockUserD.id, mockUserA.id, mockUserB.id],
      });

      // Deduplicated JSONB array of IDs
      expect(storedComments['comment-1'].mentionedUserIds).toEqual(
        expect.arrayContaining([mockUserB.id, mockUserD.id, mockUserA.id]),
      );
      expect(storedComments['comment-1'].mentionedUserIds).toHaveLength(3);

      // Resolved display text contains clean @username mentions
      expect(result.content).toBe(
        `Hey @${mockUserB.name}, @${mockUserD.name}, and @${mockUserA.name} — cc @${mockUserB.name}!`,
      );
      expect(result.mentionedUsers).toHaveLength(3);

      // Bob and Diana notified once each; author Alice NOT notified
      expect(notificationsService.create).toHaveBeenCalledTimes(2);
      expect(notificationsService.create).toHaveBeenCalledWith(
        expect.objectContaining({ userId: mockUserB.id }),
      );
      expect(notificationsService.create).toHaveBeenCalledWith(
        expect.objectContaining({ userId: mockUserD.id }),
      );
    });

    it('should not notify the author if they mention themselves', async () => {
      await service.create(mockUserA.id, {
        taskId: mockTaskId,
        content: `Note to self @[${mockUserA.name}](${mockUserA.id}) check this later`,
      });

      expect(storedComments['comment-1'].mentionedUserIds).toEqual([mockUserA.id]);
      expect(notificationsService.create).not.toHaveBeenCalled();
      expect(boardGateway.broadcastNotification).not.toHaveBeenCalled();
    });

    it('should prevent mentioning users who do not belong to the workspace', async () => {
      const result = await service.create(mockUserA.id, {
        taskId: mockTaskId,
        content: `Hey @[${mockUserOutsider.name}](${mockUserOutsider.id}) check this!`,
        mentionUserIds: [mockUserOutsider.id],
      });

      expect(storedComments['comment-1'].mentionedUserIds).toEqual([]);
      // Outsider internal ID is never persisted or returned
      expect(storedComments['comment-1'].content).not.toContain(mockUserOutsider.id);
      expect(result.content).toBe(`Hey @${mockUserOutsider.name} check this!`);
      expect(result.mentionedUsers).toEqual([]);
      expect(notificationsService.create).not.toHaveBeenCalled();
    });

    it('should reject comment creation if user is not in workspace', async () => {
      await expect(
        service.create(mockUserOutsider.id, {
          taskId: mockTaskId,
          content: 'I should not be able to comment',
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('display comments & dynamic display name resolution (findByTaskId)', () => {
    it('should resolve mentioned user IDs to current display names after a user renames themselves', async () => {
      // Simulate comment stored with canonical @<userId> + mentionedUserIds JSONB
      storedComments['comment-1'] = {
        id: 'comment-1',
        taskId: mockTaskId,
        authorId: mockUserA.id,
        content: `Please review @<${mockUserB.id}> and @<${mockUserD.id}>`,
        mentionedUserIds: [mockUserB.id, mockUserD.id],
        author: mockUserA,
      };

      // Simulate Bob updating his display name in the Users table
      userRepo.find.mockResolvedValueOnce([
        { ...mockUserB, name: 'Robert Senior' },
        mockUserD,
      ]);

      const comments = await service.findByTaskId(mockTaskId, mockUserA.id);

      expect(userRepo.find).toHaveBeenCalledTimes(1);
      expect(comments).toHaveLength(1);
      expect(comments[0].content).toBe(
        'Please review @Robert Senior and @Diana Reviewer',
      );
      expect(comments[0].mentionedUsers).toEqual([
        {
          id: mockUserB.id,
          name: 'Robert Senior',
          email: mockUserB.email,
          avatarUrl: mockUserB.avatarUrl,
        },
        {
          id: mockUserD.id,
          name: mockUserD.name,
          email: mockUserD.email,
          avatarUrl: mockUserD.avatarUrl,
        },
      ]);
    });

    it('should render deleted users gracefully as @Former Member instead of exposing raw UUIDs', async () => {
      const deletedUserId = '99999999-9999-4999-8999-999999999999';
      storedComments['comment-1'] = {
        id: 'comment-1',
        taskId: mockTaskId,
        authorId: mockUserA.id,
        content: `Thanks @<${deletedUserId}> for the earlier feedback`,
        mentionedUserIds: [deletedUserId],
        author: mockUserA,
      };

      userRepo.find.mockResolvedValueOnce([]);

      const comments = await service.findByTaskId(mockTaskId, mockUserA.id);

      expect(comments[0].content).toBe(
        'Thanks @Former Member for the earlier feedback',
      );
      expect(comments[0].content).not.toContain(deletedUserId);
      expect(comments[0].mentionedUsers).toEqual([]);
    });

    it('should reject reading comments if caller is not a workspace member', async () => {
      await expect(
        service.findByTaskId(mockTaskId, mockUserOutsider.id),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('edit comment with updated @mentions', () => {
    it('should update mentions in JSONB and notify only newly mentioned users', async () => {
      // Existing comment already mentioned Bob
      storedComments['comment-1'] = {
        id: 'comment-1',
        taskId: mockTaskId,
        authorId: mockUserA.id,
        content: `Initial note for @<${mockUserB.id}>`,
        mentionedUserIds: [mockUserB.id],
      };

      // Author edits to keep Bob and newly add Diana
      const updated = await service.update('comment-1', mockUserA.id, {
        content: `Updated note for @${mockUserB.name} and @${mockUserD.name}`,
        mentionUserIds: [mockUserB.id, mockUserD.id],
      });

      expect(storedComments['comment-1'].mentionedUserIds).toEqual(
        expect.arrayContaining([mockUserB.id, mockUserD.id]),
      );
      expect(updated.content).toBe(
        `Updated note for @${mockUserB.name} and @${mockUserD.name}`,
      );
      expect(updated.mentionedUsers).toHaveLength(2);

      // Only Diana (newly mentioned) should be notified; Bob should NOT be re-notified
      expect(notificationsService.create).toHaveBeenCalledTimes(1);
      expect(notificationsService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: mockUserD.id,
          actorId: mockUserA.id,
        }),
      );
      expect(boardGateway.broadcastNotification).toHaveBeenCalledTimes(1);
    });

    it('should remove mentions when edited out and reject outsider mentions', async () => {
      storedComments['comment-1'] = {
        id: 'comment-1',
        taskId: mockTaskId,
        authorId: mockUserA.id,
        content: `Initial note for @<${mockUserB.id}>`,
        mentionedUserIds: [mockUserB.id],
      };

      const updated = await service.update('comment-1', mockUserA.id, {
        content: `Plain edited note @${mockUserOutsider.name}`,
        mentionUserIds: [mockUserOutsider.id],
      });

      expect(storedComments['comment-1'].mentionedUserIds).toEqual([]);
      expect(updated.mentionedUsers).toEqual([]);
      expect(notificationsService.create).not.toHaveBeenCalled();
    });

    it('should throw ForbiddenException if non-author attempts to edit', async () => {
      storedComments['comment-1'] = {
        id: 'comment-1',
        taskId: mockTaskId,
        authorId: mockUserA.id,
        content: 'Original text',
        mentionedUserIds: [],
      };

      await expect(
        service.update('comment-1', mockUserB.id, { content: 'Hacked text' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should throw NotFoundException if comment does not exist', async () => {
      await expect(
        service.update('non-existent', mockUserA.id, { content: 'Edit' }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('delete comment', () => {
    it('should delete comment if user is author and workspace member', async () => {
      storedComments['c-1'] = {
        id: 'c-1',
        authorId: mockUserA.id,
        mentionedUserIds: [mockUserB.id],
      };

      await service.delete('c-1', mockUserA.id);
      expect(commentRepo.remove).toHaveBeenCalled();
    });

    it('should throw ForbiddenException if user is not author', async () => {
      storedComments['c-1'] = {
        id: 'c-1',
        authorId: mockUserA.id,
      };

      await expect(service.delete('c-1', mockUserB.id)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should throw ForbiddenException if author is no longer a workspace member', async () => {
      storedComments['c-1'] = {
        id: 'c-1',
        authorId: mockUserOutsider.id,
      };

      await expect(
        service.delete('c-1', mockUserOutsider.id),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('OptimizeCommentMentionsToJsonb migration', () => {
    it('should add JSONB column, migrate comment_mentions data before dropping the table, and create partial GIN index', async () => {
      const executedSql: string[] = [];
      const mockQueryRunner: any = {
        query: jest.fn().mockImplementation(async (sql: string) => {
          executedSql.push(sql);
        }),
      };

      const migration = new OptimizeCommentMentionsToJsonb1740000000000();
      await migration.up(mockQueryRunner);

      expect(executedSql).toHaveLength(3);
      expect(executedSql[0]).toContain('ADD COLUMN IF NOT EXISTS "mentioned_user_ids" jsonb');
      expect(executedSql[1]).toContain('UPDATE "comments"');
      expect(executedSql[1]).toContain('FROM "comment_mentions"');
      expect(executedSql[1]).toContain('DROP TABLE "comment_mentions" CASCADE');
      // Verify data migration happens strictly BEFORE dropping the table
      expect(executedSql[1].indexOf('UPDATE "comments"')).toBeLessThan(
        executedSql[1].indexOf('DROP TABLE "comment_mentions"'),
      );
      expect(executedSql[2]).toContain('USING GIN ("mentioned_user_ids" jsonb_path_ops)');
    });

    it('should support clean rollback in down()', async () => {
      const executedSql: string[] = [];
      const mockQueryRunner: any = {
        query: jest.fn().mockImplementation(async (sql: string) => {
          executedSql.push(sql);
        }),
      };

      const migration = new OptimizeCommentMentionsToJsonb1740000000000();
      await migration.down(mockQueryRunner);

      const fullSql = executedSql.join('\n');
      expect(fullSql).toContain('CREATE TABLE IF NOT EXISTS "comment_mentions"');
      expect(fullSql).toContain('INSERT INTO "comment_mentions"');
      expect(fullSql).toContain('DROP COLUMN IF EXISTS "mentioned_user_ids"');
    });
  });
});
