import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TaskEntity } from './entities/task.entity';
import { TaskAssigneeEntity } from './entities/task-assignee.entity';
import { ColumnEntity } from '../columns/entities/column.entity';
import { BoardEntity } from '../boards/entities/board.entity';
import { WorkspaceEntity } from '../workspaces/entities/workspace.entity';
import { UserEntity } from '../users/entities/user.entity';
import { WorkspaceMemberEntity } from '../workspaces/entities/workspace-member.entity';
import { ActivityLogEntity } from '../activity-logs/entities/activity-log.entity';
import { NotificationsModule } from '../notifications/notifications.module';
import { TasksService } from './tasks.service';
import { TasksController } from './tasks.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      TaskEntity,
      TaskAssigneeEntity,
      ColumnEntity,
      BoardEntity,
      WorkspaceEntity,
      UserEntity,
      WorkspaceMemberEntity,
      ActivityLogEntity,
    ]),
    NotificationsModule,
  ],
  controllers: [TasksController],
  providers: [TasksService],
  exports: [TasksService],
})
export class TasksModule {}
