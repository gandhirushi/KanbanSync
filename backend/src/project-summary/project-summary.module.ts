import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ActivityLogsModule } from '../activity-logs/activity-logs.module';
import { AiAssistantModule } from '../ai-assistant/ai-assistant.module';
import { AutomationsModule } from '../automations/automations.module';
import { AutomationExecutionEntity } from '../automations/entities/automation-execution.entity';
import { AutomationEntity } from '../automations/entities/automation.entity';
import { BoardEntity } from '../boards/entities/board.entity';
import { BoardsModule } from '../boards/boards.module';
import { ColumnEntity } from '../columns/entities/column.entity';
import { CommentEntity } from '../comments/entities/comment.entity';
import { RedisModule } from '../redis/redis.module';
import { ReportsModule } from '../reports/reports.module';
import { TaskEntity } from '../tasks/entities/task.entity';
import { WorkspaceMemberEntity } from '../workspaces/entities/workspace-member.entity';
import { WorkspaceEntity } from '../workspaces/entities/workspace.entity';
import { ProjectSummaryController } from './project-summary.controller';
import { ProjectSummaryService } from './project-summary.service';
import { CodebaseSnapshotFileEntity } from './entities/codebase-snapshot-file.entity';
import { CodebaseSnapshotEntity } from './entities/codebase-snapshot.entity';
import { CodebaseAnalysisService } from './services/codebase-analysis.service';
import { LocalCodebaseScannerService } from './services/local-codebase-scanner.service';
import { LocalGitService } from './services/local-git.service';
import { ProjectSummaryAiService } from './services/project-summary-ai.service';
import { ProjectSummaryDataService } from './services/project-summary-data.service';
import { ProjectSummaryExecutionService } from './services/project-summary-execution.service';
import { ScriptAstService } from './services/script-ast.service';
import { ScriptSandboxService } from './services/script-sandbox.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AutomationEntity,
      AutomationExecutionEntity,
      WorkspaceEntity,
      WorkspaceMemberEntity,
      BoardEntity,
      ColumnEntity,
      TaskEntity,
      CommentEntity,
      CodebaseSnapshotEntity,
      CodebaseSnapshotFileEntity,
    ]),
    ReportsModule,
    ActivityLogsModule,
    AiAssistantModule,
    AutomationsModule,
    BoardsModule,
    RedisModule,
  ],
  controllers: [ProjectSummaryController],
  providers: [
    ScriptAstService,
    ScriptSandboxService,
    LocalGitService,
    LocalCodebaseScannerService,
    CodebaseAnalysisService,
    ProjectSummaryDataService,
    ProjectSummaryAiService,
    ProjectSummaryExecutionService,
    ProjectSummaryService,
  ],
  exports: [
    ProjectSummaryService,
    ProjectSummaryExecutionService,
    CodebaseAnalysisService,
  ],
})
export class ProjectSummaryModule {}
