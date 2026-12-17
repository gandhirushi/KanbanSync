import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import * as crypto from 'crypto';
import {
  WorkspaceInvitationsService,
  INVITATION_EXPIRY_DAYS,
} from './workspace-invitations.service';
import { WorkspaceInvitationEntity } from './entities/workspace-invitation.entity';
import { WorkspaceEntity } from './entities/workspace.entity';
import { WorkspaceMemberEntity } from './entities/workspace-member.entity';
import { UserEntity } from '../users/entities/user.entity';
import { MailService } from '../mail/mail.service';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import { NotificationsService } from '../notifications/notifications.service';
import { BoardGateway } from '../websocket/board.gateway';
import { WorkspaceRole } from '../shared/enums/workspace-role.enum';
import { WorkspaceInvitationStatus } from '../shared/enums/workspace-invitation-status.enum';

describe('WorkspaceInvitationsService (Unit Tests)', () => {
  let service: WorkspaceInvitationsService;
  let invitationRepo: any;
  let workspaceRepo: any;
  let memberRepo: any;
  let userRepo: any;
  let mailService: any;
  let dataSource: any;
  let activityLogsService: any;
  let notificationsService: any;
  let boardGateway: any;

  const ownerUser = {
    id: 'owner-uuid',
    name: 'Rushi',
    email: 'rushi@kanbansync.dev',
    avatarUrl: null,
  } as UserEntity;

  const adminUser = {
    id: 'admin-uuid',
    name: 'Alex',
    email: 'alex@kanbansync.dev',
    avatarUrl: null,
  } as UserEntity;

  const memberUser = {
    id: 'member-uuid',
    name: 'Sam',
    email: 'sam@kanbansync.dev',
    avatarUrl: null,
  } as UserEntity;

  const kathanUser = {
    id: 'kathan-uuid',
    name: 'Kathan',
    email: 'kathan@company.com',
    avatarUrl: null,
  } as UserEntity;

  const workspace = {
    id: 'ws-uuid',
    name: 'KanbanSync Development',
    slug: 'kanbansync-development',
    ownerId: ownerUser.id,
  } as WorkspaceEntity;

  const hashToken = (token: string) =>
    crypto.createHash('sha256').update(token.trim()).digest('hex');

  beforeEach(async () => {
    const createQbMock = (result: any = null) => ({
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({ affected: 0 }),
      getOne: jest.fn().mockResolvedValue(result),
    });

    invitationRepo = {
      create: jest.fn((data) => ({ id: 'inv-uuid', createdAt: new Date(), updatedAt: new Date(), ...data })),
      save: jest.fn(async (entity) => ({ ...entity, createdAt: entity.createdAt || new Date(), updatedAt: new Date() })),
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      createQueryBuilder: jest.fn(() => createQbMock(null)),
    };

    workspaceRepo = {
      findOne: jest.fn().mockResolvedValue(workspace),
    };

    memberRepo = {
      findOne: jest.fn(),
    };

    userRepo = {
      findOne: jest.fn(),
      createQueryBuilder: jest.fn(() => createQbMock(null)),
    };

    mailService = {
      sendEmail: jest.fn().mockResolvedValue({
        sent: true,
        recipientCount: 1,
        simulated: false,
      }),
    };

    activityLogsService = {
      create: jest.fn().mockResolvedValue({}),
    };

    notificationsService = {
      create: jest.fn().mockResolvedValue({ id: 'notif-uuid' }),
    };

    boardGateway = {
      broadcastNotification: jest.fn(),
      broadcastWorkspaceMemberAdded: jest.fn(),
    };

    dataSource = {
      transaction: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WorkspaceInvitationsService,
        { provide: DataSource, useValue: dataSource },
        { provide: getRepositoryToken(WorkspaceInvitationEntity), useValue: invitationRepo },
        { provide: getRepositoryToken(WorkspaceEntity), useValue: workspaceRepo },
        { provide: getRepositoryToken(WorkspaceMemberEntity), useValue: memberRepo },
        { provide: getRepositoryToken(UserEntity), useValue: userRepo },
        { provide: MailService, useValue: mailService },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string, defaultVal?: any) =>
              key === 'frontendUrl' ? 'https://app.kanbansync.dev' : defaultVal,
            ),
          },
        },
        { provide: ActivityLogsService, useValue: activityLogsService },
        { provide: NotificationsService, useValue: notificationsService },
        { provide: BoardGateway, useValue: boardGateway },
      ],
    }).compile();

    service = module.get<WorkspaceInvitationsService>(WorkspaceInvitationsService);
  });

  describe('createInvitation', () => {
    it('invites a completely new user, hashes token with SHA-256, sets 7-day expiry, and sends email', async () => {
      memberRepo.findOne
        .mockResolvedValueOnce({ workspaceId: workspace.id, userId: ownerUser.id, role: WorkspaceRole.OWNER });
      userRepo.findOne.mockResolvedValueOnce(ownerUser);

      const res = await service.createInvitation(workspace.id, ownerUser.id, {
        email: '  Kathan@Company.com ',
        role: WorkspaceRole.MEMBER,
        personalMessage: 'Welcome aboard!',
      });

      expect(res.emailSent).toBe(true);
      expect(res.invitation.invitedEmail).toBe('kathan@company.com');
      expect(res.invitation.role).toBe(WorkspaceRole.MEMBER);
      expect(res.invitation.status).toBe(WorkspaceInvitationStatus.PENDING);
      expect((res.invitation as any).tokenHash).toBeUndefined();

      // Saved entity has SHA-256 hash (64 hex chars) and ~7 day expiration
      const savedEntity = invitationRepo.save.mock.calls[0][0];
      expect(savedEntity.tokenHash).toMatch(/^[a-f0-9]{64}$/);
      const diffDays =
        (savedEntity.expiresAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24);
      expect(diffDays).toBeGreaterThan(INVITATION_EXPIRY_DAYS - 0.1);
      expect(diffDays).toBeLessThanOrEqual(INVITATION_EXPIRY_DAYS + 0.1);

      // Email contains raw accept URL whose token hashes to savedEntity.tokenHash
      const mailArgs = mailService.sendEmail.mock.calls[0][0];
      expect(mailArgs.to).toBe('kathan@company.com');
      expect(mailArgs.subject).toBe('Rushi invited you to join KanbanSync Development');
      expect(mailArgs.html).toContain('Accept Invitation');
      const tokenMatch = mailArgs.text.match(/token=([a-f0-9]+)/);
      expect(tokenMatch).toBeTruthy();
      expect(hashToken(tokenMatch![1])).toBe(savedEntity.tokenHash);
    });

    it('personalizes greeting when inviting an already registered non-member user', async () => {
      memberRepo.findOne
        .mockResolvedValueOnce({ workspaceId: workspace.id, userId: ownerUser.id, role: WorkspaceRole.OWNER })
        .mockResolvedValueOnce(null); // kathan not a workspace member yet
      userRepo.createQueryBuilder.mockReturnValueOnce({
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(kathanUser),
      });
      userRepo.findOne.mockResolvedValueOnce(ownerUser);

      await service.createInvitation(workspace.id, ownerUser.id, {
        email: kathanUser.email,
        role: WorkspaceRole.VIEWER,
      });

      const mailArgs = mailService.sendEmail.mock.calls[0][0];
      expect(mailArgs.html).toContain('Kathan');
      expect(mailArgs.html).toContain('Viewer');
    });

    it('rejects inviting an existing workspace member or owner', async () => {
      memberRepo.findOne
        .mockResolvedValueOnce({ workspaceId: workspace.id, userId: ownerUser.id, role: WorkspaceRole.OWNER })
        .mockResolvedValueOnce({ workspaceId: workspace.id, userId: memberUser.id, role: WorkspaceRole.MEMBER });
      userRepo.createQueryBuilder.mockReturnValueOnce({
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(memberUser),
      });

      await expect(
        service.createInvitation(workspace.id, ownerUser.id, {
          email: memberUser.email,
          role: WorkspaceRole.MEMBER,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('prevents duplicate active pending invitations to the same email', async () => {
      memberRepo.findOne.mockResolvedValueOnce({
        workspaceId: workspace.id,
        userId: ownerUser.id,
        role: WorkspaceRole.OWNER,
      });
      invitationRepo.createQueryBuilder
        .mockReturnValueOnce({
          update: jest.fn().mockReturnThis(),
          set: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          execute: jest.fn().mockResolvedValue({ affected: 0 }),
        })
        .mockReturnValueOnce({
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue({ id: 'existing-pending-id' }),
        });

      await expect(
        service.createInvitation(workspace.id, ownerUser.id, {
          email: 'kathan@company.com',
          role: WorkspaceRole.MEMBER,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('forbids non-owner/non-admin users from sending invitations', async () => {
      memberRepo.findOne.mockResolvedValueOnce({
        workspaceId: workspace.id,
        userId: memberUser.id,
        role: WorkspaceRole.MEMBER,
      });

      await expect(
        service.createInvitation(workspace.id, memberUser.id, {
          email: 'kathan@company.com',
          role: WorkspaceRole.MEMBER,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('forbids workspace Admins from assigning the Admin role (Owner only)', async () => {
      memberRepo.findOne.mockResolvedValueOnce({
        workspaceId: workspace.id,
        userId: adminUser.id,
        role: WorkspaceRole.ADMIN,
      });

      await expect(
        service.createInvitation(workspace.id, adminUser.id, {
          email: 'kathan@company.com',
          role: WorkspaceRole.ADMIN,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('allows workspace Owner to invite with Admin role', async () => {
      memberRepo.findOne.mockResolvedValueOnce({
        workspaceId: workspace.id,
        userId: ownerUser.id,
        role: WorkspaceRole.OWNER,
      });
      userRepo.findOne.mockResolvedValueOnce(ownerUser);

      const res = await service.createInvitation(workspace.id, ownerUser.id, {
        email: 'lead@company.com',
        role: WorkspaceRole.ADMIN,
      });

      expect(res.invitation.role).toBe(WorkspaceRole.ADMIN);
    });

    it('cleans up saved invitation if SMTP delivery fails', async () => {
      memberRepo.findOne.mockResolvedValueOnce({
        workspaceId: workspace.id,
        userId: ownerUser.id,
        role: WorkspaceRole.OWNER,
      });
      userRepo.findOne.mockResolvedValueOnce(ownerUser);
      mailService.sendEmail.mockResolvedValueOnce({
        sent: false,
        recipientCount: 1,
        simulated: false,
        error: 'SMTP connection refused',
      });

      await expect(
        service.createInvitation(workspace.id, ownerUser.id, {
          email: 'kathan@company.com',
          role: WorkspaceRole.MEMBER,
        }),
      ).rejects.toThrow(ServiceUnavailableException);

      expect(invitationRepo.delete).toHaveBeenCalledWith({ id: 'inv-uuid' });
    });
  });

  describe('acceptInvitation', () => {
    const rawToken = 'a'.repeat(64);
    const tokenHashValue = hashToken(rawToken);

    const mockTxWithInvitation = (
      inv: Partial<WorkspaceInvitationEntity> | null,
      authUser: UserEntity | null,
      existingMember: WorkspaceMemberEntity | null = null,
    ) => {
      const manager = {
        createQueryBuilder: jest.fn(() => ({
          setLock: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getOne: jest.fn().mockResolvedValue(inv),
        })),
        findOne: jest.fn(async (entity: any) => {
          if (entity === WorkspaceEntity) return workspace;
          if (entity === UserEntity) return authUser;
          if (entity === WorkspaceMemberEntity) return existingMember;
          return null;
        }),
        create: jest.fn((_entity: any, data: any) => ({ id: 'new-mem-uuid', ...data })),
        save: jest.fn(async (_entity: any, data: any) => data),
      };
      dataSource.transaction.mockImplementation(async (cb: any) => cb(manager));
      return manager;
    };

    it('adds user to workspace with assigned role and marks invitation ACCEPTED', async () => {
      const inv: Partial<WorkspaceInvitationEntity> = {
        id: 'inv-1',
        workspaceId: workspace.id,
        invitedByUserId: ownerUser.id,
        invitedEmail: 'kathan@company.com',
        role: WorkspaceRole.ADMIN,
        tokenHash: tokenHashValue,
        status: WorkspaceInvitationStatus.PENDING,
        expiresAt: new Date(Date.now() + 86400000),
      };

      const manager = mockTxWithInvitation(inv, kathanUser, null);

      const res = await service.acceptInvitation(rawToken, kathanUser.id);

      expect(res.alreadyMember).toBe(false);
      expect(res.role).toBe(WorkspaceRole.ADMIN);
      expect(res.workspace.slug).toBe(workspace.slug);
      expect(manager.create).toHaveBeenCalledWith(WorkspaceMemberEntity, {
        workspaceId: workspace.id,
        userId: kathanUser.id,
        role: WorkspaceRole.ADMIN,
      });
      expect(inv.status).toBe(WorkspaceInvitationStatus.ACCEPTED);
      expect(inv.acceptedByUserId).toBe(kathanUser.id);
      expect(boardGateway.broadcastWorkspaceMemberAdded).toHaveBeenCalled();
    });

    it('handles already-member users gracefully without creating duplicate membership', async () => {
      const inv: Partial<WorkspaceInvitationEntity> = {
        id: 'inv-2',
        workspaceId: workspace.id,
        invitedByUserId: ownerUser.id,
        invitedEmail: 'kathan@company.com',
        role: WorkspaceRole.MEMBER,
        tokenHash: tokenHashValue,
        status: WorkspaceInvitationStatus.PENDING,
        expiresAt: new Date(Date.now() + 86400000),
      };
      const existingMem = {
        id: 'existing-mem',
        workspaceId: workspace.id,
        userId: kathanUser.id,
        role: WorkspaceRole.MEMBER,
      } as WorkspaceMemberEntity;

      const manager = mockTxWithInvitation(inv, kathanUser, existingMem);

      const res = await service.acceptInvitation(rawToken, kathanUser.id);

      expect(res.alreadyMember).toBe(true);
      expect(manager.create).not.toHaveBeenCalled();
      expect(inv.status).toBe(WorkspaceInvitationStatus.ACCEPTED);
    });

    it('rejects expired invitation and updates status to EXPIRED', async () => {
      const inv: Partial<WorkspaceInvitationEntity> = {
        id: 'inv-expired',
        workspaceId: workspace.id,
        invitedEmail: 'kathan@company.com',
        role: WorkspaceRole.MEMBER,
        tokenHash: tokenHashValue,
        status: WorkspaceInvitationStatus.PENDING,
        expiresAt: new Date(Date.now() - 1000),
      };
      mockTxWithInvitation(inv, kathanUser);

      await expect(
        service.acceptInvitation(rawToken, kathanUser.id),
      ).rejects.toThrow(BadRequestException);
      expect(invitationRepo.update).toHaveBeenCalledWith(
        { id: 'inv-expired', status: WorkspaceInvitationStatus.PENDING },
        { status: WorkspaceInvitationStatus.EXPIRED },
      );
    });

    it('rejects already accepted invitation', async () => {
      const inv: Partial<WorkspaceInvitationEntity> = {
        id: 'inv-accepted',
        workspaceId: workspace.id,
        invitedEmail: 'kathan@company.com',
        role: WorkspaceRole.MEMBER,
        tokenHash: tokenHashValue,
        status: WorkspaceInvitationStatus.ACCEPTED,
        expiresAt: new Date(Date.now() + 86400000),
      };
      mockTxWithInvitation(inv, kathanUser);

      await expect(
        service.acceptInvitation(rawToken, kathanUser.id),
      ).rejects.toThrow(ConflictException);
    });

    it('rejects revoked invitation', async () => {
      const inv: Partial<WorkspaceInvitationEntity> = {
        id: 'inv-revoked',
        workspaceId: workspace.id,
        invitedEmail: 'kathan@company.com',
        role: WorkspaceRole.MEMBER,
        tokenHash: tokenHashValue,
        status: WorkspaceInvitationStatus.REVOKED,
        expiresAt: new Date(Date.now() + 86400000),
      };
      mockTxWithInvitation(inv, kathanUser);

      await expect(
        service.acceptInvitation(rawToken, kathanUser.id),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects acceptance when authenticated user email does not match invited email', async () => {
      const inv: Partial<WorkspaceInvitationEntity> = {
        id: 'inv-mismatch',
        workspaceId: workspace.id,
        invitedEmail: 'kathan@company.com',
        role: WorkspaceRole.MEMBER,
        tokenHash: tokenHashValue,
        status: WorkspaceInvitationStatus.PENDING,
        expiresAt: new Date(Date.now() + 86400000),
      };
      mockTxWithInvitation(inv, memberUser);

      await expect(
        service.acceptInvitation(rawToken, memberUser.id),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects unknown invitation token', async () => {
      mockTxWithInvitation(null, kathanUser);

      await expect(
        service.acceptInvitation(rawToken, kathanUser.id),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('resendInvitation & revokeInvitation', () => {
    it('rotates token hash and resets 7-day expiry when resending a pending invitation', async () => {
      const oldHash = '0'.repeat(64);
      const pendingInv = {
        id: 'inv-resend',
        workspaceId: workspace.id,
        invitedByUserId: ownerUser.id,
        invitedEmail: 'kathan@company.com',
        role: WorkspaceRole.MEMBER,
        tokenHash: oldHash,
        status: WorkspaceInvitationStatus.PENDING,
        expiresAt: new Date(Date.now() + 10000),
        workspace,
      } as WorkspaceInvitationEntity;

      invitationRepo.findOne.mockResolvedValueOnce(pendingInv);
      memberRepo.findOne.mockResolvedValueOnce({
        workspaceId: workspace.id,
        userId: ownerUser.id,
        role: WorkspaceRole.OWNER,
      });
      userRepo.findOne.mockResolvedValueOnce(ownerUser);

      const res = await service.resendInvitation(
        workspace.id,
        pendingInv.id,
        ownerUser.id,
      );

      expect(res.emailSent).toBe(true);
      expect(pendingInv.tokenHash).not.toBe(oldHash);
      expect(pendingInv.status).toBe(WorkspaceInvitationStatus.PENDING);
      expect(mailService.sendEmail).toHaveBeenCalledTimes(1);
    });

    it('revokes a pending invitation and blocks revoking already-accepted invitations', async () => {
      const pendingInv = {
        id: 'inv-revoke',
        workspaceId: workspace.id,
        invitedByUserId: ownerUser.id,
        invitedEmail: 'kathan@company.com',
        role: WorkspaceRole.MEMBER,
        status: WorkspaceInvitationStatus.PENDING,
        expiresAt: new Date(Date.now() + 86400000),
      } as WorkspaceInvitationEntity;

      memberRepo.findOne.mockResolvedValue({
        workspaceId: workspace.id,
        userId: ownerUser.id,
        role: WorkspaceRole.OWNER,
      });
      invitationRepo.findOne.mockResolvedValueOnce(pendingInv);

      const revoked = await service.revokeInvitation(
        workspace.id,
        pendingInv.id,
        ownerUser.id,
      );
      expect(revoked.status).toBe(WorkspaceInvitationStatus.REVOKED);
      expect(revoked.revokedAt).toBeInstanceOf(Date);

      invitationRepo.findOne.mockResolvedValueOnce({
        ...pendingInv,
        status: WorkspaceInvitationStatus.ACCEPTED,
      });
      await expect(
        service.revokeInvitation(workspace.id, pendingInv.id, ownerUser.id),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
