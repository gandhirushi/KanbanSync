import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BoardEntity } from './entities/board.entity';
import { BoardMemberEntity } from './entities/board-member.entity';
import { BoardViewPreferenceEntity } from './entities/board-view-preference.entity';
import { ColumnEntity } from '../columns/entities/column.entity';
import { WorkspaceMemberEntity } from '../workspaces/entities/workspace-member.entity';
import { WorkspaceRole } from '../shared/enums/workspace-role.enum';
import { BoardRole } from '../shared/enums/board-role.enum';
import { BoardViewType } from '../shared/enums/board-view-type.enum';
import { CreateBoardDto } from './dto/create-board.dto';
import { UpdateBoardDto } from './dto/update-board.dto';
import { AddBoardMemberDto } from './dto/add-board-member.dto';
import { RedisService } from '../redis/redis.service';

@Injectable()
export class BoardsService {
  constructor(
    @InjectRepository(BoardEntity)
    private readonly boardRepo: Repository<BoardEntity>,
    @InjectRepository(BoardMemberEntity)
    private readonly boardMemberRepo: Repository<BoardMemberEntity>,
    @InjectRepository(BoardViewPreferenceEntity)
    private readonly boardViewPrefRepo: Repository<BoardViewPreferenceEntity>,
    @InjectRepository(ColumnEntity)
    private readonly columnRepo: Repository<ColumnEntity>,
    @InjectRepository(WorkspaceMemberEntity)
    private readonly workspaceMemberRepo: Repository<WorkspaceMemberEntity>,
    @Optional()
    private readonly redis?: RedisService,
  ) {}

  async create(userId: string, dto: CreateBoardDto): Promise<BoardEntity> {
    const wsMember = await this.workspaceMemberRepo.findOne({
      where: { workspaceId: dto.workspaceId, userId },
    });
    if (!wsMember || wsMember.role === WorkspaceRole.VIEWER) {
      throw new ForbiddenException('You do not have permission to create boards in this workspace');
    }

    const board = this.boardRepo.create({
      workspaceId: dto.workspaceId,
      title: dto.title,
      description: dto.description || null,
      createdBy: userId,
      updatedBy: userId,
    });
    const savedBoard = await this.boardRepo.save(board);

    // Add creator as Board ADMIN
    await this.boardMemberRepo.save(
      this.boardMemberRepo.create({
        boardId: savedBoard.id,
        userId,
        role: BoardRole.ADMIN,
      }),
    );

    // Create starter columns with fractional spacing
    await this.columnRepo.save([
      this.columnRepo.create({
        boardId: savedBoard.id,
        title: 'Backlog',
        position: 1000.0,
        color: '#64748B',
      }),
      this.columnRepo.create({
        boardId: savedBoard.id,
        title: 'To Do',
        position: 2000.0,
        color: '#3B82F6',
      }),
      this.columnRepo.create({
        boardId: savedBoard.id,
        title: 'In Progress',
        position: 3000.0,
        color: '#F59E0B',
      }),
      this.columnRepo.create({
        boardId: savedBoard.id,
        title: 'Done',
        position: 4000.0,
        color: '#10B981',
      }),
    ]);

    return this.findById(savedBoard.id, userId);
  }

  async findAllForWorkspace(workspaceId: string, userId: string): Promise<BoardEntity[]> {
    const wsMember = await this.workspaceMemberRepo.findOne({
      where: { workspaceId, userId },
    });
    if (!wsMember) {
      throw new ForbiddenException('You do not have access to this workspace');
    }

    return this.boardRepo.find({
      where: { workspaceId, isArchived: false },
      relations: ['members', 'creator'],
      order: { createdAt: 'DESC' },
    });
  }

