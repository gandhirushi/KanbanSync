import { randomUUID } from 'crypto';
import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { UserEntity } from '../../users/entities/user.entity';
import { WorkspaceMemberEntity } from '../../workspaces/entities/workspace-member.entity';
import { WorkspaceEntity } from '../../workspaces/entities/workspace.entity';
import { CreateConversationDto } from '../dto/create-conversation.dto';
import { UpdateConversationDto } from '../dto/update-conversation.dto';
import { AiConversationEntity } from '../entities/ai-conversation.entity';
import { AiToolExecutionEntity } from '../entities/ai-tool-execution.entity';
import {
  AiExecutionContext,
  AiMessageRole,
  AiToolExecutionStatus,
} from '../interfaces/ai-assistant.interface';
import { AiToolRegistryService } from './ai-tool-registry.service';
import { AiSessionMemoryService } from './ai-session-memory.service';

@Injectable()
export class AiAssistantService {
  constructor(
    @InjectRepository(AiConversationEntity)
    private readonly conversationRepo: Repository<AiConversationEntity>,
    @InjectRepository(WorkspaceMemberEntity)
    private readonly memberRepo: Repository<WorkspaceMemberEntity>,
    @InjectRepository(WorkspaceEntity)
    private readonly workspaceRepo: Repository<WorkspaceEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
    private readonly toolRegistry: AiToolRegistryService,
    private readonly sessionMemory: AiSessionMemoryService,
  ) {}

  async listConversations(userId: string) {
    const conversations = await this.conversationRepo.find({
      where: { userId, isArchived: false },
      relations: ['workspace'],
      order: { lastMessageAt: 'DESC' },
      take: 50,
    });

    return conversations.map((c) => ({
      id: c.id,
      title: c.title,
      workspaceId: c.workspaceId,
      workspaceName: c.workspace?.name || null,
      messageCount: c.messageCount,
      lastMessageAt: c.lastMessageAt.toISOString(),
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    }));
  }

  async createConversation(userId: string, dto: CreateConversationDto) {
    let workspaceName: string | null = null;
    if (dto.workspaceId) {
      const membership = await this.assertWorkspaceMembership(
        dto.workspaceId,
        userId,
      );
      workspaceName = membership.workspace?.name || null;
    }

    const conv = this.conversationRepo.create({
      userId,
      workspaceId: dto.workspaceId || null,
      title: dto.title?.trim() || 'New Conversation',
      messageCount: 0,
      lastMessageAt: new Date(),
    });
    const saved = await this.conversationRepo.save(conv);

    return {
      id: saved.id,
      title: saved.title,
      workspaceId: saved.workspaceId,
      workspaceName,
      messageCount: saved.messageCount,
      lastMessageAt: saved.lastMessageAt.toISOString(),
      createdAt: saved.createdAt.toISOString(),
      updatedAt: saved.updatedAt.toISOString(),
    };
  }

  async updateConversation(
    userId: string,
    conversationId: string,
    dto: UpdateConversationDto,
  ) {
    const conv = await this.assertConversationOwner(conversationId, userId);

    if (dto.title !== undefined) {
      const trimmed = dto.title.trim();
      if (trimmed) conv.title = trimmed.slice(0, 160);
    }

    let workspaceName = conv.workspace?.name || null;
    if (dto.workspaceId !== undefined) {
      if (dto.workspaceId === null) {
        conv.workspaceId = null;
        workspaceName = null;
      } else {
        const membership = await this.assertWorkspaceMembership(
          dto.workspaceId,
          userId,
        );
        conv.workspaceId = dto.workspaceId;
        workspaceName = membership.workspace?.name || null;
      }
    }

    const saved = await this.conversationRepo.save(conv);
    return {
      id: saved.id,
      title: saved.title,
      workspaceId: saved.workspaceId,
      workspaceName,
      messageCount: saved.messageCount,
      lastMessageAt: saved.lastMessageAt.toISOString(),
    };
  }

  async clearConversation(userId: string, conversationId: string) {
    const conv = await this.assertConversationOwner(conversationId, userId);
    await this.dataSource.transaction(async (manager) => {
      await manager.delete(AiToolExecutionEntity, { conversationId: conv.id });
      await manager.update(
        AiConversationEntity,
        { id: conv.id },
        { messageCount: 0, title: 'New Conversation', lastMessageAt: new Date() },
      );
    });
    this.sessionMemory.clearConversation(userId, conv.id);
    return { cleared: true, conversationId: conv.id };
  }

  async deleteConversation(userId: string, conversationId: string) {
    const conv = await this.assertConversationOwner(conversationId, userId);
    await this.conversationRepo.remove(conv);
    this.sessionMemory.clearConversation(userId, conversationId);
    return { deleted: true, conversationId };
  }

  async resolveExecutionContext(
    userId: string,
    conversationId: string,
    overrideWorkspaceId?: string | null,
  ): Promise<{
    conversation: AiConversationEntity;
    context: AiExecutionContext;
  }> {
    const conv = await this.assertConversationOwner(conversationId, userId);
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User account not found');
    }

