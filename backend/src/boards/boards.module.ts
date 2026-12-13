import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BoardEntity } from './entities/board.entity';
import { BoardMemberEntity } from './entities/board-member.entity';
import { BoardViewPreferenceEntity } from './entities/board-view-preference.entity';
import { ColumnEntity } from '../columns/entities/column.entity';
import { WorkspaceMemberEntity } from '../workspaces/entities/workspace-member.entity';
import { BoardsService } from './boards.service';
import { BoardsController } from './boards.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      BoardEntity,
      BoardMemberEntity,
      BoardViewPreferenceEntity,
      ColumnEntity,
      WorkspaceMemberEntity,
    ]),
  ],
  controllers: [BoardsController],
  providers: [BoardsService],
  exports: [BoardsService],
})
export class BoardsModule {}
