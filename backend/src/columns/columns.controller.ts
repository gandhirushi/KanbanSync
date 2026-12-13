import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { ColumnsService } from './columns.service';
import { CreateColumnDto } from './dto/create-column.dto';
import { UpdateColumnDto } from './dto/update-column.dto';
import { MoveColumnDto } from './dto/move-column.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Columns')
@ApiBearerAuth()
@Controller('columns')
export class ColumnsController {
  constructor(private readonly columnsService: ColumnsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new column in a board' })
  async create(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateColumnDto,
  ) {
    return this.columnsService.create(userId, dto);
  }

  @Get()
  @ApiOperation({ summary: 'Get all columns and nested tasks for a board' })
  @ApiQuery({ name: 'boardId', required: true })
  async findByBoard(
    @CurrentUser('id') userId: string,
    @Query('boardId', ParseUUIDPipe) boardId: string,
  ) {
    return this.columnsService.findByBoardId(boardId, userId);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update column metadata' })
  async update(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateColumnDto,
  ) {
    return this.columnsService.update(id, userId, dto);
  }

  @Patch(':id/move')
  @ApiOperation({ summary: 'Reorder a column using fractional indexing' })
  async move(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MoveColumnDto,
  ) {
    return this.columnsService.move(id, userId, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a column' })
  async delete(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.columnsService.delete(id, userId);
    return { message: 'Column deleted successfully' };
  }
}
