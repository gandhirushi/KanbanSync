import { Controller, Get, Patch, Post, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { NotificationsService } from './notifications.service';
import { DueDateNotificationsService } from './due-date-notifications.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notificationsService: NotificationsService,
    private readonly dueDateNotificationsService: DueDateNotificationsService,
  ) {}

  @Post('trigger-due-check')
  @ApiOperation({ summary: 'Manually trigger due-date notifications check now' })
  async triggerDueCheck() {
    return this.dueDateNotificationsService.processDueDateNotifications();
  }

  @Get()
  @ApiOperation({ summary: 'Get current user notifications' })
  async findAll(@CurrentUser('id') userId: string) {
    return this.notificationsService.findForUser(userId);
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark a notification as read' })
  async markAsRead(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.notificationsService.markAsRead(id, userId);
  }

  @Patch('read-all')
  @ApiOperation({ summary: 'Mark all notifications as read' })
  async markAllAsRead(@CurrentUser('id') userId: string) {
    await this.notificationsService.markAllAsRead(userId);
    return { message: 'All notifications marked as read' };
  }
}