    if (overrideWorkspaceId !== undefined && overrideWorkspaceId !== conv.workspaceId) {
      conv.workspaceId = overrideWorkspaceId;
      await this.conversationRepo.update(
        { id: conv.id },
        { workspaceId: overrideWorkspaceId },
      );
    }

    let workspaceName: string | null = null;
    let workspaceRole = null;

    if (conv.workspaceId) {
      const membership = await this.assertWorkspaceMembership(
        conv.workspaceId,
        userId,
      );
      workspaceName = membership.workspace?.name || null;
      workspaceRole = membership.role;
    }

    const timeZone = this.configService.get<string>('timezone', 'UTC');

    return {
      conversation: conv,
      context: {
        userId: user.id,
        userName: user.name,
        userEmail: user.email,
        conversationId: conv.id,
        workspaceId: conv.workspaceId,
        workspaceName,
        workspaceRole,
        timeZone,
      },
    };
  }

  async confirmPendingAction(userId: string, executionId: string) {
    const execMap = await this.toolRegistry.getExecutionsByIds([executionId]);
    const exec = execMap.get(executionId);
    if (!exec) {
      throw new NotFoundException('Pending action not found.');
    }

    const { context } = await this.resolveExecutionContext(
      userId,
      exec.conversationId,
      exec.workspaceId,
    );

    const outcome = await this.toolRegistry.confirmExecution(executionId, context);

    let summaryText: string;
    if (exec.toolName === 'create_task') {
      summaryText = `Confirmed and created task **"${outcome.result.title}"** in board **${outcome.result.boardTitle}** (${outcome.result.columnTitle || 'Column'}).`;
    } else if (exec.toolName === 'prepare_automation') {
      const statusLabel = outcome.result.isEnabled ? 'Enabled' : 'Paused';
      const nextRunLabel = outcome.result.nextRunAt
        ? `${new Date(outcome.result.nextRunAt).toLocaleString('en-US', { timeZone: outcome.result.timezone || 'UTC' })} (${outcome.result.timezone || 'UTC'})`
        : 'Paused / No upcoming run';
      summaryText = `Automation **"${outcome.result.name}"** created successfully!\n- **Status:** ${statusLabel}\n- **Next Execution:** ${nextRunLabel}\n- [View Automation Details](${outcome.result.link})`;
    } else {
      summaryText = `Confirmed and updated task **"${outcome.result.title}"** in board **${outcome.result.boardTitle}**.`;
    }

    const enrichedPreview =
      exec.toolName === 'prepare_automation'
        ? {
            ...outcome.preview,
            automationId: outcome.result.automationId,
            nextRunAt: outcome.result.nextRunAt ?? null,
          }
        : outcome.preview;

    // Return transient follow-up message directly to UI without persisting AI reply in PostgreSQL
    const followUpMetadata = { toolsUsed: [exec.toolName] };
    const followUpCreatedAt = new Date().toISOString();
    this.sessionMemory.appendTurn(userId, exec.conversationId, {
      assistantReply: summaryText,
    });

    return {
      executionId: outcome.execution.id,
      status: AiToolExecutionStatus.EXECUTED,
      result: outcome.result,
      preview: enrichedPreview,
      followUpMessage: {
        id: randomUUID(),
        conversationId: exec.conversationId,
        role: AiMessageRole.ASSISTANT,
        content: summaryText,
        citations: [],
        metadata: followUpMetadata,
        pendingAction: null,
        createdAt: followUpCreatedAt,
      },
    };
  }

  async rejectPendingAction(userId: string, executionId: string) {
    const exec = await this.toolRegistry.rejectExecution(executionId, userId);

    const cancelText = 'Action cancelled. No changes were made to your workspace.';
    const cancelCreatedAt = new Date().toISOString();
    this.sessionMemory.appendTurn(userId, exec.conversationId, {
      assistantReply: cancelText,
    });

    return {
      executionId: exec.id,
      status: AiToolExecutionStatus.REJECTED,
      followUpMessage: {
        id: randomUUID(),
        conversationId: exec.conversationId,
        role: AiMessageRole.ASSISTANT,
        content: cancelText,
        citations: [],
        metadata: {},
        pendingAction: null,
        createdAt: cancelCreatedAt,
      },
    };
  }

  private async assertConversationOwner(
    conversationId: string,
    userId: string,
  ): Promise<AiConversationEntity> {
    const conv = await this.conversationRepo.findOne({
      where: { id: conversationId },
      relations: ['workspace'],
    });
    if (!conv) {
      throw new NotFoundException('Conversation not found.');
    }
    if (conv.userId !== userId) {
      throw new ForbiddenException('You do not have access to this conversation.');
    }
    return conv;
  }

  private async assertWorkspaceMembership(
    workspaceId: string,
    userId: string,
  ): Promise<WorkspaceMemberEntity> {
    const ws = await this.workspaceRepo.findOne({ where: { id: workspaceId } });
    if (!ws) {
      throw new NotFoundException('Workspace not found.');
    }
    const member = await this.memberRepo.findOne({
      where: { workspaceId, userId },
      relations: ['workspace'],
    });
    if (!member) {
      throw new ForbiddenException('You are not a member of this workspace.');
    }
    return member;
  }
}
