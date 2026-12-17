import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  BadRequestException,
  ServiceUnavailableException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import * as crypto from 'crypto';
import { WorkspaceInvitationEntity } from './entities/workspace-invitation.entity';
import { WorkspaceEntity } from './entities/workspace.entity';
import { WorkspaceMemberEntity } from './entities/workspace-member.entity';
import { UserEntity } from '../users/entities/user.entity';
import { WorkspaceRole } from '../shared/enums/workspace-role.enum';
import { WorkspaceInvitationStatus } from '../shared/enums/workspace-invitation-status.enum';
import { ActivityAction } from '../shared/enums/activity-action.enum';
import { NotificationType } from '../shared/enums/notification-type.enum';
import { CreateWorkspaceInvitationDto } from './dto/create-workspace-invitation.dto';
import { MailService } from '../mail/mail.service';
import {
  buildWorkspaceInvitationSubject,
  buildWorkspaceInvitationEmailHtml,
  buildWorkspaceInvitationEmailText,
} from '../mail/templates/workspace-invitation-email.template';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import { NotificationsService } from '../notifications/notifications.service';
import { BoardGateway } from '../websocket/board.gateway';

export const INVITATION_EXPIRY_DAYS = 7;
const INVITATION_EXPIRY_MS = INVITATION_EXPIRY_DAYS * 24 * 60 * 60 * 1000;

export interface SanitizedWorkspaceInvitation {
  id: string;
  workspaceId: string;
  invitedByUserId: string;
  invitedEmail: string;
  role: WorkspaceRole;
  status: WorkspaceInvitationStatus;
  personalMessage: string | null;
  expiresAt: Date;
  acceptedAt: Date | null;
  acceptedByUserId: string | null;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  invitedBy?: {
    id: string;
    name: string;
    email: string;
    avatarUrl: string | null;
  } | null;
  acceptedBy?: {
    id: string;
    name: string;
    email: string;
  } | null;
}

export interface WorkspaceInvitationPreview {
  id: string;
  workspaceId: string;
  workspaceName: string;
  workspaceSlug: string;
  invitedEmail: string;
  role: WorkspaceRole;
  status: WorkspaceInvitationStatus;
  personalMessage: string | null;
  expiresAt: Date;
  isExpired: boolean;
  isValid: boolean;
  inviter: {
    id: string;
    name: string;
    avatarUrl: string | null;
  } | null;
}

