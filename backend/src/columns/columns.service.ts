import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { ColumnEntity } from './entities/column.entity';
import { BoardEntity } from '../boards/entities/board.entity';
import { WorkspaceMemberEntity } from '../workspaces/entities/workspace-member.entity';
import { BoardGateway } from '../websocket/board.gateway';
import { CreateColumnDto } from './dto/create-column.dto';
import { UpdateColumnDto } from './dto/update-column.dto';
import { MoveColumnDto } from './dto/move-column.dto';
import {
  calculateNewPosition,
  rebalancePositions,
  FRACTIONAL_INDEX_SPACING,
} from '../common/utils/fractional-index.util';

@Injectable()
export class ColumnsService {
  constructor(
    @InjectRepository(ColumnEntity)
    private readonly columnRepo: Repository<ColumnEntity>,
    @InjectRepository(BoardEntity)
    private readonly boardRepo: Repository<BoardEntity>,
    @InjectRepository(WorkspaceMemberEntity)
    private readonly workspaceMemberRepo: Repository<WorkspaceMemberEntity>,
    private readonly dataSource: DataSource,
    private readonly boardGateway: BoardGateway,
  ) {}

  async create(userId: string, dto: CreateColumnDto): Promise<ColumnEntity> {
    await this.assertBoardAccess(dto.boardId, userId);

    // Find current highest position
    const lastCol = await this.columnRepo.findOne({
      where: { boardId: dto.boardId },
      order: { position: 'DESC' },
    });

    const position = lastCol ? lastCol.position + FRACTIONAL_INDEX_SPACING : FRACTIONAL_INDEX_SPACING;

    const column = this.columnRepo.create({
      boardId: dto.boardId,
      title: dto.title,
      color: dto.color || '#3B82F6',
      position,
    });

    const saved = await this.columnRepo.save(column);
    this.boardGateway.broadcastColumnCreated(dto.boardId, saved);
    return saved;
  }

  async findByBoardId(boardId: string, userId: string): Promise<ColumnEntity[]> {
    await this.assertBoardAccess(boardId, userId);

    return this.columnRepo.find({
      where: { boardId, isArchived: false },
      order: { position: 'ASC' },
      relations: ['tasks', 'tasks.assignees', 'tasks.assignees.user'],
    });
  }

  async update(columnId: string, userId: string, dto: UpdateColumnDto): Promise<ColumnEntity> {
    const column = await this.columnRepo.findOne({ where: { id: columnId } });
    if (!column) {
      throw new NotFoundException('Column not found');
    }
    await this.assertBoardAccess(column.boardId, userId);

    Object.assign(column, dto);
    return this.columnRepo.save(column);
  }

  async move(columnId: string, userId: string, dto: MoveColumnDto): Promise<ColumnEntity> {
    const column = await this.columnRepo.findOne({ where: { id: columnId } });
    if (!column) {
      throw new NotFoundException('Column not found');
    }
    await this.assertBoardAccess(column.boardId, userId);

    const { position: newPos, needsRebalance } = calculateNewPosition(
      dto.prevPosition,
      dto.nextPosition,
    );

    column.position = newPos;
    await this.columnRepo.save(column);

    let result = column;
    if (needsRebalance) {
      await this.rebalanceColumns(column.boardId);
      result = (await this.columnRepo.findOne({ where: { id: columnId } }))!;
    }

    this.boardGateway.broadcastColumnReordered(column.boardId, result);
    return result;
  }

  async delete(columnId: string, userId: string): Promise<void> {
    const column = await this.columnRepo.findOne({ where: { id: columnId } });
    if (!column) {
      throw new NotFoundException('Column not found');
    }
    await this.assertBoardAccess(column.boardId, userId);

    await this.columnRepo.remove(column);
    this.boardGateway.broadcastColumnDeleted(column.boardId, { columnId });
  }

  private async rebalanceColumns(boardId: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const columns = await manager.find(ColumnEntity, {
        where: { boardId },
        order: { position: 'ASC' },
      });

      const rebalanced = rebalancePositions(columns);
      if (rebalanced.length > 0) {
        await Promise.all(
          rebalanced.map((item) =>
            manager.update(ColumnEntity, item.id, { position: item.position }),
          ),
        );
      }
    });
  }

  private async assertBoardAccess(boardId: string, userId: string): Promise<void> {
    const board = await this.boardRepo.findOne({ where: { id: boardId } });
    if (!board) {
      throw new NotFoundException('Board not found');
    }

    const wsMember = await this.workspaceMemberRepo.findOne({
      where: { workspaceId: board.workspaceId, userId },
    });
    if (!wsMember) {
      throw new ForbiddenException('Access denied to board');
    }
  }
}
