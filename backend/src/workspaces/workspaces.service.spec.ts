import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  ForbiddenException,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { WorkspacesService } from './workspaces.service';
import { WorkspaceEntity } from './entities/workspace.entity';
import { WorkspaceMemberEntity } from './entities/workspace-member.entity';
import { UserEntity } from '../users/entities/user.entity';
import { BoardMemberEntity } from '../boards/entities/board-member.entity';
import { BoardEntity } from '../boards/entities/board.entity';
import { BoardGateway } from '../websocket/board.gateway';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import { NotificationsService } from '../notifications/notifications.service';
import { WorkspaceRole } from '../shared/enums/workspace-role.enum';

describe('WorkspacesService (Unit Tests)', () => {
  let service: WorkspacesService;

  // Mock repositories
  let workspaceRepo: any;
  let memberRepo: any;
  let userRepo: any;
  let boardMemberRepo: any;
  let boardRepo: any;
  let dataSource: any;
  let boardGateway: any;
  let activityLogsService: any;
  let notificationsService: any;

  // Mock data
  const userA: UserEntity = {
    id: 'user-a-uuid',
    email: 'usera@example.com',
    name: 'User A',
    passwordHash: 'hash',
    avatarUrl: null,
    bio: null,
    refreshToken: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    workspaceMemberships: [],
    boardMemberships: [],
    createdTasks: [],
    assignedTasks: [],
    comments: [],
    notifications: [],
    activityLogs: [],
  } as any;

  const userB: UserEntity = {
    id: 'user-b-uuid',
    email: 'userb@example.com',
    name: 'User B',
    passwordHash: 'hash',
    avatarUrl: null,
    bio: null,
    refreshToken: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    workspaceMemberships: [],
    boardMemberships: [],
    createdTasks: [],
    assignedTasks: [],
    comments: [],
    notifications: [],
    activityLogs: [],
  } as any;

  const userC: UserEntity = {
    id: 'user-c-uuid',
    email: 'userc@example.com',
    name: 'User C',
    passwordHash: 'hash',
    avatarUrl: null,
    bio: null,
    refreshToken: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    workspaceMemberships: [],
    boardMemberships: [],
    createdTasks: [],
    assignedTasks: [],
    comments: [],
    notifications: [],
    activityLogs: [],
  } as any;

  let mockWorkspaceA: WorkspaceEntity;
  let mockOwnerMemberA: WorkspaceMemberEntity;

  beforeEach(async () => {
    mockWorkspaceA = {
      id: 'workspace-a-uuid',
      name: 'Workspace A',
      slug: 'workspace-a',
      description: 'Workspace A description',
      repositoryConfig: null,
      ownerId: userA.id,
      owner: userA,
      members: [],
      boards: [],
      activityLogs: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    mockOwnerMemberA = {
      id: 'member-owner-a-uuid',
      workspaceId: mockWorkspaceA.id,
      userId: userA.id,
      role: WorkspaceRole.OWNER,
      joinedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      workspace: mockWorkspaceA,
      user: userA,
    };
    workspaceRepo = {
      findOne: jest.fn(),
      find: jest.fn(),
      create: jest.fn((dto) => ({ id: 'new-ws-uuid', ...dto })),
      save: jest.fn((ws) => Promise.resolve(ws)),
      remove: jest.fn((ws) => Promise.resolve(ws)),
    };

    memberRepo = {
      findOne: jest.fn(),
      find: jest.fn(),
      create: jest.fn((dto) => ({ id: 'new-mem-uuid', ...dto })),
      save: jest.fn((mem) => Promise.resolve(mem)),
      remove: jest.fn((mem) => Promise.resolve(mem)),
    };

    userRepo = {
      findOne: jest.fn(),
      find: jest.fn(),
      createQueryBuilder: jest.fn(() => ({
        select: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([userB, userC]),
      })),
    };

    boardMemberRepo = {
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
    };

    boardRepo = {
      find: jest.fn().mockResolvedValue([]),
    };

    dataSource = {
      transaction: jest.fn(async (callback) => {
        const manager = {
          create: jest.fn((entityClass, data) => ({
            id: 'generated-id',
            ...data,
          })),
          save: jest.fn((entityClass, data) => Promise.resolve(data)),
          findOne: jest.fn(),
          find: jest.fn().mockResolvedValue([]),
          delete: jest.fn().mockResolvedValue({ affected: 1 }),
          remove: jest.fn((entityClass, data) => Promise.resolve(data)),
        };
        return callback(manager);
      }),
    };

    boardGateway = {
      broadcastWorkspaceMemberAdded: jest.fn(),
      broadcastWorkspaceMemberRemoved: jest.fn(),
      broadcastWorkspaceMemberUpdated: jest.fn(),
      broadcastWorkspaceUpdated: jest.fn(),
      broadcastWorkspaceDeleted: jest.fn(),
      broadcastNotification: jest.fn(),
    };

    activityLogsService = {
      create: jest.fn().mockResolvedValue({ id: 'log-1' }),
    };

    notificationsService = {
      create: jest.fn().mockResolvedValue({ id: 'notif-1' }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WorkspacesService,
        { provide: DataSource, useValue: dataSource },
        { provide: getRepositoryToken(WorkspaceEntity), useValue: workspaceRepo },
        { provide: getRepositoryToken(WorkspaceMemberEntity), useValue: memberRepo },
        { provide: getRepositoryToken(UserEntity), useValue: userRepo },
        { provide: getRepositoryToken(BoardMemberEntity), useValue: boardMemberRepo },
        { provide: getRepositoryToken(BoardEntity), useValue: boardRepo },
        { provide: BoardGateway, useValue: boardGateway },
        { provide: ActivityLogsService, useValue: activityLogsService },
        { provide: NotificationsService, useValue: notificationsService },
      ],
    }).compile();

    service = module.get<WorkspacesService>(WorkspacesService);
  });

  describe('Scenario 1 & 2: Workspace Creation and Ownership', () => {
    it('should assign creator as owner and create OWNER membership in a single transaction', async () => {
      workspaceRepo.findOne.mockImplementation(({ where }: any) => {
        if (where?.slug) return Promise.resolve(null); // Slug unique
        if (where?.id === 'generated-id') {
          return Promise.resolve({
            id: 'generated-id',
            name: 'Workspace Alpha',
            slug: 'workspace-alpha',
            ownerId: userA.id,
            members: [
              {
                id: 'mem-1',
                userId: userA.id,
                role: WorkspaceRole.OWNER,
                user: userA,
              },
            ],
          });
        }
        return Promise.resolve(null);
      });

      memberRepo.findOne.mockResolvedValue({
        id: 'mem-1',
        workspaceId: 'generated-id',
        userId: userA.id,
        role: WorkspaceRole.OWNER,
      });

      const result = await service.create(userA.id, {
        name: 'Workspace Alpha',
        description: 'Team Alpha Space',
      });

      expect(dataSource.transaction).toHaveBeenCalledTimes(1);
      expect(result).toBeDefined();
      expect(result.ownerId).toBe(userA.id);
    });
  });

  describe('Listing Workspaces (findAllForUser)', () => {
    it('should return an empty array for a newly registered user with no workspaces', async () => {
      memberRepo.find.mockResolvedValue([]);

      const result = await service.findAllForUser('brand-new-user-uuid');

      expect(memberRepo.find).toHaveBeenCalledWith({
        where: { userId: 'brand-new-user-uuid' },
        relations: ['workspace', 'workspace.owner', 'workspace.members'],
        order: { joinedAt: 'DESC' },
      });
      expect(result).toEqual([]);
    });

    it('should include workspace members so team collaboration counts are accurate for existing users', async () => {
      const workspaceWithMembers = {
        ...mockWorkspaceA,
        members: [
          { id: 'mem-1', workspaceId: mockWorkspaceA.id, userId: userA.id, role: WorkspaceRole.OWNER },
          { id: 'mem-2', workspaceId: mockWorkspaceA.id, userId: userB.id, role: WorkspaceRole.MEMBER },
          { id: 'mem-3', workspaceId: mockWorkspaceA.id, userId: userC.id, role: WorkspaceRole.VIEWER },
        ],
      };
      memberRepo.find.mockResolvedValue([
        {
          ...mockOwnerMemberA,
          workspace: workspaceWithMembers,
        },
      ]);

      const result = await service.findAllForUser(userA.id);

      expect(result).toHaveLength(1);
      expect(result[0].userRole).toBe(WorkspaceRole.OWNER);
      expect(result[0].members).toHaveLength(3);
    });
  });

  describe('Scenario 3, 4, 6: Workspace Access and Adding Members', () => {
    it('should prevent user from accessing workspace if they are not a member (Scenario 6)', async () => {
      memberRepo.findOne.mockResolvedValue(null);

      await expect(
        service.findById(mockWorkspaceA.id, userB.id),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should allow owner to add existing registered user to workspace (Scenario 3)', async () => {
      // Mock requester is OWNER
      memberRepo.findOne.mockResolvedValue(mockOwnerMemberA);
      workspaceRepo.findOne.mockResolvedValue(mockWorkspaceA);
      // Mock user to add exists in DB
      userRepo.findOne.mockResolvedValue(userB);
      // Mock existing members has only userA
      memberRepo.find.mockResolvedValue([mockOwnerMemberA]);

      const result = await service.addMembers(mockWorkspaceA.id, userA.id, {
        userIds: [userB.id],
        role: WorkspaceRole.MEMBER,
      });

      expect(result.added.length).toBe(1);
      expect(result.added[0].userId).toBe(userB.id);
      expect(boardGateway.broadcastWorkspaceMemberAdded).toHaveBeenCalled();
    });

    it('should allow user to access workspace after being added (Scenario 4)', async () => {
      const memberB: WorkspaceMemberEntity = {
        id: 'mem-b-uuid',
        workspaceId: mockWorkspaceA.id,
        userId: userB.id,
        role: WorkspaceRole.MEMBER,
        joinedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
        workspace: mockWorkspaceA,
        user: userB,
      };

      memberRepo.findOne.mockResolvedValue(memberB);
      workspaceRepo.findOne.mockResolvedValue({
        ...mockWorkspaceA,
        members: [mockOwnerMemberA, memberB],
      });

      const ws = await service.findById(mockWorkspaceA.id, userB.id);
      expect(ws).toBeDefined();
      expect(ws.id).toBe(mockWorkspaceA.id);
    });

    it('should prevent adding the same user multiple times or adding the workspace owner', async () => {
      memberRepo.findOne.mockResolvedValue(mockOwnerMemberA);
      workspaceRepo.findOne.mockResolvedValue(mockWorkspaceA);
      userRepo.findOne.mockImplementation(({ where }: any) => {
        if (where?.id === userA.id) return Promise.resolve(userA);
        return Promise.resolve(userB);
      });

      // Existing members has User A (owner)
      memberRepo.find.mockResolvedValue([mockOwnerMemberA]);

      // Attempt to add userA (the owner)
      await expect(
        service.addMembers(mockWorkspaceA.id, userA.id, {
          userId: userA.id,
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('Scenario 5: Member Permissions Restrictions', () => {
    it('should prevent regular MEMBER from adding other members', async () => {
      const memberB: WorkspaceMemberEntity = {
        id: 'mem-b-uuid',
        workspaceId: mockWorkspaceA.id,
        userId: userB.id,
        role: WorkspaceRole.MEMBER,
        joinedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
        workspace: mockWorkspaceA,
        user: userB,
      };

      memberRepo.findOne.mockResolvedValue(memberB);

      await expect(
        service.addMembers(mockWorkspaceA.id, userB.id, {
          userId: userC.id,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should prevent regular MEMBER from removing other members', async () => {
      const memberB: WorkspaceMemberEntity = {
        id: 'mem-b-uuid',
        workspaceId: mockWorkspaceA.id,
        userId: userB.id,
        role: WorkspaceRole.MEMBER,
        joinedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
        workspace: mockWorkspaceA,
        user: userB,
      };

      const memberC: WorkspaceMemberEntity = {
        id: 'mem-c-uuid',
        workspaceId: mockWorkspaceA.id,
        userId: userC.id,
        role: WorkspaceRole.MEMBER,
        joinedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
        workspace: mockWorkspaceA,
        user: userC,
      };

      workspaceRepo.findOne.mockResolvedValue(mockWorkspaceA);
      memberRepo.findOne.mockImplementation(({ where }: any) => {
        if (where?.userId === userB.id) return Promise.resolve(memberB);
        if (where?.userId === userC.id) return Promise.resolve(memberC);
        return Promise.resolve(null);
      });

      await expect(
        service.removeMember(mockWorkspaceA.id, userC.id, userB.id),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should prevent non-owner from updating member roles', async () => {
      const memberB: WorkspaceMemberEntity = {
        id: 'mem-b-uuid',
        workspaceId: mockWorkspaceA.id,
        userId: userB.id,
        role: WorkspaceRole.ADMIN,
        joinedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
        workspace: mockWorkspaceA,
        user: userB,
      };

      memberRepo.findOne.mockResolvedValue(memberB);

      await expect(
        service.updateMemberRole(
          mockWorkspaceA.id,
          userC.id,
          WorkspaceRole.ADMIN,
          userB.id,
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('Scenario 7 & 11: Member Removal and Owner Protection', () => {
    it('should allow owner to remove member B from workspace (Scenario 7)', async () => {
      const memberB: WorkspaceMemberEntity = {
        id: 'mem-b-uuid',
        workspaceId: mockWorkspaceA.id,
        userId: userB.id,
        role: WorkspaceRole.MEMBER,
        joinedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
        workspace: mockWorkspaceA,
        user: userB,
      };

      workspaceRepo.findOne.mockResolvedValue(mockWorkspaceA);
      memberRepo.findOne.mockImplementation(({ where }: any) => {
        if (where?.userId === userA.id) return Promise.resolve(mockOwnerMemberA);
        if (where?.userId === userB.id) return Promise.resolve(memberB);
        return Promise.resolve(null);
      });

      await expect(
        service.removeMember(mockWorkspaceA.id, userB.id, userA.id),
      ).resolves.not.toThrow();

      expect(boardGateway.broadcastWorkspaceMemberRemoved).toHaveBeenCalledWith(
        mockWorkspaceA.id,
        userB.id,
      );
    });

    it('should prevent removing the workspace owner (Scenario 11)', async () => {
      workspaceRepo.findOne.mockResolvedValue(mockWorkspaceA);
      memberRepo.findOne.mockImplementation(({ where }: any) => {
        if (where?.userId === userA.id) return Promise.resolve(mockOwnerMemberA);
        return Promise.resolve(null);
      });

      await expect(
        service.removeMember(mockWorkspaceA.id, userA.id, userA.id),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('Ownership Transfer', () => {
    it('should allow owner to transfer ownership to another member', async () => {
      const memberB: WorkspaceMemberEntity = {
        id: 'mem-b-uuid',
        workspaceId: mockWorkspaceA.id,
        userId: userB.id,
        role: WorkspaceRole.MEMBER,
        joinedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
        workspace: mockWorkspaceA,
        user: userB,
      };

      workspaceRepo.findOne.mockResolvedValue(mockWorkspaceA);
      userRepo.findOne.mockResolvedValue(userB);
      memberRepo.findOne.mockResolvedValue(memberB);

      await service.transferOwnership(mockWorkspaceA.id, userA.id, {
        newOwnerId: userB.id,
      });

      expect(dataSource.transaction).toHaveBeenCalled();
      expect(boardGateway.broadcastWorkspaceUpdated).toHaveBeenCalled();
    });

    it('should reject ownership transfer by non-owner', async () => {
      workspaceRepo.findOne.mockResolvedValue(mockWorkspaceA);

      await expect(
        service.transferOwnership(mockWorkspaceA.id, userB.id, {
          newOwnerId: userC.id,
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('Workspace Deletion and Protection', () => {
    it('should allow only owner to delete workspace', async () => {
      workspaceRepo.findOne.mockResolvedValue(mockWorkspaceA);

      await expect(
        service.delete(mockWorkspaceA.id, userA.id),
      ).resolves.not.toThrow();

      expect(workspaceRepo.remove).toHaveBeenCalledWith(mockWorkspaceA);
      expect(boardGateway.broadcastWorkspaceDeleted).toHaveBeenCalledWith(
        mockWorkspaceA.id,
      );
    });

    it('should prevent non-owner from deleting workspace', async () => {
      workspaceRepo.findOne.mockResolvedValue(mockWorkspaceA);

      await expect(service.delete(mockWorkspaceA.id, userB.id)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });
});
