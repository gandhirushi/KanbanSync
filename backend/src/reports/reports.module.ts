import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WorkspaceEntity } from '../workspaces/entities/workspace.entity';
import { WorkspaceMemberEntity } from '../workspaces/entities/workspace-member.entity';
import { BoardEntity } from '../boards/entities/board.entity';
import { ColumnEntity } from '../columns/entities/column.entity';
import { TaskEntity } from '../tasks/entities/task.entity';
import { TaskAssigneeEntity } from '../tasks/entities/task-assignee.entity';
import { ActivityLogEntity } from '../activity-logs/entities/activity-log.entity';
import { ReportSnapshotEntity } from './entities/report-snapshot.entity';
import { ReportsService } from './reports.service';
import { ReportsPdfService } from './reports-pdf.service';
import { ReportsSchedulerService } from './reports-scheduler.service';
import { ReportsController } from './reports.controller';
import { MailModule } from '../mail/mail.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      WorkspaceEntity,
      WorkspaceMemberEntity,
      BoardEntity,
      ColumnEntity,
      TaskEntity,
      TaskAssigneeEntity,
      ActivityLogEntity,
      ReportSnapshotEntity,
    ]),
    MailModule,
  ],
  controllers: [ReportsController],
  providers: [
    ReportsService,
    ReportsPdfService,
    ReportsSchedulerService,
  ],
  exports: [
    ReportsService,
    ReportsPdfService,
    ReportsSchedulerService,
  ],
})
export class ReportsModule {}
