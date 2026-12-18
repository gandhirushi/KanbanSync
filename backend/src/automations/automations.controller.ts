import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Throttle } from '../common/decorators/throttle.decorator';
import {
  CreateAutomationDto,
  ToggleAutomationDto,
  UpdateAutomationDto,
} from './dto/automation.dto';
import { AutomationsService } from './automations.service';

@ApiTags('Automations')
@ApiBearerAuth()
@Controller('automations')
export class AutomationsController {
  constructor(private readonly automationsService: AutomationsService) {}

  @Get()
  @ApiOperation({ summary: 'List automations owned by the current user' })
  @ApiQuery({ name: 'workspaceId', required: false, type: 'string' })
  async listAutomations(
    @CurrentUser('id') userId: string,
    @Query('workspaceId') workspaceId?: string,
  ) {
    return this.automationsService.listUserAutomations(userId, workspaceId);
  }

  @Get('workspace/:workspaceId')
  @ApiOperation({
    summary:
      'Workspace-owner-only: list all automations created by any member in the workspace',
  })
  @ApiParam({ name: 'workspaceId', type: 'string' })
  async listWorkspaceAutomationsForOwner(
    @CurrentUser('id') userId: string,
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
  ) {
    return this.automationsService.listWorkspaceAutomationsForOwner(
      userId,
      workspaceId,
    );
  }

  @Post()
  @Throttle(15, 60)
  @ApiOperation({ summary: 'Create a new scheduled automation' })
  async createAutomation(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateAutomationDto,
  ) {
    return this.automationsService.createFromDto(userId, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get automation configuration and recent execution history' })
  @ApiParam({ name: 'id', type: 'string' })
  @ApiQuery({ name: 'workspaceId', required: false, type: 'string' })
  async getAutomation(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('workspaceId') workspaceId?: string,
  ) {
    return this.automationsService.getAutomationWithHistory(
      userId,
      id,
      workspaceId,
    );
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update an existing automation' })
  @ApiParam({ name: 'id', type: 'string' })
  @ApiQuery({ name: 'workspaceId', required: false, type: 'string' })
  async updateAutomation(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAutomationDto,
    @Query('workspaceId') workspaceId?: string,
  ) {
    return this.automationsService.updateAutomation(
      userId,
      id,
      dto,
      workspaceId,
    );
  }

  @Patch(':id/toggle')
  @ApiOperation({ summary: 'Enable or disable an automation' })
  @ApiParam({ name: 'id', type: 'string' })
  @ApiQuery({ name: 'workspaceId', required: false, type: 'string' })
  async toggleAutomation(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ToggleAutomationDto,
    @Query('workspaceId') workspaceId?: string,
  ) {
    return this.automationsService.toggleAutomation(
      userId,
      id,
      dto.isEnabled,
      workspaceId,
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete an automation' })
  @ApiParam({ name: 'id', type: 'string' })
  @ApiQuery({ name: 'workspaceId', required: false, type: 'string' })
  async deleteAutomation(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('workspaceId') workspaceId?: string,
  ) {
    return this.automationsService.deleteAutomation(userId, id, workspaceId);
  }

  @Post(':id/run')
  @Throttle(5, 60)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Manually trigger an automation immediately' })
  @ApiParam({ name: 'id', type: 'string' })
  @ApiQuery({ name: 'workspaceId', required: false, type: 'string' })
  async runAutomationNow(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('workspaceId') workspaceId?: string,
  ) {
    return this.automationsService.triggerManualRun(userId, id, workspaceId);
  }

  @Get(':id/executions')
  @ApiOperation({ summary: 'List execution history for an automation' })
  @ApiParam({ name: 'id', type: 'string' })
  @ApiQuery({ name: 'workspaceId', required: false, type: 'string' })
  async getExecutions(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('workspaceId') workspaceId?: string,
  ) {
    return this.automationsService.getExecutionHistory(userId, id, workspaceId);
  }
}
