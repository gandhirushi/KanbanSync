import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Query,
  ParseUUIDPipe,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiParam,
  ApiQuery,
  ApiResponse,
} from '@nestjs/swagger';
import { WorkspaceInvitationsService } from './workspace-invitations.service';
import { CreateWorkspaceInvitationDto } from './dto/create-workspace-invitation.dto';
import { AcceptWorkspaceInvitationDto } from './dto/accept-workspace-invitation.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { Throttle } from '../common/decorators/throttle.decorator';
import { RequireWorkspaceRoles } from '../common/decorators/workspace-roles.decorator';
import { WorkspaceRolesGuard } from './guards/workspace-roles.guard';
import { WorkspaceRole } from '../shared/enums/workspace-role.enum';

@ApiTags('Workspace Invitations')
@ApiBearerAuth()
@Controller('workspaces/:id/invitations')
export class WorkspaceInvitationsController {
  constructor(
    private readonly invitationsService: WorkspaceInvitationsService,
  ) {}

  @Post()
  @UseGuards(WorkspaceRolesGuard)
  @RequireWorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN)
  @Throttle(30, 60)
  @ApiOperation({
    summary: 'Send an email invitation to join a workspace (Owner or Admin)',
  })
  @ApiParam({ name: 'id', description: 'Workspace UUID' })
  @ApiResponse({ status: 201, description: 'Invitation sent successfully' })
  @ApiResponse({ status: 403, description: 'Insufficient permissions' })
  @ApiResponse({ status: 409, description: 'Duplicate pending invite or existing member' })
  async createInvitation(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) workspaceId: string,
    @Body() dto: CreateWorkspaceInvitationDto,
  ) {
    return this.invitationsService.createInvitation(workspaceId, userId, dto);
  }

  @Get()
  @UseGuards(WorkspaceRolesGuard)
  @RequireWorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN)
  @ApiOperation({
    summary: 'List all workspace invitations (Owner or Admin)',
  })
  @ApiParam({ name: 'id', description: 'Workspace UUID' })
  async listInvitations(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) workspaceId: string,
  ) {
    return this.invitationsService.listInvitations(workspaceId, userId);
  }

  @Post(':invitationId/resend')
  @UseGuards(WorkspaceRolesGuard)
  @RequireWorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  @Throttle(20, 60)
  @ApiOperation({
    summary: 'Resend a pending or expired invitation with a new 7-day token',
  })
  @ApiParam({ name: 'id', description: 'Workspace UUID' })
  @ApiParam({ name: 'invitationId', description: 'Invitation UUID' })
  async resendInvitation(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) workspaceId: string,
    @Param('invitationId', ParseUUIDPipe) invitationId: string,
  ) {
    return this.invitationsService.resendInvitation(
      workspaceId,
      invitationId,
      userId,
    );
  }

  @Delete(':invitationId')
  @UseGuards(WorkspaceRolesGuard)
  @RequireWorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Revoke a pending workspace invitation (Owner or Admin)',
  })
  @ApiParam({ name: 'id', description: 'Workspace UUID' })
  @ApiParam({ name: 'invitationId', description: 'Invitation UUID' })
  async revokeInvitation(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) workspaceId: string,
    @Param('invitationId', ParseUUIDPipe) invitationId: string,
  ) {
    return this.invitationsService.revokeInvitation(
      workspaceId,
      invitationId,
      userId,
    );
  }
}

@ApiTags('Invitations')
@Controller('invitations')
export class InvitationsController {
  constructor(
    private readonly invitationsService: WorkspaceInvitationsService,
  ) {}

  @Public()
  @Throttle(40, 60)
  @Get('preview')
  @ApiOperation({
    summary: 'Validate and preview a workspace invitation token',
  })
  @ApiQuery({ name: 'token', required: true, description: 'Invitation token' })
  async previewInvitation(@Query('token') token: string) {
    return this.invitationsService.previewInvitation(token);
  }

  @ApiBearerAuth()
  @Throttle(20, 60)
  @Post('accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Accept a workspace invitation for the authenticated user',
  })
  async acceptInvitation(
    @CurrentUser('id') userId: string,
    @Body() dto: AcceptWorkspaceInvitationDto,
  ) {
    return this.invitationsService.acceptInvitation(dto.token, userId);
  }
}