@Injectable()
export class WorkspaceInvitationsService {
  private readonly logger = new Logger(WorkspaceInvitationsService.name);

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @InjectRepository(WorkspaceInvitationEntity)
    private readonly invitationRepo: Repository<WorkspaceInvitationEntity>,
    @InjectRepository(WorkspaceEntity)
    private readonly workspaceRepo: Repository<WorkspaceEntity>,
    @InjectRepository(WorkspaceMemberEntity)
    private readonly memberRepo: Repository<WorkspaceMemberEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
    private readonly mailService: MailService,
    private readonly configService: ConfigService,
    private readonly activityLogsService: ActivityLogsService,
    private readonly notificationsService: NotificationsService,
    private readonly boardGateway: BoardGateway,
  ) {}

  private generateTokenPair(): { rawToken: string; tokenHash: string } {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawToken);
    return { rawToken, tokenHash };
  }

  private hashToken(rawToken: string): string {
    return crypto.createHash('sha256').update(rawToken.trim()).digest('hex');
  }

  private resolveAcceptUrl(rawToken: string): string {
    const frontendUrl = this.configService
      .get<string>('frontendUrl', 'http://localhost:3000')
      .replace(/\/+$/, '');
    return `${frontendUrl}/invitations/accept?token=${encodeURIComponent(rawToken)}`;
  }

  private resolveEffectiveStatus(
    invitation: Pick<WorkspaceInvitationEntity, 'status' | 'expiresAt'>,
  ): WorkspaceInvitationStatus {
    if (
      invitation.status === WorkspaceInvitationStatus.PENDING &&
      invitation.expiresAt.getTime() <= Date.now()
    ) {
      return WorkspaceInvitationStatus.EXPIRED;
    }
    return invitation.status;
  }

  private sanitizeInvitation(
    invitation: WorkspaceInvitationEntity,
  ): SanitizedWorkspaceInvitation {
    return {
      id: invitation.id,
      workspaceId: invitation.workspaceId,
      invitedByUserId: invitation.invitedByUserId,
      invitedEmail: invitation.invitedEmail,
      role: invitation.role,
      status: this.resolveEffectiveStatus(invitation),
      personalMessage: invitation.personalMessage ?? null,
      expiresAt: invitation.expiresAt,
      acceptedAt: invitation.acceptedAt ?? null,
      acceptedByUserId: invitation.acceptedByUserId ?? null,
      revokedAt: invitation.revokedAt ?? null,
      createdAt: invitation.createdAt,
      updatedAt: invitation.updatedAt,
      invitedBy: invitation.invitedBy
        ? {
            id: invitation.invitedBy.id,
            name: invitation.invitedBy.name,
            email: invitation.invitedBy.email,
            avatarUrl: invitation.invitedBy.avatarUrl ?? null,
          }
        : null,
      acceptedBy: invitation.acceptedBy
        ? {
            id: invitation.acceptedBy.id,
            name: invitation.acceptedBy.name,
            email: invitation.acceptedBy.email,
          }
        : null,
    };
  }

  private async assertAuthorizedInviter(
    workspaceId: string,
    userId: string,
    targetRole?: WorkspaceRole,
  ): Promise<{ requester: WorkspaceMemberEntity; workspace: WorkspaceEntity }> {
    const requester = await this.memberRepo.findOne({
      where: { workspaceId, userId },
    });

    if (
      !requester ||
      (requester.role !== WorkspaceRole.OWNER &&
        requester.role !== WorkspaceRole.ADMIN)
    ) {
      throw new ForbiddenException(
        'Only workspace owners or admins can manage workspace invitations',
      );
    }

    if (targetRole === WorkspaceRole.OWNER) {
      throw new BadRequestException(
        'Cannot invite a user with the Owner role',
      );
    }

    if (
      targetRole === WorkspaceRole.ADMIN &&
      requester.role !== WorkspaceRole.OWNER
    ) {
      throw new ForbiddenException(
        'Only the workspace owner can assign the Admin role',
      );
    }

    const workspace = await this.workspaceRepo.findOne({
      where: { id: workspaceId },
    });
    if (!workspace) {
      throw new NotFoundException('Workspace not found');
    }

    return { requester, workspace };
  }

  private async findUserByEmailCaseInsensitive(
    email: string,
  ): Promise<UserEntity | null> {
    return this.userRepo
      .createQueryBuilder('user')
      .where('LOWER(user.email) = LOWER(:email)', { email: email.trim() })
      .getOne();
  }

  private async assertNotAlreadyWorkspaceMember(
    workspace: WorkspaceEntity,
    email: string,
  ): Promise<UserEntity | null> {
    const existingUser = await this.findUserByEmailCaseInsensitive(email);
    if (!existingUser) {
      return null;
    }

    if (existingUser.id === workspace.ownerId) {
      throw new ConflictException('This user is already the workspace owner');
    }

    const existingMember = await this.memberRepo.findOne({
      where: { workspaceId: workspace.id, userId: existingUser.id },
    });
    if (existingMember) {
      throw new ConflictException(
        'This user is already a member of this workspace',
      );
    }

    return existingUser;
  }

  private async expireStalePendingInvitations(
    workspaceId: string,
    invitedEmail?: string,
  ): Promise<void> {
    const qb = this.invitationRepo
      .createQueryBuilder()
      .update(WorkspaceInvitationEntity)
      .set({ status: WorkspaceInvitationStatus.EXPIRED })
      .where('workspace_id = :workspaceId', { workspaceId })
      .andWhere('status = :status', {
        status: WorkspaceInvitationStatus.PENDING,
      })
      .andWhere('expires_at <= :now', { now: new Date() });

    if (invitedEmail) {
      qb.andWhere('LOWER(invited_email) = LOWER(:email)', {
        email: invitedEmail,
      });
    }

    await qb.execute();
  }

  /**
   * Create and email a workspace invitation.
   */
  async createInvitation(
    workspaceId: string,
    currentUserId: string,
    dto: CreateWorkspaceInvitationDto,
  ): Promise<{
    invitation: SanitizedWorkspaceInvitation;
    emailSent: boolean;
    simulated: boolean;
  }> {
    const { workspace } = await this.assertAuthorizedInviter(
      workspaceId,
      currentUserId,
      dto.role,
    );

    const normalizedEmail = dto.email.trim().toLowerCase();
    const existingUser = await this.assertNotAlreadyWorkspaceMember(
      workspace,
      normalizedEmail,
    );

    // Expire any stale pending invitations first so unique PENDING constraint remains clean
    await this.expireStalePendingInvitations(workspaceId, normalizedEmail);

    const activePending = await this.invitationRepo
      .createQueryBuilder('inv')
      .where('inv.workspaceId = :workspaceId', { workspaceId })
      .andWhere('LOWER(inv.invitedEmail) = LOWER(:email)', {
        email: normalizedEmail,
      })
      .andWhere('inv.status = :status', {
        status: WorkspaceInvitationStatus.PENDING,
      })
      .getOne();

    if (activePending) {
      throw new ConflictException(
        'An active pending invitation already exists for this email address',
      );
    }

    const inviter = await this.userRepo.findOne({
      where: { id: currentUserId },
    });
    if (!inviter) {
      throw new NotFoundException('Inviter account not found');
    }

    const { rawToken, tokenHash } = this.generateTokenPair();
    const expiresAt = new Date(Date.now() + INVITATION_EXPIRY_MS);

    const entity = this.invitationRepo.create({
      workspaceId,
      invitedByUserId: currentUserId,
      invitedEmail: normalizedEmail,
      role: dto.role,
      tokenHash,
      status: WorkspaceInvitationStatus.PENDING,
      personalMessage: dto.personalMessage?.trim() || null,
      expiresAt,
    });

    const saved = await this.invitationRepo.save(entity);
    saved.invitedBy = inviter;

    const acceptUrl = this.resolveAcceptUrl(rawToken);
    const subject = buildWorkspaceInvitationSubject(
      inviter.name,
      workspace.name,
    );
    const emailParams = {
      inviterName: inviter.name,
      recipientName: existingUser?.name ?? null,
      invitedEmail: normalizedEmail,
      workspaceName: workspace.name,
      role: dto.role,
      acceptUrl,
      personalMessage: saved.personalMessage,
      expiresInDays: INVITATION_EXPIRY_DAYS,
    };

    const mailResult = await this.mailService.sendEmail({
      to: normalizedEmail,
      subject,
      html: buildWorkspaceInvitationEmailHtml(emailParams),
      text: buildWorkspaceInvitationEmailText(emailParams),
    });

    if (!mailResult.sent) {
      // Avoid leaving an undelivered active invitation blocking future attempts
      await this.invitationRepo.delete({ id: saved.id });
      throw new ServiceUnavailableException(
        mailResult.error ||
          'Unable to send invitation email. Please check SMTP configuration.',
      );
    }

    this.logger.log(
      `Workspace invitation created (id=${saved.id}, workspaceId=${workspaceId}, role=${dto.role}, simulated=${mailResult.simulated})`,
    );

    return {
      invitation: this.sanitizeInvitation(saved),
      emailSent: mailResult.sent,
      simulated: mailResult.simulated,
    };
  }

  /**
   * List all invitations for a workspace (Owner or Admin).
   */
  async listInvitations(
    workspaceId: string,
    currentUserId: string,
  ): Promise<SanitizedWorkspaceInvitation[]> {
    await this.assertAuthorizedInviter(workspaceId, currentUserId);
    await this.expireStalePendingInvitations(workspaceId);

    const invitations = await this.invitationRepo.find({
      where: { workspaceId },
      relations: ['invitedBy', 'acceptedBy'],
      order: { createdAt: 'DESC' },
    });

    return invitations.map((inv) => this.sanitizeInvitation(inv));
  }

  /**
   * Resend a pending (or expired) invitation with a freshly rotated token and 7-day expiry.
   */
  async resendInvitation(
    workspaceId: string,
    invitationId: string,
    currentUserId: string,
  ): Promise<{
    invitation: SanitizedWorkspaceInvitation;
    emailSent: boolean;
    simulated: boolean;
  }> {
    const existing = await this.invitationRepo.findOne({
      where: { id: invitationId, workspaceId },
      relations: ['workspace'],
    });
    if (!existing) {
      throw new NotFoundException('Invitation not found');
    }

    const { workspace } = await this.assertAuthorizedInviter(
      workspaceId,
      currentUserId,
      existing.role,
    );

    if (existing.status === WorkspaceInvitationStatus.ACCEPTED) {
      throw new BadRequestException(
        'Cannot resend an invitation that has already been accepted',
      );
    }

    if (existing.status === WorkspaceInvitationStatus.REVOKED) {
      throw new BadRequestException(
        'Cannot resend a revoked invitation. Please send a new invitation instead.',
      );
    }

    const existingUser = await this.assertNotAlreadyWorkspaceMember(
      workspace,
      existing.invitedEmail,
    );

    // If resending an expired invitation, verify no newer active pending invite already exists
    const effectiveStatus = this.resolveEffectiveStatus(existing);
    if (effectiveStatus === WorkspaceInvitationStatus.EXPIRED) {
      await this.expireStalePendingInvitations(
        workspaceId,
        existing.invitedEmail,
      );
      const otherPending = await this.invitationRepo
        .createQueryBuilder('inv')
        .where('inv.workspaceId = :workspaceId', { workspaceId })
        .andWhere('LOWER(inv.invitedEmail) = LOWER(:email)', {
          email: existing.invitedEmail,
        })
        .andWhere('inv.status = :status', {
          status: WorkspaceInvitationStatus.PENDING,
        })
        .andWhere('inv.id != :id', { id: existing.id })
        .getOne();

      if (otherPending) {
        throw new ConflictException(
          'An active pending invitation already exists for this email address',
        );
      }
    }

    const inviter = await this.userRepo.findOne({
      where: { id: currentUserId },
    });
    if (!inviter) {
      throw new NotFoundException('Inviter account not found');
    }

    const previousState = {
      tokenHash: existing.tokenHash,
      status: existing.status,
      expiresAt: existing.expiresAt,
      invitedByUserId: existing.invitedByUserId,
    };

    const { rawToken, tokenHash } = this.generateTokenPair();
    existing.tokenHash = tokenHash;
    existing.status = WorkspaceInvitationStatus.PENDING;
    existing.expiresAt = new Date(Date.now() + INVITATION_EXPIRY_MS);
    existing.invitedByUserId = currentUserId;
    existing.invitedBy = inviter;

    const saved = await this.invitationRepo.save(existing);

    const acceptUrl = this.resolveAcceptUrl(rawToken);
    const subject = buildWorkspaceInvitationSubject(
      inviter.name,
      workspace.name,
    );
    const emailParams = {
      inviterName: inviter.name,
      recipientName: existingUser?.name ?? null,
      invitedEmail: saved.invitedEmail,
      workspaceName: workspace.name,
      role: saved.role,
      acceptUrl,
      personalMessage: saved.personalMessage,
      expiresInDays: INVITATION_EXPIRY_DAYS,
    };

    const mailResult = await this.mailService.sendEmail({
      to: saved.invitedEmail,
      subject,
      html: buildWorkspaceInvitationEmailHtml(emailParams),
      text: buildWorkspaceInvitationEmailText(emailParams),
    });

    if (!mailResult.sent) {
      await this.invitationRepo.update(saved.id, previousState);
      throw new ServiceUnavailableException(
        mailResult.error ||
          'Unable to resend invitation email. Please check SMTP configuration.',
      );
    }

    this.logger.log(
      `Workspace invitation resent (id=${saved.id}, workspaceId=${workspaceId}, simulated=${mailResult.simulated})`,
    );

    return {
      invitation: this.sanitizeInvitation(saved),
      emailSent: mailResult.sent,
      simulated: mailResult.simulated,
    };
  }

  /**
   * Revoke a pending workspace invitation.
   */
  async revokeInvitation(
    workspaceId: string,
    invitationId: string,
    currentUserId: string,
  ): Promise<SanitizedWorkspaceInvitation> {
    await this.assertAuthorizedInviter(workspaceId, currentUserId);

    const invitation = await this.invitationRepo.findOne({
      where: { id: invitationId, workspaceId },
      relations: ['invitedBy', 'acceptedBy'],
    });
    if (!invitation) {
      throw new NotFoundException('Invitation not found');
    }

    const effectiveStatus = this.resolveEffectiveStatus(invitation);
    if (effectiveStatus === WorkspaceInvitationStatus.ACCEPTED) {
      throw new BadRequestException(
        'Cannot revoke an invitation that has already been accepted',
      );
    }
    if (effectiveStatus === WorkspaceInvitationStatus.REVOKED) {
      throw new BadRequestException('Invitation is already revoked');
    }
    if (effectiveStatus === WorkspaceInvitationStatus.EXPIRED) {
      if (invitation.status === WorkspaceInvitationStatus.PENDING) {
        invitation.status = WorkspaceInvitationStatus.EXPIRED;
        await this.invitationRepo.save(invitation);
      }
      throw new BadRequestException('Cannot revoke an expired invitation');
    }

    invitation.status = WorkspaceInvitationStatus.REVOKED;
    invitation.revokedAt = new Date();

    const saved = await this.invitationRepo.save(invitation);
    this.logger.log(
      `Workspace invitation revoked (id=${saved.id}, workspaceId=${workspaceId})`,
    );

    return this.sanitizeInvitation(saved);
  }

  /**
   * Public preview of an invitation token so the frontend can guide authentication
   * or show clear error states without exposing sensitive hashes.
   */
  async previewInvitation(
    rawToken: string,
  ): Promise<WorkspaceInvitationPreview> {
    const trimmed = rawToken?.trim();
    if (!trimmed || trimmed.length < 32) {
      throw new BadRequestException('Invalid invitation token');
    }

    const tokenHash = this.hashToken(trimmed);
    const invitation = await this.invitationRepo.findOne({
      where: { tokenHash },
      relations: ['workspace', 'invitedBy'],
    });

    if (!invitation || !invitation.workspace) {
      throw new NotFoundException('Invitation not found or link is invalid');
    }

    const effectiveStatus = this.resolveEffectiveStatus(invitation);
    const isExpired = effectiveStatus === WorkspaceInvitationStatus.EXPIRED;
    const isValid = effectiveStatus === WorkspaceInvitationStatus.PENDING;

    return {
      id: invitation.id,
      workspaceId: invitation.workspaceId,
      workspaceName: invitation.workspace.name,
      workspaceSlug: invitation.workspace.slug,
      invitedEmail: invitation.invitedEmail,
      role: invitation.role,
      status: effectiveStatus,
      personalMessage: invitation.personalMessage ?? null,
      expiresAt: invitation.expiresAt,
      isExpired,
      isValid,
      inviter: invitation.invitedBy
        ? {
            id: invitation.invitedBy.id,
            name: invitation.invitedBy.name,
            avatarUrl: invitation.invitedBy.avatarUrl ?? null,
          }
        : null,
    };
  }

  /**
   * Accept a workspace invitation atomically inside a database transaction.
   */
  async acceptInvitation(
    rawToken: string,
    currentUserId: string,
  ): Promise<{
    workspace: {
      id: string;
      name: string;
      slug: string;
    };
    role: WorkspaceRole;
    alreadyMember: boolean;
    message: string;
  }> {
    const trimmed = rawToken?.trim();
    if (!trimmed || trimmed.length < 32) {
      throw new BadRequestException('Invalid invitation token');
    }

    const tokenHash = this.hashToken(trimmed);

    let expiredInvitationId: string | null = null;

    const txResult = await this.dataSource
      .transaction(async (manager) => {
        const invitation = await manager
          .createQueryBuilder(WorkspaceInvitationEntity, 'inv')
          .setLock('pessimistic_write')
          .where('inv.tokenHash = :tokenHash', { tokenHash })
          .getOne();

        if (!invitation) {
          throw new NotFoundException(
            'Invitation not found or link is invalid',
          );
        }

        if (invitation.status === WorkspaceInvitationStatus.REVOKED) {
          throw new BadRequestException('This invitation has been revoked');
        }

        if (invitation.status === WorkspaceInvitationStatus.ACCEPTED) {
          throw new ConflictException(
            'This invitation has already been accepted',
          );
        }

        if (
          invitation.status === WorkspaceInvitationStatus.EXPIRED ||
          invitation.expiresAt.getTime() <= Date.now()
        ) {
          expiredInvitationId = invitation.id;
          throw new BadRequestException('This invitation has expired');
        }

        const [workspace, user] = await Promise.all([
          manager.findOne(WorkspaceEntity, {
            where: { id: invitation.workspaceId },
          }),
          manager.findOne(UserEntity, {
            where: { id: currentUserId },
          }),
        ]);

        if (!workspace) {
          throw new NotFoundException('Workspace no longer exists');
        }

        if (!user) {
          throw new NotFoundException('Authenticated user account not found');
        }

        if (
          user.email.trim().toLowerCase() !==
          invitation.invitedEmail.trim().toLowerCase()
        ) {
          throw new ForbiddenException(
            'This invitation was sent to a different email address. Please sign in with the invited email account.',
          );
        }

        const existingMember = await manager.findOne(WorkspaceMemberEntity, {
          where: {
            workspaceId: workspace.id,
            userId: user.id,
          },
        });

        const isOwner = workspace.ownerId === user.id;
        const now = new Date();

        if (isOwner || existingMember) {
          invitation.status = WorkspaceInvitationStatus.ACCEPTED;
          invitation.acceptedAt = now;
          invitation.acceptedByUserId = user.id;
          await manager.save(WorkspaceInvitationEntity, invitation);

          return {
            workspace: {
              id: workspace.id,
              name: workspace.name,
              slug: workspace.slug,
            },
            role: existingMember?.role ?? WorkspaceRole.OWNER,
            alreadyMember: true,
            member: existingMember,
            user,
            invitedByUserId: invitation.invitedByUserId,
            invitationId: invitation.id,
            message: 'You are already a member of this workspace.',
          };
        }

        const newMember = manager.create(WorkspaceMemberEntity, {
          workspaceId: workspace.id,
          userId: user.id,
          role: invitation.role,
        });
        const savedMember = await manager.save(
          WorkspaceMemberEntity,
          newMember,
        );
        savedMember.user = user;

        invitation.status = WorkspaceInvitationStatus.ACCEPTED;
        invitation.acceptedAt = now;
        invitation.acceptedByUserId = user.id;
        await manager.save(WorkspaceInvitationEntity, invitation);

        return {
          workspace: {
            id: workspace.id,
            name: workspace.name,
            slug: workspace.slug,
          },
          role: savedMember.role,
          alreadyMember: false,
          member: savedMember,
          user,
          invitedByUserId: invitation.invitedByUserId,
          invitationId: invitation.id,
          message: `You have joined "${workspace.name}" as ${savedMember.role}.`,
        };
      })
      .catch(async (err) => {
        if (expiredInvitationId) {
          await this.invitationRepo
            .update(
              {
                id: expiredInvitationId,
                status: WorkspaceInvitationStatus.PENDING,
              },
              { status: WorkspaceInvitationStatus.EXPIRED },
            )
            .catch(() => {});
        }
        throw err;
      });

    if (!txResult.alreadyMember && txResult.member) {
      try {
        await this.activityLogsService.create({
          workspaceId: txResult.workspace.id,
          userId: txResult.user.id,
          action: ActivityAction.MEMBER_JOINED,
          metadata: {
            addedUserId: txResult.user.id,
            role: txResult.role,
            viaInvitation: true,
            invitationId: txResult.invitationId,
          },
        });

        const notification = await this.notificationsService.create({
          userId: txResult.invitedByUserId,
          actorId: txResult.user.id,
          type: NotificationType.WORKSPACE_INVITATION,
          title: `Invitation accepted for ${txResult.workspace.name}`,
          message: `${txResult.user.name} accepted your invitation and joined "${txResult.workspace.name}" as ${txResult.role}.`,
          link: `/workspaces/${txResult.workspace.slug}`,
        });

        this.boardGateway.broadcastNotification(
          txResult.invitedByUserId,
          notification,
        );
      } catch (_) {}

      this.boardGateway.broadcastWorkspaceMemberAdded(
        txResult.workspace.id,
        txResult.member,
      );
    }

    this.logger.log(
      `Workspace invitation accepted (id=${txResult.invitationId}, workspaceId=${txResult.workspace.id}, alreadyMember=${txResult.alreadyMember})`,
    );

    return {
      workspace: txResult.workspace,
      role: txResult.role,
      alreadyMember: txResult.alreadyMember,
      message: txResult.message,
    };
  }
}
