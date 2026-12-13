import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  Body,
  UseGuards,
  ParseUUIDPipe,
  Res,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { WorkspaceRolesGuard } from '../workspaces/guards/workspace-roles.guard';
import { RequireWorkspaceRoles } from '../common/decorators/workspace-roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { WorkspaceRole } from '../shared/enums/workspace-role.enum';
import { ReportsService } from './reports.service';
import { ReportsPdfService } from './reports-pdf.service';
import { ReportsSchedulerService } from './reports-scheduler.service';
import { GetReportQueryDto } from './dto/get-report-query.dto';
import { ShareReportDto } from './dto/share-report.dto';
import { CreateReportSnapshotDto } from './dto/create-report-snapshot.dto';
import { ListReportSnapshotsQueryDto } from './dto/list-report-snapshots-query.dto';

@ApiTags('Reports')
@ApiBearerAuth()
@UseGuards(WorkspaceRolesGuard)
@Controller('workspaces/:workspaceId/reports')
export class ReportsController {
  constructor(
    private readonly reportsService: ReportsService,
    private readonly reportsPdfService: ReportsPdfService,
    private readonly reportsSchedulerService: ReportsSchedulerService,
  ) {}

  @Get()
  @RequireWorkspaceRoles(
    WorkspaceRole.OWNER,
    WorkspaceRole.ADMIN,
    WorkspaceRole.MEMBER,
    WorkspaceRole.VIEWER,
  )
  @ApiOperation({ summary: 'Get workspace analytics report for Daily, Weekly, Monthly, or Custom period' })
  @ApiParam({ name: 'workspaceId', type: 'string' })
  @ApiResponse({ status: 200, description: 'Report metrics returned successfully' })
  async getReport(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Query() query: GetReportQueryDto,
  ) {
    return this.reportsService.getReport(workspaceId, {
      period: query.period,
      boardId: query.boardId,
      referenceDate: query.referenceDate,
      startDate: query.startDate,
      endDate: query.endDate,
    });
  }

  @Post('snapshots')
  @RequireWorkspaceRoles(
    WorkspaceRole.OWNER,
    WorkspaceRole.ADMIN,
    WorkspaceRole.MEMBER,
  )
  @ApiOperation({ summary: 'Create a point-in-time snapshot of the current report' })
  @ApiParam({ name: 'workspaceId', type: 'string' })
  @ApiResponse({ status: 201, description: 'Report snapshot created successfully' })
  async createSnapshot(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Body() dto: CreateReportSnapshotDto,
  ) {
    return this.reportsService.createSnapshot(workspaceId, dto);
  }

  @Get('snapshots')
  @RequireWorkspaceRoles(
    WorkspaceRole.OWNER,
    WorkspaceRole.ADMIN,
    WorkspaceRole.MEMBER,
    WorkspaceRole.VIEWER,
  )
  @ApiOperation({ summary: 'List previously saved report snapshots for a workspace' })
  @ApiParam({ name: 'workspaceId', type: 'string' })
  @ApiResponse({ status: 200, description: 'Report snapshots returned successfully' })
  async listSnapshots(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Query() query: ListReportSnapshotsQueryDto,
  ) {
    return this.reportsService.listSnapshots(workspaceId, query.boardId);
  }

  @Get('snapshots/:snapshotId')
  @RequireWorkspaceRoles(
    WorkspaceRole.OWNER,
    WorkspaceRole.ADMIN,
    WorkspaceRole.MEMBER,
    WorkspaceRole.VIEWER,
  )
  @ApiOperation({ summary: 'Open a saved report snapshot and return its stored data' })
  @ApiParam({ name: 'workspaceId', type: 'string' })
  @ApiParam({ name: 'snapshotId', type: 'string' })
  @ApiResponse({ status: 200, description: 'Report snapshot returned successfully' })
  async getSnapshot(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('snapshotId', ParseUUIDPipe) snapshotId: string,
  ) {
    return this.reportsService.getSnapshotById(workspaceId, snapshotId);
  }

  @Get('export/pdf')
  @RequireWorkspaceRoles(
    WorkspaceRole.OWNER,
    WorkspaceRole.ADMIN,
    WorkspaceRole.MEMBER,
    WorkspaceRole.VIEWER,
  )
  @ApiOperation({ summary: 'Export workspace report as a downloadable PDF document' })
  @ApiParam({ name: 'workspaceId', type: 'string' })
  async exportPdf(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Query() query: GetReportQueryDto,
    @Res() res: Response,
  ) {
    const report = await this.reportsService.getReport(workspaceId, {
      period: query.period,
      boardId: query.boardId,
      referenceDate: query.referenceDate,
      startDate: query.startDate,
      endDate: query.endDate,
    });

    const pdfBuffer = await this.reportsPdfService.generatePdfBuffer(report);
    const safeSlug = report.workspace.slug.replace(/[^a-z0-9-_]/gi, '-');
    const filename = `kanban-report-${safeSlug}-${report.period.type.toLowerCase()}-${report.period.key}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    res.send(pdfBuffer);
  }

  @Post('share')
  @RequireWorkspaceRoles(
    WorkspaceRole.OWNER,
    WorkspaceRole.ADMIN,
    WorkspaceRole.MEMBER,
  )
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Share workspace report asynchronously via email to multiple recipients' })
  @ApiParam({ name: 'workspaceId', type: 'string' })
  @ApiResponse({ status: 202, description: 'Report email delivery queued' })
  async shareReport(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @CurrentUser() user: { id: string; name?: string; email?: string },
    @Body() dto: ShareReportDto,
  ) {
    // Validate period resolves cleanly before queuing
    await this.reportsService.getReport(workspaceId, {
      period: dto.period,
      boardId: dto.boardId,
      referenceDate: dto.referenceDate,
      startDate: dto.startDate,
      endDate: dto.endDate,
    });

    const dispatch = await this.reportsSchedulerService.enqueueShareReportEmail({
      workspaceId,
      boardId: dto.boardId,
      senderName: user?.name || user?.email || 'Workspace Member',
      period: dto.period,
      referenceDate: dto.referenceDate,
      startDate: dto.startDate,
      endDate: dto.endDate,
      recipients: dto.recipients,
      subject: dto.subject,
      customMessage: dto.customMessage,
    });

    return {
      queued: dispatch.queued,
      recipientCount: dispatch.recipientCount,
      smtpConfigured: dispatch.smtpConfigured,
      message: dispatch.smtpConfigured
        ? `Report queued for individual delivery to ${dispatch.recipientCount} recipient${dispatch.recipientCount > 1 ? 's' : ''}.`
        : `Report queued in local simulation mode (${dispatch.recipientCount} recipient${dispatch.recipientCount > 1 ? 's' : ''}). Configure SMTP_HOST to send live emails.`,
    };
  }
}
