import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ActivityLogEntity } from '../activity-logs/entities/activity-log.entity';
import { AutomationsModule } from '../automations/automations.module';
import { BoardEntity } from '../boards/entities/board.entity';
import { ColumnEntity } from '../columns/entities/column.entity';
import { CommentEntity } from '../comments/entities/comment.entity';
import { RedisModule } from '../redis/redis.module';
import { ReportsModule } from '../reports/reports.module';
import { TaskEntity } from '../tasks/entities/task.entity';
import { TasksModule } from '../tasks/tasks.module';
import { UserEntity } from '../users/entities/user.entity';
import { WorkspaceMemberEntity } from '../workspaces/entities/workspace-member.entity';
import { WorkspaceEntity } from '../workspaces/entities/workspace.entity';
import { AiAssistantController } from './ai-assistant.controller';
import { AiConversationEntity } from './entities/ai-conversation.entity';
import { AiToolExecutionEntity } from './entities/ai-tool-execution.entity';
import { AiAgentService } from './services/ai-agent.service';
import { AiAssistantService } from './services/ai-assistant.service';
import { AiSessionMemoryService } from './services/ai-session-memory.service';
import { AiToolRegistryService } from './services/ai-tool-registry.service';
import { AutomationToolsService } from './services/automation-tools.service';
import { LlmClientService } from './services/llm-client.service';
import { ProjectActionToolsService } from './services/project-action-tools.service';
import { ProjectAnalyticsToolsService } from './services/project-analytics-tools.service';
import { WebSearchService } from './services/web-search.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AiConversationEntity,
      AiToolExecutionEntity,
      UserEntity,
      WorkspaceEntity,
      WorkspaceMemberEntity,
      BoardEntity,
      ColumnEntity,
      TaskEntity,
      ActivityLogEntity,
      CommentEntity,
    ]),
    RedisModule,
    ReportsModule,
    TasksModule,
    AutomationsModule,
  ],
  controllers: [AiAssistantController],
  providers: [
    AiAssistantService,
    AiAgentService,
    AiSessionMemoryService,
    LlmClientService,
    WebSearchService,
    ProjectAnalyticsToolsService,
    ProjectActionToolsService,
    AutomationToolsService,
    AiToolRegistryService,
  ],
  exports: [
    AiAssistantService,
    AiAgentService,
    LlmClientService,
    WebSearchService,
    ProjectAnalyticsToolsService,
  ],
})
export class AiAssistantModule {}
