import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NotificationEntity } from './entities/notification.entity';
import { TaskEntity } from '../tasks/entities/task.entity';
import { TaskAssigneeEntity } from '../tasks/entities/task-assignee.entity';
import { BoardEntity } from '../boards/entities/board.entity';
import { BoardMemberEntity } from '../boards/entities/board-member.entity';
import { WorkspaceMemberEntity } from '../workspaces/entities/workspace-member.entity';
import { ColumnEntity } from '../columns/entities/column.entity';
import { NotificationsService } from './notifications.service';
import { NotificationsController } from './notifications.controller';
import { DueDateNotificationsService } from './due-date-notifications.service';
import { DueDateSchedulerService } from './due-date-scheduler.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      NotificationEntity,
      TaskEntity,
      TaskAssigneeEntity,
      BoardEntity,
      BoardMemberEntity,
      WorkspaceMemberEntity,
      ColumnEntity,
    ]),
  ],
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    DueDateNotificationsService,
    DueDateSchedulerService,
  ],
  exports: [
    NotificationsService,
    DueDateNotificationsService,
    DueDateSchedulerService,
  ],
})
export class NotificationsModule {}
