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
  CaptureCodebaseSnapshotDto,
  CreateProjectSummaryDto,
  TestCustomScriptDto,
  ToggleProjectSummaryDto,
  UpdateProjectSummaryDto,
} from './dto/project-summary.dto';
import { ProjectSummaryService } from './project-summary.service';

@ApiTags('Project Summary')
@ApiBearerAuth()
@Controller('project-summaries')
export class ProjectSummaryController {
  constructor(private readonly summaryService: ProjectSummaryService) {}

  @Get('capabilities')
  @ApiOperation({
    summary: 'Get supported custom script runtimes and sandbox capabilities',
  })
  getCapabilities() {
    return this.summaryService.getCapabilities();
  }

  @Post('scripts/test')
  @Throttle(15, 60)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Execute a custom script in the isolated sandbox against workspace data',
  })
  testScript(
    @CurrentUser('id') userId: string,
    @Body() dto: TestCustomScriptDto,
  ) {
    return this.summaryService.testCustomScript(userId, dto);
  }

  @Post('codebase/snapshot')
  @Throttle(10, 60)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Capture a local codebase snapshot for the workspace',
  })
  captureCodebaseSnapshot(
    @CurrentUser('id') userId: string,
    @Body() dto: CaptureCodebaseSnapshotDto,
  ) {
    return this.summaryService.captureCodebaseSnapshot(userId, dto.workspaceId);
  }

  @Get()
  @ApiOperation({ summary: 'List accessible Project Summary cards' })
  @ApiQuery({ name: 'workspaceId', required: false, type: 'string' })
  listSummaries(
    @CurrentUser('id') userId: string,
    @Query('workspaceId') workspaceId?: string,
  ) {
    return this.summaryService.listSummaries(userId, workspaceId);
  }

  @Post()
  @Throttle(15, 60)
  @ApiOperation({ summary: 'Create a new Project Summary card' })
  createSummary(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateProjectSummaryDto,
  ) {
    return this.summaryService.createSummary(userId, dto);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get Project Summary details, generated content, and run history',
  })
  @ApiParam({ name: 'id', type: 'string' })
  @ApiQuery({ name: 'executionId', required: false, type: 'string' })
  getSummaryDetail(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('executionId') executionId?: string,
  ) {
    return this.summaryService.getSummaryDetail(userId, id, executionId);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a Project Summary card' })
  @ApiParam({ name: 'id', type: 'string' })
  updateSummary(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProjectSummaryDto,
  ) {
    return this.summaryService.updateSummary(userId, id, dto);
  }

  @Patch(':id/toggle')
  @ApiOperation({ summary: 'Enable or disable a Project Summary card' })
  @ApiParam({ name: 'id', type: 'string' })
  toggleSummary(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ToggleProjectSummaryDto,
  ) {
    return this.summaryService.toggleSummary(userId, id, dto.isEnabled);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a Project Summary card' })
  @ApiParam({ name: 'id', type: 'string' })
  deleteSummary(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.summaryService.deleteSummary(userId, id);
  }

  @Post(':id/run')
  @Throttle(6, 60)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Generate Project Summary immediately (Run Now)' })
  @ApiParam({ name: 'id', type: 'string' })
  runSummaryNow(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.summaryService.runSummaryNow(userId, id);
  }
}
