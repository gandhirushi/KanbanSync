import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ActivityLogEntity } from './entities/activity-log.entity';
import { BoardEntity } from '../boards/entities/board.entity';
import { WorkspaceMemberEntity } from '../workspaces/entities/workspace-member.entity';
import { ActivityLogsService } from './activity-logs.service';
import { ActivityLogsController } from './activity-logs.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ActivityLogEntity,
      BoardEntity,
      WorkspaceMemberEntity,
    ]),
  ],
  controllers: [ActivityLogsController],
  providers: [ActivityLogsService],
  exports: [ActivityLogsService],
})
export class ActivityLogsModule {}