  /**
   * Fast authorization check verifying whether user has board or workspace membership.
   * Leverages Redis cache-aside (60s TTL) to avoid hitting PostgreSQL on frequent
   * WebSocket connections and requests, falling back to lean indexed queries.
   */
  async assertBoardAccess(boardId: string, userId: string): Promise<BoardEntity> {
    const cacheKey = `cache:board_access:${boardId}:${userId}`;

    // Fast-path: Check Redis cache
    if (this.redis) {
      const cached = await this.redis.get(cacheKey);
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          if (parsed?.hasAccess && parsed?.board) {
            return parsed.board as BoardEntity;
          }
        } catch {
          // Fall through on JSON parse error
        }
      }
    }

    const board = await this.boardRepo.findOne({
      where: { id: boardId },
    });
    if (!board) {
      throw new NotFoundException('Board not found');
    }

    // Direct board membership check (indexed on board_id, user_id)
    let hasAccess = false;
    if (this.boardMemberRepo?.findOne) {
      const isBoardMember = await this.boardMemberRepo.findOne({
        where: { boardId, userId },
      });
      if (isBoardMember) {
        hasAccess = true;
      }
    }

    if (!hasAccess) {
      // Workspace membership check (indexed on workspace_id, user_id)
      const wsMember = await this.workspaceMemberRepo.findOne({
        where: { workspaceId: board.workspaceId, userId },
      });
      if (wsMember) {
        hasAccess = true;
      }
    }

    if (!hasAccess && board.members && board.members.some((m) => m.userId === userId)) {
      hasAccess = true;
    }

    if (!hasAccess) {
      throw new ForbiddenException('You do not have access to this board');
    }

    // Populate cache with lightweight board stub (60s TTL)
    if (this.redis) {
      const cacheData = {
        hasAccess: true,
        board: {
          id: board.id,
          workspaceId: board.workspaceId,
          title: board.title,
        },
      };
      await this.redis.set(cacheKey, JSON.stringify(cacheData), 60);
    }

    return board;
  }

  async invalidateBoardAccessCache(boardId: string, userId?: string): Promise<void> {
    if (!this.redis) return;
    if (userId) {
      await this.redis.del(`cache:board_access:${boardId}:${userId}`);
    }
  }

  async assertWorkspaceAccess(workspaceId: string, userId: string): Promise<boolean> {
    const member = await this.workspaceMemberRepo.findOne({
      where: { workspaceId, userId },
    });
    return !!member;
  }

  async findById(boardId: string, userId: string): Promise<BoardEntity> {
    // Assert authorization first via lean indexed query before executing heavy joins
    await this.assertBoardAccess(boardId, userId);

    const board = await this.boardRepo.findOne({
      where: { id: boardId },
      relations: [
        'workspace',
        'workspace.members',
        'workspace.members.user',
        'members',
        'members.user',
        'creator',
        'columns',
        'columns.tasks',
        'columns.tasks.assignees',
        'columns.tasks.assignees.user',
        'columns.tasks.creator',
      ],
      order: {
        columns: {
          position: 'ASC',
          tasks: {
            position: 'ASC',
          },
        },
      },
    });

    if (!board) {
      throw new NotFoundException('Board not found');
    }

    const viewPref = await this.boardViewPrefRepo.findOne({
      where: { boardId, userId },
    });

    return Object.assign(board, {
      preferredView: viewPref?.viewType ?? BoardViewType.KANBAN,
    });
  }

  async updateViewPreference(
    boardId: string,
    userId: string,
    viewType: BoardViewType,
  ): Promise<{ boardId: string; viewType: BoardViewType }> {
    const board = await this.boardRepo.findOne({
      where: { id: boardId },
      relations: ['members'],
    });
    if (!board) {
      throw new NotFoundException('Board not found');
    }

    const isBoardMember = (board.members || []).some((m) => m.userId === userId);
    const wsMember = await this.workspaceMemberRepo.findOne({
      where: { workspaceId: board.workspaceId, userId },
    });
    if (!isBoardMember && !wsMember) {
      throw new ForbiddenException('You do not have access to this board');
    }

    const existing = await this.boardViewPrefRepo.findOne({
      where: { boardId, userId },
    });

    if (existing) {
      existing.viewType = viewType;
      await this.boardViewPrefRepo.save(existing);
    } else {
      await this.boardViewPrefRepo.save(
        this.boardViewPrefRepo.create({
          boardId,
          userId,
          viewType,
        }),
      );
    }

    return { boardId, viewType };
  }

  async update(boardId: string, userId: string, dto: UpdateBoardDto): Promise<BoardEntity> {
    await this.assertBoardAdmin(boardId, userId);

    const board = await this.boardRepo.findOne({ where: { id: boardId } });
    if (!board) {
      throw new NotFoundException('Board not found');
    }

    Object.assign(board, dto);
    await this.boardRepo.save(board);

    return this.findById(boardId, userId);
  }

  async delete(boardId: string, userId: string): Promise<void> {
    await this.assertBoardAdmin(boardId, userId);

    const board = await this.boardRepo.findOne({ where: { id: boardId } });
    if (!board) {
      throw new NotFoundException('Board not found');
    }

    await this.boardRepo.remove(board);
  }

  async addMember(
    boardId: string,
    currentUserId: string,
    dto: AddBoardMemberDto,
  ): Promise<BoardMemberEntity> {
    await this.assertBoardAdmin(boardId, currentUserId);

    const existing = await this.boardMemberRepo.findOne({
      where: { boardId, userId: dto.userId },
    });
    if (existing) {
      existing.role = dto.role;
      return this.boardMemberRepo.save(existing);
    }

    const member = this.boardMemberRepo.create({
      boardId,
      userId: dto.userId,
      role: dto.role,
    });
    return this.boardMemberRepo.save(member);
  }

  async removeMember(
    boardId: string,
    targetUserId: string,
    currentUserId: string,
  ): Promise<void> {
    if (targetUserId !== currentUserId) {
      await this.assertBoardAdmin(boardId, currentUserId);
    }

    const member = await this.boardMemberRepo.findOne({
      where: { boardId, userId: targetUserId },
    });
    if (!member) {
      throw new NotFoundException('Member not found on this board');
    }

    await this.boardMemberRepo.remove(member);
  }

  private async assertBoardAdmin(boardId: string, userId: string): Promise<void> {
    const board = await this.boardRepo.findOne({ where: { id: boardId } });
    if (!board) {
      throw new NotFoundException('Board not found');
    }

    const boardMember = await this.boardMemberRepo.findOne({
      where: { boardId, userId },
    });
    if (boardMember && boardMember.role === BoardRole.ADMIN) {
      return;
    }

    const wsMember = await this.workspaceMemberRepo.findOne({
      where: { workspaceId: board.workspaceId, userId },
    });
    if (wsMember && (wsMember.role === WorkspaceRole.OWNER || wsMember.role === WorkspaceRole.ADMIN)) {
      return;
    }

    throw new ForbiddenException('Only board admins or workspace admins can perform this action');
  }
}
