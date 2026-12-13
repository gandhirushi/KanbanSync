import { ConfigService } from '@nestjs/config';
import { DataSource, Repository } from 'typeorm';
import { UserEntity } from '../../users/entities/user.entity';
import { WorkspaceMemberEntity } from '../../workspaces/entities/workspace-member.entity';
import { WorkspaceEntity } from '../../workspaces/entities/workspace.entity';
import { AiConversationEntity } from '../entities/ai-conversation.entity';
import {
  AiMessageRole,
  AiToolExecutionStatus,
} from '../interfaces/ai-assistant.interface';
import { AiAssistantService } from './ai-assistant.service';
import { AiSessionMemoryService } from './ai-session-memory.service';

describe('AiAssistantService', () => {
  let service: AiAssistantService;
  let conversationRepo: jest.Mocked<Repository<AiConversationEntity>>;
  let memberRepo: jest.Mocked<Repository<WorkspaceMemberEntity>>;
  let workspaceRepo: jest.Mocked<Repository<WorkspaceEntity>>;
  let userRepo: jest.Mocked<Repository<UserEntity>>;
  let dataSource: any;
  let configService: any;
  let toolRegistry: any;
  let sessionMemory: AiSessionMemoryService;

  beforeEach(() => {
    sessionMemory = new AiSessionMemoryService();

    conversationRepo = {
      findOne: jest.fn(async () => ({
        id: 'conv-1',
        userId: 'user-1',
        workspaceId: 'ws-1',
        title: 'Sprint Help',
        messageCount: 2,
        lastMessageAt: new Date(),
        workspace: { id: 'ws-1', name: 'Engineering' },
      })),
      update: jest.fn(),
      increment: jest.fn(),
    } as any;

    memberRepo = {
      findOne: jest.fn(async () => ({
        workspaceId: 'ws-1',
        userId: 'user-1',
        role: 'MEMBER',
        workspace: { id: 'ws-1', name: 'Engineering' },
      })),
    } as any;

    workspaceRepo = {
      findOne: jest.fn(async () => ({ id: 'ws-1', name: 'Engineering' })),
    } as any;

    userRepo = {
      findOne: jest.fn(async () => ({
        id: 'user-1',
        name: 'Rushi',
        email: 'rushi@kanbansync.dev',
      })),
    } as any;

    dataSource = {
      transaction: jest.fn(async (cb: any) =>
        cb({ delete: jest.fn(), update: jest.fn() }),
      ),
    };

    configService = { get: jest.fn((_k: string, d: any) => d) } as unknown as ConfigService;

    toolRegistry = {
      getExecutionsByIds: jest.fn(async () =>
        new Map([
          [
            'exec-1',
            {
              id: 'exec-1',
              conversationId: 'conv-1',
              workspaceId: 'ws-1',
              toolName: 'create_task',
              userId: 'user-1',
            },
          ],
        ]),
      ),
      confirmExecution: jest.fn(async () => ({
        execution: { id: 'exec-1' },
        result: {
          title: 'Fix login',
          boardTitle: 'Sprint',
          columnTitle: 'To Do',
        },
        preview: {
          executionId: 'exec-1',
          toolName: 'create_task',
          actionTitle: 'Create task',
          summary: 'Create task',
          workspaceId: 'ws-1',
          details: {},
          status: AiToolExecutionStatus.EXECUTED,
          expiresAt: null,
        },
      })),
      rejectExecution: jest.fn(async () => ({
        id: 'exec-1',
        conversationId: 'conv-1',
      })),
    };

    service = new AiAssistantService(
      conversationRepo,
      memberRepo,
      workspaceRepo,
      userRepo,
      dataSource,
      configService,
      toolRegistry,
      sessionMemory,
    );
  });

  it('clears conversation metadata, tool executions, and volatile session memory', async () => {
    sessionMemory.appendTurn('user-1', 'conv-1', {
      userMessageId: 'u-1',
      userPrompt: 'Hello',
      assistantReply: 'Hi there!',
    });

    const res = await service.clearConversation('user-1', 'conv-1');

    expect(res).toEqual({ cleared: true, conversationId: 'conv-1' });
    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    expect(sessionMemory.getTurns('user-1', 'conv-1')).toEqual([]);
  });

  it('returns transient followUpMessage on confirm/reject without persisting AI messages to DB', async () => {
    const confirmRes = await service.confirmPendingAction('user-1', 'exec-1');
    expect(confirmRes.status).toBe(AiToolExecutionStatus.EXECUTED);
    expect(confirmRes.followUpMessage.role).toBe(AiMessageRole.ASSISTANT);
    expect(confirmRes.followUpMessage.content).toContain('Fix login');

    const rejectRes = await service.rejectPendingAction('user-1', 'exec-1');
    expect(rejectRes.status).toBe(AiToolExecutionStatus.REJECTED);
    expect(rejectRes.followUpMessage.role).toBe(AiMessageRole.ASSISTANT);
    expect(rejectRes.followUpMessage.content).toContain('Action cancelled');

    expect(conversationRepo.increment).not.toHaveBeenCalled();
  });
});
