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
import { BoardsService } from './boards.service';
import { CreateBoardDto } from './dto/create-board.dto';
import { UpdateBoardDto } from './dto/update-board.dto';
import { AddBoardMemberDto } from './dto/add-board-member.dto';
import { UpdateBoardViewPreferenceDto } from './dto/update-board-view-preference.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Boards')
@ApiBearerAuth()
@Controller('boards')
export class BoardsController {
  constructor(private readonly boardsService: BoardsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new board within a workspace' })
  async create(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateBoardDto,
  ) {
    return this.boardsService.create(userId, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List all boards in a workspace' })
  @ApiQuery({ name: 'workspaceId', required: true })
  async findAll(
    @CurrentUser('id') userId: string,
    @Query('workspaceId', ParseUUIDPipe) workspaceId: string,
  ) {
    return this.boardsService.findAllForWorkspace(workspaceId, userId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get full board details with columns, tasks and assignees' })
  async findOne(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.boardsService.findById(id, userId);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update board title or description' })
  async update(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBoardDto,
  ) {
    return this.boardsService.update(id, userId, dto);
  }

  @Patch(':id/view-preference')
  @ApiOperation({ summary: 'Save the current user preferred view (Kanban, List, or Table) for this board' })
  async updateViewPreference(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBoardViewPreferenceDto,
  ) {
    return this.boardsService.updateViewPreference(id, userId, dto.viewType);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a board' })
  async delete(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.boardsService.delete(id, userId);
    return { message: 'Board deleted successfully' };
  }

  @Post(':id/members')
  @ApiOperation({ summary: 'Add or update member permissions on a board' })
  async addMember(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddBoardMemberDto,
  ) {
    return this.boardsService.addMember(id, userId, dto);
  }

  @Delete(':id/members/:memberUserId')
  @ApiOperation({ summary: 'Remove a member from a board' })
  async removeMember(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('memberUserId', ParseUUIDPipe) memberUserId: string,
  ) {
    await this.boardsService.removeMember(id, memberUserId, userId);
    return { message: 'Member removed from board' };
  }
}
