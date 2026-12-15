import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource, In, ILike, Not } from 'typeorm';
import { WorkspaceEntity } from './entities/workspace.entity';
import { WorkspaceMemberEntity } from './entities/workspace-member.entity';
import { UserEntity } from '../users/entities/user.entity';
import { BoardMemberEntity } from '../boards/entities/board-member.entity';
import { BoardEntity } from '../boards/entities/board.entity';
import { TaskEntity } from '../tasks/entities/task.entity';
import { TaskAssigneeEntity } from '../tasks/entities/task-assignee.entity';
import { WorkspaceRole } from '../shared/enums/workspace-role.enum';
import { ActivityAction } from '../shared/enums/activity-action.enum';
import { NotificationType } from '../shared/enums/notification-type.enum';
import { CreateWorkspaceDto } from './dto/create-workspace.dto';
import { UpdateWorkspaceDto } from './dto/update-workspace.dto';
import { AddWorkspaceMemberDto } from './dto/add-member.dto';
import { TransferOwnershipDto } from './dto/transfer-ownership.dto';
import { BoardGateway } from '../websocket/board.gateway';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  ValidatedLocalRepoResult,
  validateAndInspectLocalRepoPath,
} from './utils/repo-path-validator.util';

@Injectable()
export class WorkspacesService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @InjectRepository(WorkspaceEntity)
    private readonly workspaceRepo: Repository<WorkspaceEntity>,
    @InjectRepository(WorkspaceMemberEntity)
    private readonly memberRepo: Repository<WorkspaceMemberEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
    @InjectRepository(BoardMemberEntity)
    private readonly boardMemberRepo: Repository<BoardMemberEntity>,
    @InjectRepository(BoardEntity)
    private readonly boardRepo: Repository<BoardEntity>,
    private readonly boardGateway: BoardGateway,
    private readonly activityLogsService: ActivityLogsService,
    private readonly notificationsService: NotificationsService,
    @Optional()
    private readonly configService?: ConfigService,
  ) {}

  /**
   * 1. Create a new workspace
   * Atomically assigns the creator as owner and creates OWNER membership in a single transaction.
   */
  async create(userId: string, dto: CreateWorkspaceDto): Promise<WorkspaceEntity> {
    const slug = dto.slug || (await this.generateUniqueSlug(dto.name));

    const existingSlug = await this.workspaceRepo.findOne({ where: { slug } });
    if (existingSlug) {
      throw new ConflictException(`Workspace slug "${slug}" is already in use`);
    }

    // Atomic transaction for workspace and owner member creation
    const createdWorkspace = await this.dataSource.transaction(async (manager) => {
      const workspace = manager.create(WorkspaceEntity, {
        name: dto.name,
        slug,
        description: dto.description || null,
        ownerId: userId,
      });
      const saved = await manager.save(WorkspaceEntity, workspace);

      // Create owner membership
      const member = manager.create(WorkspaceMemberEntity, {
        workspaceId: saved.id,
        userId,
        role: WorkspaceRole.OWNER,
      });
      await manager.save(WorkspaceMemberEntity, member);

      return saved;
    });

    return this.findById(createdWorkspace.id, userId);
  }

  /**
   * 2. List all accessible workspaces for current user
   * Only returns workspaces the user owns or belongs to.
   */
  async findAllForUser(userId: string): Promise<any[]> {
    const memberships = await this.memberRepo.find({
      where: { userId },
      relations: ['workspace', 'workspace.owner', 'workspace.members'],
      order: { joinedAt: 'DESC' },
    });

    return memberships
      .filter((m) => !!m.workspace)
      .map((m) => ({
        ...m.workspace,
        userRole: m.role,
        joinedAt: m.joinedAt,
      }));
  }

  /**
   * 3. Get workspace details by ID
   */
  async findById(workspaceId: string, userId: string): Promise<WorkspaceEntity> {
    const member = await this.getMember(workspaceId, userId);
    if (!member) {
      throw new ForbiddenException('You do not have access to this workspace');
    }

    const workspace = await this.workspaceRepo.findOne({
      where: { id: workspaceId },
      relations: ['members', 'members.user', 'boards', 'owner'],
    });

    if (!workspace) {
      throw new NotFoundException('Workspace not found');
    }

    // Sort members: OWNER first, then ADMIN, MEMBER, VIEWER
    const roleWeight: Record<WorkspaceRole, number> = {
      [WorkspaceRole.OWNER]: 1,
      [WorkspaceRole.ADMIN]: 2,
      [WorkspaceRole.MEMBER]: 3,
      [WorkspaceRole.VIEWER]: 4,
    };
    workspace.members.sort(
      (a, b) => (roleWeight[a.role] || 99) - (roleWeight[b.role] || 99),
    );

    return workspace;
  }

  /**
   * 4. Get workspace details by slug
   */
  async findBySlug(slug: string, userId: string): Promise<WorkspaceEntity> {
    const workspace = await this.workspaceRepo.findOne({
      where: { slug },
      relations: ['members', 'members.user', 'boards', 'owner'],
    });

    if (!workspace) {
      throw new NotFoundException(`Workspace with slug "${slug}" not found`);
    }

    const isMember = workspace.members.some((m) => m.userId === userId);
    if (!isMember) {
      throw new ForbiddenException('You do not have access to this workspace');
    }

    const roleWeight: Record<WorkspaceRole, number> = {
      [WorkspaceRole.OWNER]: 1,
      [WorkspaceRole.ADMIN]: 2,
      [WorkspaceRole.MEMBER]: 3,
      [WorkspaceRole.VIEWER]: 4,
    };
    workspace.members.sort(
      (a, b) => (roleWeight[a.role] || 99) - (roleWeight[b.role] || 99),
    );

    return workspace;
  }

  /**
   * 5. Get all members of a workspace
   */
  async getMembers(workspaceId: string, userId: string): Promise<WorkspaceMemberEntity[]> {
    const isMember = await this.getMember(workspaceId, userId);
    if (!isMember) {
      throw new ForbiddenException('You do not have access to this workspace');
    }

    const members = await this.memberRepo.find({
      where: { workspaceId },
      relations: ['user'],
      order: { joinedAt: 'ASC' },
    });

    const roleWeight: Record<WorkspaceRole, number> = {
      [WorkspaceRole.OWNER]: 1,
      [WorkspaceRole.ADMIN]: 2,
      [WorkspaceRole.MEMBER]: 3,
      [WorkspaceRole.VIEWER]: 4,
    };

    return members.sort(
      (a, b) => (roleWeight[a.role] || 99) - (roleWeight[b.role] || 99),
    );
  }

  /**
   * 6. Search existing registered users who are not yet members of the workspace
   */
  async searchAvailableUsers(
    workspaceId: string,
    currentUserId: string,
    query?: string,
    limit = 20,
  ): Promise<Partial<UserEntity>[]> {
    const requester = await this.getMember(workspaceId, currentUserId);
    if (!requester) {
      throw new ForbiddenException('You do not have access to this workspace');
    }

    // Get all existing member user IDs
    const existingMembers = await this.memberRepo.find({
      where: { workspaceId },
      select: ['userId'],
    });
    const excludedIds = existingMembers.map((m) => m.userId);

    const qb = this.userRepo.createQueryBuilder('user');
    qb.select(['user.id', 'user.name', 'user.email', 'user.avatarUrl', 'user.bio']);

    if (excludedIds.length > 0) {
      qb.where('user.id NOT IN (:...excludedIds)', { excludedIds });
    }

    if (query && query.trim().length > 0) {
      const searchTerm = `%${query.trim()}%`;
      qb.andWhere('(user.name ILIKE :term OR user.email ILIKE :term)', {
        term: searchTerm,
      });
    }

    qb.take(limit);
    return qb.getMany();
  }

  /**
   * 7. Add team members to workspace (supports single or multi-select addition)
   * Prevents adding duplicates or adding the workspace owner as a duplicate member.
   */
  async addMembers(
    workspaceId: string,
    currentUserId: string,
    dto: AddWorkspaceMemberDto,
  ): Promise<{
    added: WorkspaceMemberEntity[];
    skipped: Array<{ identifier: string; reason: string }>;
  }> {
    const requester = await this.getMember(workspaceId, currentUserId);
    if (
      !requester ||
      (requester.role !== WorkspaceRole.OWNER && requester.role !== WorkspaceRole.ADMIN)
    ) {
      throw new ForbiddenException(
        'Only workspace owners or admins can invite or add members',
      );
    }

    const workspace = await this.workspaceRepo.findOne({
      where: { id: workspaceId },
    });
    if (!workspace) {
      throw new NotFoundException('Workspace not found');
    }

    // Collect candidate targets from DTO
    interface CandidateTarget {
      userId?: string;
      email?: string;
      role?: WorkspaceRole;
    }

    const rawCandidates: CandidateTarget[] = [];

    if (dto.userIds && Array.isArray(dto.userIds)) {
      for (const id of dto.userIds) {
        if (id) rawCandidates.push({ userId: id, role: dto.role });
      }
    }

    if (dto.members && Array.isArray(dto.members)) {
      for (const item of dto.members) {
        rawCandidates.push({
          userId: item.userId,
          email: item.email,
          role: item.role || dto.role,
        });
      }
    }

    if (dto.userId) {
      rawCandidates.push({ userId: dto.userId, role: dto.role });
    }

    if (dto.email) {
      rawCandidates.push({ email: dto.email.trim(), role: dto.role });
    }

    if (rawCandidates.length === 0) {
      throw new BadRequestException('Please provide at least one user to add');
    }

    // Existing members to prevent duplicates
    const existingMembers = await this.memberRepo.find({
      where: { workspaceId },
    });
    const existingMemberIds = new Set<string>(existingMembers.map((m) => m.userId));
    existingMemberIds.add(workspace.ownerId);

    const addedMembers: WorkspaceMemberEntity[] = [];
    const skipped: Array<{ identifier: string; reason: string }> = [];

    // Resolve candidates to existing registered users
    const validUsersToAdd: Array<{ user: UserEntity; role: WorkspaceRole }> = [];

    for (const cand of rawCandidates) {
      const identifier = cand.userId || cand.email || 'unknown';
      let user: UserEntity | null = null;

      if (cand.userId) {
        user = await this.userRepo.findOne({ where: { id: cand.userId } });
      } else if (cand.email) {
        user = await this.userRepo.findOne({
          where: { email: cand.email.toLowerCase() },
        });
      }

      if (!user) {
        skipped.push({
          identifier,
          reason: 'User not found in registered accounts',
        });
        continue;
      }

      // Check if user is already owner
      if (user.id === workspace.ownerId) {
        skipped.push({
          identifier: user.email,
          reason: 'User is already the workspace owner',
        });
        continue;
      }

      // Check if user is already a member
      if (existingMemberIds.has(user.id)) {
        skipped.push({
          identifier: user.email,
          reason: 'User is already a member of this workspace',
        });
        continue;
      }

      // Mark as seen to prevent duplicates within the same batch request
      existingMemberIds.add(user.id);
      validUsersToAdd.push({
        user,
        role: cand.role || WorkspaceRole.MEMBER,
      });
    }

    // If single candidate was provided and was skipped, throw descriptive error
    if (rawCandidates.length === 1 && validUsersToAdd.length === 0 && skipped.length > 0) {
      const firstSkipped = skipped[0];
      if (firstSkipped.reason.includes('not found')) {
        throw new NotFoundException(firstSkipped.reason);
      }
      throw new ConflictException(firstSkipped.reason);
    }

    // Save in transaction
    if (validUsersToAdd.length > 0) {
      await this.dataSource.transaction(async (manager) => {
        for (const item of validUsersToAdd) {
          const newMember = manager.create(WorkspaceMemberEntity, {
            workspaceId,
            userId: item.user.id,
            role: item.role,
          });
          const savedMember = await manager.save(WorkspaceMemberEntity, newMember);
          savedMember.user = item.user;
          addedMembers.push(savedMember);
        }
      });

      // Post-transaction notifications and WebSocket broadcast
      for (const member of addedMembers) {
        try {
          await this.activityLogsService.create({
            workspaceId,
            userId: currentUserId,
            action: ActivityAction.MEMBER_JOINED,
            metadata: {
              addedUserId: member.userId,
              role: member.role,
            },
          });

          const notification = await this.notificationsService.create({
            userId: member.userId,
            actorId: currentUserId,
            type: NotificationType.WORKSPACE_INVITATION,
            title: `Added to ${workspace.name}`,
            message: `You were added to "${workspace.name}" as ${member.role}.`,
            link: `/workspaces/${workspace.slug}`,
          });

          this.boardGateway.broadcastNotification(member.userId, notification);
        } catch (_) {}

        this.boardGateway.broadcastWorkspaceMemberAdded(workspaceId, member);
      }
    }

    return { added: addedMembers, skipped };
  }

  /**
   * 8. Update member role (Only workspace owner can change member roles)
   */
  async updateMemberRole(
    workspaceId: string,
    targetUserId: string,
    newRole: WorkspaceRole,
    currentUserId: string,
  ): Promise<WorkspaceMemberEntity> {
    const requester = await this.getMember(workspaceId, currentUserId);
    if (!requester || requester.role !== WorkspaceRole.OWNER) {
      throw new ForbiddenException('Only the workspace owner can manage member roles');
    }

    const workspace = await this.workspaceRepo.findOne({ where: { id: workspaceId } });
    if (!workspace) {
      throw new NotFoundException('Workspace not found');
    }

    const targetMember = await this.memberRepo.findOne({
      where: { workspaceId, userId: targetUserId },
      relations: ['user'],
    });
    if (!targetMember) {
      throw new NotFoundException('Member not found in workspace');
    }

    // Owner protection
    if (workspace.ownerId === targetUserId && newRole !== WorkspaceRole.OWNER) {
      throw new BadRequestException(
        'Cannot demote the workspace owner. Transfer ownership to another member instead.',
      );
    }

    // If making someone OWNER, delegate to transfer ownership flow
    if (newRole === WorkspaceRole.OWNER && targetUserId !== workspace.ownerId) {
      await this.transferOwnership(workspaceId, currentUserId, {
        newOwnerId: targetUserId,
      });
      const updated = await this.memberRepo.findOne({
        where: { workspaceId, userId: targetUserId },
        relations: ['user'],
      });
      return updated!;
    }

    targetMember.role = newRole;
    const saved = await this.memberRepo.save(targetMember);

    try {
      await this.activityLogsService.create({
        workspaceId,
        userId: currentUserId,
        action: ActivityAction.MEMBER_ROLE_UPDATED,
        metadata: {
          targetUserId,
          newRole,
        },
      });

      const notification = await this.notificationsService.create({
        userId: targetUserId,
        actorId: currentUserId,
        type: NotificationType.WORKSPACE_ROLE_UPDATED,
        title: `Role updated in ${workspace.name}`,
        message: `Your role was updated to ${newRole} in "${workspace.name}".`,
        link: `/workspaces/${workspace.slug}`,
      });
      this.boardGateway.broadcastNotification(targetUserId, notification);
    } catch (_) {}

    this.boardGateway.broadcastWorkspaceMemberUpdated(workspaceId, saved);
    return saved;
  }

  /**
   * 9. Remove a member from the workspace
   * Enforces that workspace owner cannot be removed.
   * Admin can remove members, Member cannot remove others.
   */
  async removeMember(
    workspaceId: string,
    targetUserId: string,
    currentUserId: string,
  ): Promise<void> {
    const workspace = await this.workspaceRepo.findOne({ where: { id: workspaceId } });
    if (!workspace) {
      throw new NotFoundException('Workspace not found');
    }

    const requester = await this.getMember(workspaceId, currentUserId);
    if (!requester) {
      throw new ForbiddenException('Access denied');
    }

    const targetMember = await this.memberRepo.findOne({
      where: { workspaceId, userId: targetUserId },
      relations: ['user'],
    });
    if (!targetMember) {
      throw new NotFoundException('Member not found in workspace');
    }

    // Cannot remove the workspace owner
    if (workspace.ownerId === targetUserId || targetMember.role === WorkspaceRole.OWNER) {
      throw new BadRequestException(
        'Cannot remove the workspace owner. Workspace must have an active owner.',
      );
    }

    const isSelf = targetUserId === currentUserId;
    const isOwner = requester.role === WorkspaceRole.OWNER;
    const isAdmin = requester.role === WorkspaceRole.ADMIN;

    // Permissions logic:
    // 1. Regular members can only remove themselves (leave)
    if (!isSelf && !isOwner && !isAdmin) {
      throw new ForbiddenException('Workspace members cannot remove other members');
    }

    // 2. Admins cannot remove other Admins (only Owner can)
    if (!isSelf && isAdmin && !isOwner && targetMember.role === WorkspaceRole.ADMIN) {
      throw new ForbiddenException('Admins cannot remove other admins. Only the owner can.');
    }

    // Perform removal
    await this.dataSource.transaction(async (manager) => {
      // Clean up board memberships for this user in boards of this workspace
      const workspaceBoards = await manager.find(BoardEntity, {
        where: { workspaceId },
        select: ['id'],
      });
      if (workspaceBoards.length > 0) {
        const boardIds = workspaceBoards.map((b) => b.id);
        await manager.delete(BoardMemberEntity, {
          userId: targetUserId,
          boardId: In(boardIds),
        });

        const workspaceTasks = await manager.find(TaskEntity, {
          where: { boardId: In(boardIds) },
          select: ['id'],
        });
        if (workspaceTasks.length > 0) {
          const taskIds = workspaceTasks.map((t) => t.id);
          await manager.delete(TaskAssigneeEntity, {
            userId: targetUserId,
            taskId: In(taskIds),
          });
        }
      }

      await manager.remove(WorkspaceMemberEntity, targetMember);
    });

    try {
      await this.activityLogsService.create({
        workspaceId,
        userId: currentUserId,
        action: ActivityAction.MEMBER_REMOVED,
        metadata: {
          removedUserId: targetUserId,
          removedBy: currentUserId,
        },
      });

      if (!isSelf) {
        const notification = await this.notificationsService.create({
          userId: targetUserId,
          actorId: currentUserId,
          type: NotificationType.BOARD_INVITATION,
          title: `Removed from ${workspace.name}`,
          message: `You were removed from workspace "${workspace.name}".`,
        });
        this.boardGateway.broadcastNotification(targetUserId, notification);
      }
    } catch (_) {}

    this.boardGateway.broadcastWorkspaceMemberRemoved(workspaceId, targetUserId);
  }

  /**
   * 10. Transfer workspace ownership
   * Only the current owner can transfer ownership to another existing member.
   */
  async transferOwnership(
    workspaceId: string,
    currentUserId: string,
    dto: TransferOwnershipDto,
  ): Promise<WorkspaceEntity> {
    const workspace = await this.workspaceRepo.findOne({
      where: { id: workspaceId },
      relations: ['owner'],
    });
    if (!workspace) {
      throw new NotFoundException('Workspace not found');
    }

    if (workspace.ownerId !== currentUserId) {
      throw new ForbiddenException('Only the current workspace owner can transfer ownership');
    }

    if (dto.newOwnerId === currentUserId) {
      throw new BadRequestException('User is already the workspace owner');
    }

    const targetUser = await this.userRepo.findOne({
      where: { id: dto.newOwnerId },
    });
    if (!targetUser) {
      throw new NotFoundException('Target user not found');
    }

    await this.dataSource.transaction(async (manager) => {
      // 1. Update workspace ownerId
      workspace.ownerId = targetUser.id;
      await manager.save(WorkspaceEntity, workspace);

      // 2. Promote target to OWNER
      let targetMember = await manager.findOne(WorkspaceMemberEntity, {
        where: { workspaceId, userId: targetUser.id },
      });
      if (targetMember) {
        targetMember.role = WorkspaceRole.OWNER;
        await manager.save(WorkspaceMemberEntity, targetMember);
      } else {
        targetMember = manager.create(WorkspaceMemberEntity, {
          workspaceId,
          userId: targetUser.id,
          role: WorkspaceRole.OWNER,
        });
        await manager.save(WorkspaceMemberEntity, targetMember);
      }

      // 3. Demote former owner to ADMIN
      const prevOwnerMember = await manager.findOne(WorkspaceMemberEntity, {
        where: { workspaceId, userId: currentUserId },
      });
      if (prevOwnerMember) {
        prevOwnerMember.role = WorkspaceRole.ADMIN;
        await manager.save(WorkspaceMemberEntity, prevOwnerMember);
      }
    });

    try {
      await this.activityLogsService.create({
        workspaceId,
        userId: currentUserId,
        action: ActivityAction.OWNERSHIP_TRANSFERRED,
        metadata: {
          previousOwnerId: currentUserId,
          newOwnerId: targetUser.id,
        },
      });

      const notification = await this.notificationsService.create({
        userId: targetUser.id,
        actorId: currentUserId,
        type: NotificationType.WORKSPACE_ROLE_UPDATED,
        title: `Ownership transferred`,
        message: `You are now the owner of "${workspace.name}".`,
        link: `/workspaces/${workspace.slug}`,
      });
      this.boardGateway.broadcastNotification(targetUser.id, notification);
    } catch (_) {}

    const updatedWorkspace = await this.findById(workspaceId, currentUserId);
    this.boardGateway.broadcastWorkspaceUpdated(workspaceId, updatedWorkspace);

    return updatedWorkspace;
  }

  /**
   * 11. Update workspace metadata (Owner or Admin)
   */
  async update(
    workspaceId: string,
    userId: string,
    dto: UpdateWorkspaceDto,
  ): Promise<WorkspaceEntity> {
    const member = await this.getMember(workspaceId, userId);
    if (
      !member ||
      (member.role !== WorkspaceRole.OWNER && member.role !== WorkspaceRole.ADMIN)
    ) {
      throw new ForbiddenException(
        'Only workspace owners or admins can modify workspace details',
      );
    }

    const workspace = await this.workspaceRepo.findOne({ where: { id: workspaceId } });
    if (!workspace) {
      throw new NotFoundException('Workspace not found');
    }

    if (dto.name !== undefined) workspace.name = dto.name;
    if (dto.description !== undefined) workspace.description = dto.description || null;
    if (dto.repositoryConfig !== undefined) {
      if (dto.repositoryConfig === null || !dto.repositoryConfig.localPath?.trim()) {
        workspace.repositoryConfig = null;
      } else {
        const validated = await this.validateWorkspaceRepoPath(
          dto.repositoryConfig.localPath,
        );
        workspace.repositoryConfig = {
          localPath: validated.resolvedPath,
          label: dto.repositoryConfig.label?.trim() || null,
          branch:
            dto.repositoryConfig.branch?.trim() || validated.branch || null,
          updatedAt: new Date().toISOString(),
          updatedBy: userId,
        };
      }
    }

    const saved = await this.workspaceRepo.save(workspace);
    const refreshed = await this.findById(workspaceId, userId);

    try {
      await this.activityLogsService.create({
        workspaceId,
        userId,
        action: ActivityAction.WORKSPACE_UPDATED,
        metadata: dto,
      });
    } catch (_) {}

    this.boardGateway.broadcastWorkspaceUpdated(workspaceId, refreshed);
    return refreshed;
  }

  /**
   * 11b. Verify a local codebase path for a workspace (Owner or Admin)
   */
  async verifyLocalRepository(
    workspaceId: string,
    userId: string,
    localPath: string,
  ): Promise<ValidatedLocalRepoResult> {
    const member = await this.getMember(workspaceId, userId);
    if (
      !member ||
      (member.role !== WorkspaceRole.OWNER && member.role !== WorkspaceRole.ADMIN)
    ) {
      throw new ForbiddenException(
        'Only workspace owners or admins can configure workspace repository settings',
      );
    }

    const workspace = await this.workspaceRepo.findOne({
      where: { id: workspaceId },
    });
    if (!workspace) {
      throw new NotFoundException('Workspace not found');
    }

    return this.validateWorkspaceRepoPath(localPath);
  }

  private async validateWorkspaceRepoPath(
    localPath: string,
  ): Promise<ValidatedLocalRepoResult> {
    const allowedRoots = this.configService?.get<string[]>(
      'codebase.allowedRoots',
    ) ?? [process.cwd()];
    return validateAndInspectLocalRepoPath(localPath, allowedRoots);
  }

  /**
   * 12. Delete workspace (Only Owner)
   */
  async delete(workspaceId: string, userId: string): Promise<void> {
    const workspace = await this.workspaceRepo.findOne({ where: { id: workspaceId } });
    if (!workspace) {
      throw new NotFoundException('Workspace not found');
    }

    if (workspace.ownerId !== userId) {
      throw new ForbiddenException('Only the workspace owner can delete the workspace');
    }

    await this.workspaceRepo.remove(workspace);
    this.boardGateway.broadcastWorkspaceDeleted(workspaceId);
  }

  /**
   * Internal helper: retrieve membership for a given user in a workspace
   */
  async getMember(
    workspaceId: string,
    userId: string,
  ): Promise<WorkspaceMemberEntity | null> {
    return this.memberRepo.findOne({
      where: { workspaceId, userId },
    });
  }

  private async generateUniqueSlug(name: string): Promise<string> {
    const baseSlug = name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

    let slug = baseSlug || 'workspace';
    let counter = 1;

    while (await this.workspaceRepo.findOne({ where: { slug } })) {
      slug = `${baseSlug}-${counter}`;
      counter++;
    }

    return slug;
  }
}
