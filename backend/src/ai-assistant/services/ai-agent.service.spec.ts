import { HttpException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import { WorkspaceRole } from '../../shared/enums/workspace-role.enum';
import { AiConversationEntity } from '../entities/ai-conversation.entity';
import {
  AiSseEvent,
  AiToolExecutionStatus,
} from '../interfaces/ai-assistant.interface';
import { AiAgentService } from './ai-agent.service';
import { AiSessionMemoryService } from './ai-session-memory.service';

describe('AiAgentService', () => {
  let service: AiAgentService;
  let conversationRepo: jest.Mocked<Repository<AiConversationEntity>>;
  let configService: jest.Mocked<ConfigService>;
  let redisService: any;
  let aiAssistantService: any;
  let llmClient: any;
  let toolRegistry: any;
  let sessionMemory: AiSessionMemoryService;

  beforeEach(() => {
    sessionMemory = new AiSessionMemoryService();
    conversationRepo = {
      update: jest.fn(async () => ({ affected: 1 } as any)),
    } as any;

    configService = {
      get: jest.fn((key: string, def: any) => {
        if (key === 'ai.dailyUserTokenLimit') return 150000;
        if (key === 'ai.chatMaxHistory') return 20;
        return def;
      }),
    } as any;

    redisService = {
      get: jest.fn(async () => null),
      getClient: jest.fn(() => ({
        incrby: jest.fn(async () => 100),
        expire: jest.fn(async () => 1),
      })),
    };

    aiAssistantService = {
      resolveExecutionContext: jest.fn(async () => ({
        conversation: {
          id: 'conv-1',
          title: 'New Conversation',
          messageCount: 0,
          workspaceId: 'ws-1',
        },
        context: {
          userId: 'user-1',
          userName: 'Rushi',
          userEmail: 'rushi@kanbansync.dev',
          conversationId: 'conv-1',
          workspaceId: 'ws-1',
          workspaceName: 'Engineering',
          workspaceRole: WorkspaceRole.MEMBER,
          timeZone: 'UTC',
        },
      })),
    };

    llmClient = {
      streamChatCompletion: jest.fn(),
    };

    toolRegistry = {
      getDefinitionsForContext: jest.fn(() => []),
      getToolLabel: jest.fn((name: string) => `Running ${name}`),
      dispatchToolCall: jest.fn(),
    };

    service = new AiAgentService(
      conversationRepo,
      configService,
      redisService,
      aiAssistantService,
      llmClient,
      toolRegistry,
      sessionMemory,
    );
  });

  it('streams AI tokens, keeps prompts & replies in RAM only, and returns reply in done event', async () => {
    llmClient.streamChatCompletion.mockImplementation(async ({ onDelta }: any) => {
      onDelta('Hello ');
      onDelta('Rushi!');
      return {
        provider: 'openai',
        model: 'gpt-4o-mini',
        content: 'Hello Rushi!',
        toolCalls: [],
        usage: { promptTokens: 20, completionTokens: 10, totalTokens: 30 },
      };
    });

    const events: AiSseEvent[] = [];
    await service.runStreamingTurn({
      userId: 'user-1',
      conversationId: 'conv-1',
      userPrompt: 'Explain OCC briefly',
      emit: (e) => events.push(e),
    });

    const deltas = events
      .filter((e) => e.event === 'delta')
      .map((e: any) => e.data.token)
      .join('');
    expect(deltas).toBe('Hello Rushi!');

    const doneEvt = events.find((e) => e.event === 'done') as any;
    expect(doneEvt).toBeDefined();
    expect(doneEvt.data.content).toBe('Hello Rushi!');
    expect(doneEvt.data.userMessageId).toBeTruthy();
    expect(doneEvt.data.assistantMessageId).toBeTruthy();

    const turns = sessionMemory.getTurns('user-1', 'conv-1');
    expect(turns).toHaveLength(1);
    expect(turns[0]).toEqual(
      expect.objectContaining({
        userMessageId: doneEvt.data.userMessageId,
        userPrompt: 'Explain OCC briefly',
        assistantReply: 'Hello Rushi!',
      }),
    );

    expect(conversationRepo.update).toHaveBeenCalledTimes(1);
    expect(conversationRepo.update).toHaveBeenCalledWith(
      { id: 'conv-1' },
      expect.objectContaining({ messageCount: 1 }),
    );
  });

  it('reconstructs multi-turn context from volatile RAM session memory without DB message storage', async () => {
    sessionMemory.appendTurn('user-1', 'conv-1', {
      userMessageId: 'old-user-1',
      userPrompt: 'What tasks are overdue?',
      assistantReply: 'You have 2 overdue tasks.',
    });

    llmClient.streamChatCompletion.mockImplementation(async ({ onDelta }: any) => {
      onDelta('Here is the updated check.');
      return {
        provider: 'gemini',
        model: 'gemini-3.5-flash-lite',
        content: 'Here is the updated check.',
        toolCalls: [],
        usage: { promptTokens: 30, completionTokens: 12, totalTokens: 42 },
      };
    });

    await service.runStreamingTurn({
      userId: 'user-1',
      conversationId: 'conv-1',
      userPrompt: 'Check again for sprint board',
      emit: () => {},
    });

    const callArgs = llmClient.streamChatCompletion.mock.calls[0][0];
    const roles = callArgs.messages.map((m: any) => m.role);
    expect(roles).toEqual(['system', 'user', 'assistant', 'user']);
    expect(callArgs.messages[1].content).toBe('What tasks are overdue?');
    expect(callArgs.messages[2].content).toBe('You have 2 overdue tasks.');
    expect(callArgs.messages[3].content).toBe('Check again for sprint board');
  });

  it('runs tool loop and pauses cleanly when confirmation is required', async () => {
    llmClient.streamChatCompletion
      .mockResolvedValueOnce({
        provider: 'openai',
        model: 'gpt-4o-mini',
        content: '',
        toolCalls: [
          {
            id: 'call-1',
            name: 'create_task',
            arguments: {
              boardId: 'b1',
              columnId: 'c1',
              title: 'Fix auth bug',
            },
          },
        ],
        usage: { promptTokens: 50, completionTokens: 20, totalTokens: 70 },
      })
      .mockImplementationOnce(async ({ onDelta }: any) => {
        onDelta('Please confirm creating "Fix auth bug".');
        return {
          provider: 'openai',
          model: 'gpt-4o-mini',
          content: 'Please confirm creating "Fix auth bug".',
          toolCalls: [],
          usage: { promptTokens: 80, completionTokens: 15, totalTokens: 95 },
        };
      });

    toolRegistry.dispatchToolCall.mockResolvedValue({
      ok: true,
      requiresConfirmation: true,
      pendingAction: {
        executionId: 'exec-99',
        toolName: 'create_task',
        actionTitle: 'Create task "Fix auth bug"',
        summary: 'Create task in Sprint board',
        workspaceId: 'ws-1',
        details: { Title: 'Fix auth bug' },
        status: AiToolExecutionStatus.PENDING_CONFIRMATION,
        expiresAt: null,
      },
      output: { status: 'PENDING_CONFIRMATION' },
    });

    const events: AiSseEvent[] = [];
    await service.runStreamingTurn({
      userId: 'user-1',
      conversationId: 'conv-1',
      userPrompt: 'Create task Fix auth bug',
      emit: (e) => events.push(e),
    });

    expect(events.some((e) => e.event === 'confirmation_required')).toBe(true);
    const doneEvent = events.find((e) => e.event === 'done') as any;
    expect(doneEvent?.data?.pendingAction?.executionId).toBe('exec-99');
  });

  it('rejects requests when daily token quota is exhausted', async () => {
    redisService.get.mockResolvedValue('150000');
    await expect(
      service.runStreamingTurn({
        userId: 'user-1',
        conversationId: 'conv-1',
        userPrompt: 'Hello',
        emit: () => {},
      }),
    ).rejects.toThrow(HttpException);
  });
});
