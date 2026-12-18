import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ActivityLogsModule } from '../activity-logs/activity-logs.module';
import { BoardEntity } from '../boards/entities/board.entity';
import { ColumnEntity } from '../columns/entities/column.entity';
import { MailModule } from '../mail/mail.module';
import { RedisModule } from '../redis/redis.module';
import { ReportsModule } from '../reports/reports.module';
import { TaskEntity } from '../tasks/entities/task.entity';
import { WorkspaceMemberEntity } from '../workspaces/entities/workspace-member.entity';
import { WorkspaceEntity } from '../workspaces/entities/workspace.entity';
import { AutomationsController } from './automations.controller';
import { AutomationsService } from './automations.service';
import { AutomationExecutionEntity } from './entities/automation-execution.entity';
import { AutomationEntity } from './entities/automation.entity';
import { AutomationExecutionService } from './services/automation-execution.service';
import { AutomationSchedulerService } from './services/automation-scheduler.service';
import { AutomationValidationService } from './services/automation-validation.service';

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
    ]),
    ActivityLogsModule,
    ReportsModule,
    MailModule,
    RedisModule,
  ],
  controllers: [AutomationsController],
  providers: [
    AutomationValidationService,
    AutomationExecutionService,
    AutomationSchedulerService,
    AutomationsService,
  ],
  exports: [
    AutomationsService,
    AutomationValidationService,
    AutomationExecutionService,
  ],
})
export class AutomationsModule {}
