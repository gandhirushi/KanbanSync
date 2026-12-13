import { Controller, Get, Query, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { ActivityLogsService } from './activity-logs.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Activity Logs')
@ApiBearerAuth()
@Controller('activity-logs')
export class ActivityLogsController {
  constructor(private readonly activityService: ActivityLogsService) {}

  @Get()
  @ApiOperation({ summary: 'Get recent audit activity logs for a board' })
  @ApiQuery({ name: 'boardId', required: true })
  async findByBoard(
    @CurrentUser('id') userId: string,
    @Query('boardId', ParseUUIDPipe) boardId: string,
  ) {
    return this.activityService.findByBoardId(boardId, userId);
  }
}
