import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Throttle } from '../common/decorators/throttle.decorator';
import { CreateConversationDto } from './dto/create-conversation.dto';
import { SendMessageDto } from './dto/send-message.dto';
import { UpdateConversationDto } from './dto/update-conversation.dto';
import { AiSseEvent } from './interfaces/ai-assistant.interface';
import { AiAgentService } from './services/ai-agent.service';
import { AiAssistantService } from './services/ai-assistant.service';

@ApiTags('AI Assistant')
@ApiBearerAuth()
@Controller('ai-assistant')
export class AiAssistantController {
  constructor(
    private readonly aiAssistantService: AiAssistantService,
    private readonly aiAgentService: AiAgentService,
  ) {}

  @Get('conversations')
  @ApiOperation({ summary: 'List AI Assistant conversations for current user' })
  async listConversations(@CurrentUser('id') userId: string) {
    return this.aiAssistantService.listConversations(userId);
  }

  @Post('conversations')
  @ApiOperation({ summary: 'Create a new AI Assistant conversation' })
  async createConversation(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateConversationDto,
  ) {
    return this.aiAssistantService.createConversation(userId, dto);
  }

  @Patch('conversations/:id')
  @ApiOperation({ summary: 'Rename conversation or update workspace scope' })
  async updateConversation(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateConversationDto,
  ) {
    return this.aiAssistantService.updateConversation(userId, id, dto);
  }

  @Post('conversations/:id/messages/clear')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Clear all messages inside a conversation' })
  async clearConversation(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.aiAssistantService.clearConversation(userId, id);
  }

  @Delete('conversations/:id')
  @ApiOperation({ summary: 'Delete a conversation' })
  async deleteConversation(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.aiAssistantService.deleteConversation(userId, id);
  }

  @Post('conversations/:id/messages/stream')
  @Throttle(20, 60)
  @ApiOperation({ summary: 'Send a prompt and stream AI response via SSE' })
  async streamMessage(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendMessageDto,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.status(HttpStatus.OK);
    if (typeof (res as any).flushHeaders === 'function') {
      (res as any).flushHeaders();
    }

    const abortController = new AbortController();
    let closed = false;

    req.on('close', () => {
      if (!res.writableEnded) {
        closed = true;
        abortController.abort();
      }
    });

    const emit = (evt: AiSseEvent) => {
      if (closed || res.writableEnded) return;
      res.write(`event: ${evt.event}\n`);
      res.write(`data: ${JSON.stringify(evt.data)}\n\n`);
    };

    try {
      await this.aiAgentService.runStreamingTurn({
        userId,
        conversationId: id,
        userPrompt: dto.message,
        workspaceId: dto.workspaceId,
        signal: abortController.signal,
        emit,
      });
    } catch (err: any) {
      if (!abortController.signal.aborted) {
        const message =
          err?.response?.message ||
          err?.message ||
          'Unable to generate AI response.';
        emit({
          event: 'error',
          data: { message, code: err?.status ? String(err.status) : undefined },
        });
      }
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  }

  @Post('actions/:executionId/confirm')
  @Throttle(30, 60)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm and execute a pending AI action' })
  async confirmAction(
    @CurrentUser('id') userId: string,
    @Param('executionId', ParseUUIDPipe) executionId: string,
  ) {
    return this.aiAssistantService.confirmPendingAction(userId, executionId);
  }

  @Post('actions/:executionId/reject')
  @Throttle(30, 60)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel a pending AI action' })
  async rejectAction(
    @CurrentUser('id') userId: string,
    @Param('executionId', ParseUUIDPipe) executionId: string,
  ) {
    return this.aiAssistantService.rejectPendingAction(userId, executionId);
  }
}
