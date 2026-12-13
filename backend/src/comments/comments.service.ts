import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { CommentEntity } from './entities/comment.entity';
import { TaskEntity } from '../tasks/entities/task.entity';
import { UserEntity } from '../users/entities/user.entity';
import { WorkspaceMemberEntity } from '../workspaces/entities/workspace-member.entity';
import { ActivityLogEntity } from '../activity-logs/entities/activity-log.entity';
import { ActivityAction } from '../shared/enums/activity-action.enum';
import { NotificationType } from '../shared/enums/notification-type.enum';
import { NotificationsService } from '../notifications/notifications.service';
import { BoardGateway } from '../websocket/board.gateway';
import { CreateCommentDto } from './dto/create-comment.dto';
import { UpdateCommentDto } from './dto/update-comment.dto';
import {
  MentionedUserSummary,
  extractAndNormalizeCommentMentions,
  hydrateCommentMentions,
  buildCleanNotificationSnippet,
} from './utils/comment-mentions.util';

@Injectable()
export class CommentsService {
  private readonly logger = new Logger(CommentsService.name);

  constructor(
    @InjectRepository(CommentEntity)
    private readonly commentRepo: Repository<CommentEntity>,
    @InjectRepository(TaskEntity)
    private readonly taskRepo: Repository<TaskEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
    @InjectRepository(WorkspaceMemberEntity)
    private readonly workspaceMemberRepo: Repository<WorkspaceMemberEntity>,
    @InjectRepository(ActivityLogEntity)
    private readonly activityLogRepo: Repository<ActivityLogEntity>,
    private readonly dataSource: DataSource,
    private readonly notificationsService: NotificationsService,
    private readonly boardGateway: BoardGateway,
  ) {}

  async findByTaskId(taskId: string, userId: string): Promise<CommentEntity[]> {
    const task = await this.taskRepo.findOne({
      where: { id: taskId },
      relations: ['board'],
    });
    if (!task) {
      throw new NotFoundException('Task not found');
    }

    const wsMember = await this.workspaceMemberRepo.findOne({
      where: { workspaceId: task.board.workspaceId, userId },
    });
    if (!wsMember) {
      throw new ForbiddenException('Access denied to task');
    }

    const comments = await this.commentRepo.find({
      where: { taskId },
      relations: ['author'],
      order: { createdAt: 'ASC' },
    });

    return hydrateCommentMentions(comments, this.userRepo);
  }

  async create(userId: string, dto: CreateCommentDto): Promise<CommentEntity> {
    const task = await this.taskRepo.findOne({
      where: { id: dto.taskId },
      relations: ['board'],
    });
    if (!task) {
      throw new NotFoundException('Task not found');
    }

    // Authorize author via fast indexed query before loading members for mentions
    const authorWsMember = await this.workspaceMemberRepo.findOne({
      where: { workspaceId: task.board.workspaceId, userId },
      relations: ['user'],
    });
    if (!authorWsMember) {
      throw new ForbiddenException('Access denied to task');
    }

    // Load workspace members for mention validation and notification resolution
    const wsMembers = await this.workspaceMemberRepo.find({
      where: { workspaceId: task.board.workspaceId },
      relations: ['user'],
    });

    // Extract, validate (workspace-scoped), and normalize mentions
    const { normalizedContent, mentionedUserIds } =
      extractAndNormalizeCommentMentions(
        dto.content,
        dto.mentionUserIds,
        wsMembers,
      );

    const knownUsersMap = this.buildUserMapFromMembers(wsMembers);
    const cleanSnippet = buildCleanNotificationSnippet(
      normalizedContent,
      mentionedUserIds,
      knownUsersMap,
      120,
    );

    // Execute in database transaction (single INSERT into comments + activity log)
    const savedComment = await this.dataSource.transaction(async (manager) => {
      const comment = manager.create(CommentEntity, {
        taskId: dto.taskId,
        authorId: userId,
        content: normalizedContent,
        mentionedUserIds,
      });
      const saved = await manager.save(CommentEntity, comment);

      await manager.save(
        ActivityLogEntity,
        manager.create(ActivityLogEntity, {
          workspaceId: task.board.workspaceId,
          boardId: task.boardId,
          taskId: task.id,
          userId,
          action: ActivityAction.COMMENT_ADDED,
          metadata: {
            commentSnippet: cleanSnippet.slice(0, 50),
            mentionsCount: mentionedUserIds.length,
          },
        }),
      );

      return saved;
    });

    // Notify mentioned teammates outside of transaction
    await this.notifyMentionedUsers({
      mentionedUserIds,
      authorId: userId,
      authorName: authorWsMember.user?.name || 'A teammate',
      task,
      snippet: cleanSnippet,
    });

    const loaded = (await this.commentRepo.findOne({
      where: { id: savedComment.id },
      relations: ['author'],
    }))!;

    await hydrateCommentMentions([loaded], this.userRepo, knownUsersMap);
    return loaded;
  }

