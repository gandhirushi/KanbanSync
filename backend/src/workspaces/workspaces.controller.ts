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
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiQuery,
  ApiResponse,
  ApiParam,
} from '@nestjs/swagger';
import { WorkspacesService } from './workspaces.service';
import { CreateWorkspaceDto } from './dto/create-workspace.dto';
import {
  UpdateWorkspaceDto,
  VerifyWorkspaceRepositoryDto,
} from './dto/update-workspace.dto';
import { AddWorkspaceMemberDto } from './dto/add-member.dto';
import { UpdateMemberRoleDto } from './dto/update-member-role.dto';
import { TransferOwnershipDto } from './dto/transfer-ownership.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequireWorkspaceRoles } from '../common/decorators/workspace-roles.decorator';
import { WorkspaceRolesGuard } from './guards/workspace-roles.guard';
import { WorkspaceRole } from '../shared/enums/workspace-role.enum';

@ApiTags('Workspaces')
@ApiBearerAuth()
@Controller('workspaces')
export class WorkspacesController {
  constructor(private readonly workspacesService: WorkspacesService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new workspace with caller as owner' })
  @ApiResponse({ status: 201, description: 'Workspace created successfully' })
  @ApiResponse({ status: 409, description: 'Workspace slug already in use' })
  async create(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateWorkspaceDto,
  ) {
    return this.workspacesService.create(userId, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List all workspaces accessible to the current user' })
  async findAll(@CurrentUser('id') userId: string) {
    return this.workspacesService.findAllForUser(userId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get workspace details by UUID or slug' })
  @ApiParam({ name: 'id', description: 'Workspace UUID or slug' })
  async findOne(
    @CurrentUser('id') userId: string,
    @Param('id') identifier: string,
  ) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      identifier,
    );
    if (isUuid) {
      return this.workspacesService.findById(identifier, userId);
    }
    return this.workspacesService.findBySlug(identifier, userId);
  }

  @Get(':id/members')
  @ApiOperation({ summary: 'Get all members of the workspace with roles' })
  @ApiParam({ name: 'id', description: 'Workspace UUID' })
  async getMembers(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) workspaceId: string,
  ) {
    return this.workspacesService.getMembers(workspaceId, userId);
  }

  @Get(':id/available-users')
  @ApiOperation({
    summary: 'Search registered users who are not yet members of this workspace',
  })
  @ApiParam({ name: 'id', description: 'Workspace UUID' })
  @ApiQuery({ name: 'q', required: false, description: 'Search query for name or email' })
  async searchAvailableUsers(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) workspaceId: string,
    @Query('q') query?: string,
  ) {
    return this.workspacesService.searchAvailableUsers(workspaceId, userId, query);
  }

  @Post(':id/members')
  @UseGuards(WorkspaceRolesGuard)
  @RequireWorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN)
  @ApiOperation({
    summary: 'Add one or multiple members to workspace (Owner or Admin)',
  })
  async addMembers(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) workspaceId: string,
    @Body() dto: AddWorkspaceMemberDto,
  ) {
    return this.workspacesService.addMembers(workspaceId, userId, dto);
  }

  @Patch(':id/members/:memberUserId')
  @UseGuards(WorkspaceRolesGuard)
  @RequireWorkspaceRoles(WorkspaceRole.OWNER)
  @ApiOperation({
    summary: 'Update member role (Workspace Owner only)',
  })
  async updateMemberRole(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) workspaceId: string,
    @Param('memberUserId', ParseUUIDPipe) memberUserId: string,
    @Body() dto: UpdateMemberRoleDto,
  ) {
    return this.workspacesService.updateMemberRole(
      workspaceId,
      memberUserId,
      dto.role,
      userId,
    );
  }

  @Delete(':id/members/:memberUserId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Remove member or leave workspace (Owner/Admin or self)',
  })
  async removeMember(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) workspaceId: string,
    @Param('memberUserId', ParseUUIDPipe) memberUserId: string,
  ) {
    await this.workspacesService.removeMember(workspaceId, memberUserId, userId);
    return { message: 'Member removed successfully' };
  }

  @Post(':id/transfer-ownership')
  @UseGuards(WorkspaceRolesGuard)
  @RequireWorkspaceRoles(WorkspaceRole.OWNER)
  @ApiOperation({
    summary: 'Transfer workspace ownership to another member (Workspace Owner only)',
  })
  async transferOwnership(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) workspaceId: string,
    @Body() dto: TransferOwnershipDto,
  ) {
    return this.workspacesService.transferOwnership(workspaceId, userId, dto);
  }

  @Patch(':id')
  @UseGuards(WorkspaceRolesGuard)
  @RequireWorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN)
  @ApiOperation({
    summary: 'Update workspace details (Owner or Admin)',
  })
  async update(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateWorkspaceDto,
  ) {
    return this.workspacesService.update(id, userId, dto);
  }

  @Post(':id/repository/verify')
  @UseGuards(WorkspaceRolesGuard)
  @RequireWorkspaceRoles(WorkspaceRole.OWNER, WorkspaceRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Verify a local project directory path for this workspace (Owner or Admin)',
  })
  async verifyRepository(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VerifyWorkspaceRepositoryDto,
  ) {
    return this.workspacesService.verifyLocalRepository(id, userId, dto.localPath);
  }

  @Delete(':id')
  @UseGuards(WorkspaceRolesGuard)
  @RequireWorkspaceRoles(WorkspaceRole.OWNER)
  @ApiOperation({
    summary: 'Delete a workspace (Workspace Owner only)',
  })
  async delete(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.workspacesService.delete(id, userId);
    return { message: 'Workspace deleted successfully' };
  }
}
