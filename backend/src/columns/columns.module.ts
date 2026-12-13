import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ColumnEntity } from './entities/column.entity';
import { BoardEntity } from '../boards/entities/board.entity';
import { WorkspaceMemberEntity } from '../workspaces/entities/workspace-member.entity';
import { ColumnsService } from './columns.service';
import { ColumnsController } from './columns.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ColumnEntity,
      BoardEntity,
      WorkspaceMemberEntity,
    ]),
  ],
  controllers: [ColumnsController],
  providers: [ColumnsService],
  exports: [ColumnsService],
})
export class ColumnsModule {}