  async update(
    commentId: string,
    userId: string,
    dto: UpdateCommentDto,
  ): Promise<CommentEntity> {
    const comment = await this.commentRepo.findOne({
      where: { id: commentId },
      relations: ['task', 'task.board'],
    });
    if (!comment) {
      throw new NotFoundException('Comment not found');
    }

    if (comment.authorId !== userId) {
      throw new ForbiddenException('You can only edit your own comments');
    }

    const task = comment.task;
    if (!task?.board) {
      throw new NotFoundException('Task not found');
    }

    // Authorize author via fast indexed query before loading members for mentions
    const authorWsMember = await this.workspaceMemberRepo.findOne({
      where: { workspaceId: task.board.workspaceId, userId },
      relations: ['user'],
    });
    if (!authorWsMember) {
      throw new ForbiddenException('Access denied to task');
    }

    const wsMembers = await this.workspaceMemberRepo.find({
      where: { workspaceId: task.board.workspaceId },
      relations: ['user'],
    });

    const previousMentionIds = new Set<string>(
      Array.isArray(comment.mentionedUserIds) ? comment.mentionedUserIds : [],
    );

    const { normalizedContent, mentionedUserIds } =
      extractAndNormalizeCommentMentions(
        dto.content,
        dto.mentionUserIds,
        wsMembers,
      );

    comment.content = normalizedContent;
    comment.mentionedUserIds = mentionedUserIds;

    await this.commentRepo.save(comment);

    const knownUsersMap = this.buildUserMapFromMembers(wsMembers);
    const cleanSnippet = buildCleanNotificationSnippet(
      normalizedContent,
      mentionedUserIds,
      knownUsersMap,
      120,
    );

    // Notify only newly mentioned workspace members
    const newlyMentionedUserIds = mentionedUserIds.filter(
      (id) => !previousMentionIds.has(id),
    );
    await this.notifyMentionedUsers({
      mentionedUserIds: newlyMentionedUserIds,
      authorId: userId,
      authorName: authorWsMember.user?.name || 'A teammate',
      task,
      snippet: cleanSnippet,
    });

    const loaded = (await this.commentRepo.findOne({
      where: { id: comment.id },
      relations: ['author'],
    }))!;

    await hydrateCommentMentions([loaded], this.userRepo, knownUsersMap);
    return loaded;
  }

  async delete(commentId: string, userId: string): Promise<void> {
    const comment = await this.commentRepo.findOne({
      where: { id: commentId },
      relations: ['task', 'task.board'],
    });
    if (!comment) {
      throw new NotFoundException('Comment not found');
    }

    if (comment.authorId !== userId) {
      throw new ForbiddenException('You can only delete your own comments');
    }

    if (comment.task?.board?.workspaceId) {
      const wsMember = await this.workspaceMemberRepo.findOne({
        where: { workspaceId: comment.task.board.workspaceId, userId },
      });
      if (!wsMember) {
        throw new ForbiddenException('Access denied to task');
      }
    }

    await this.commentRepo.remove(comment);
  }

  private buildUserMapFromMembers(
    wsMembers: WorkspaceMemberEntity[],
  ): Map<string, MentionedUserSummary> {
    const map = new Map<string, MentionedUserSummary>();
    for (const member of wsMembers) {
      if (member.user) {
        map.set(member.userId, {
          id: member.user.id || member.userId,
          name: member.user.name,
          email: member.user.email,
          avatarUrl: member.user.avatarUrl ?? null,
        });
      }
    }
    return map;
  }

  private async notifyMentionedUsers(params: {
    mentionedUserIds: string[];
    authorId: string;
    authorName: string;
    task: TaskEntity;
    snippet: string;
  }): Promise<void> {
    const { mentionedUserIds, authorId, authorName, task, snippet } = params;
    const taskLink = `/boards/${task.boardId}?taskId=${task.id}`;

    for (const mentionedUserId of mentionedUserIds) {
      // Do not notify the author if they mentioned themselves
      if (mentionedUserId === authorId) continue;

      try {
        const notification = await this.notificationsService.create({
          userId: mentionedUserId,
          actorId: authorId,
          type: NotificationType.COMMENT_ADDED,
          title: `${authorName} mentioned you in "${task.title}"`,
          message: snippet,
          link: taskLink,
        });

        // Real-time broadcast via WebSocket
        this.boardGateway.broadcastNotification(mentionedUserId, notification);
      } catch (err) {
        this.logger.error(
          `Failed to send mention notification to user ${mentionedUserId}:`,
          err,
        );
      }
    }
  }
}
