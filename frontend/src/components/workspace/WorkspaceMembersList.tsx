'use client';

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../lib/api-client';
import { WorkspaceMember, WorkspaceRole } from '../../types/kanban.types';
import { ConfirmDialog } from './ConfirmDialog';
import { AddMemberModal } from './AddMemberModal';
import { WorkspaceInvitationsList } from './WorkspaceInvitationsList';
import { Select } from '../ui/Select';
import {
  Crown,
  Shield,
  User,
  Trash2,
  LogOut,
  UserPlus,
  Loader2,
  Calendar,
  AlertCircle,
} from 'lucide-react';

interface WorkspaceMembersListProps {
  workspaceId: string;
  workspaceSlug: string;
  workspaceName?: string;
  currentUserId: string;
  isOwner: boolean;
  isAdmin: boolean;
}

export function WorkspaceMembersList({
  workspaceId,
  workspaceSlug,
  workspaceName,
  currentUserId,
  isOwner,
  isAdmin,
}: WorkspaceMembersListProps) {
  const queryClient = useQueryClient();
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [memberToRemove, setMemberToRemove] = useState<WorkspaceMember | null>(null);
  const [isLeavingSelf, setIsLeavingSelf] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Fetch workspace members
  const { data: members = [], isLoading } = useQuery<WorkspaceMember[]>({
    queryKey: ['workspace-members', workspaceId],
    queryFn: async () => {
      const res = await apiClient.get<WorkspaceMember[]>(`/workspaces/${workspaceId}/members`);
      return res.data;
    },
    enabled: !!workspaceId,
  });

  // Role update mutation (Owner only)
  const updateRoleMutation = useMutation({
    mutationFn: async ({
      memberUserId,
      role,
    }: {
      memberUserId: string;
      role: WorkspaceRole;
    }) => {
      const res = await apiClient.patch(
        `/workspaces/${workspaceId}/members/${memberUserId}`,
        { role },
      );
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workspace-members', workspaceId] });
      queryClient.invalidateQueries({ queryKey: ['workspace', workspaceSlug] });
    },
    onError: (err: any) => {
      setErrorMessage(err?.response?.data?.message || 'Failed to update member role');
    },
  });

  // Remove member mutation
  const removeMemberMutation = useMutation({
    mutationFn: async (memberUserId: string) => {
      await apiClient.delete(`/workspaces/${workspaceId}/members/${memberUserId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workspace-members', workspaceId] });
      queryClient.invalidateQueries({ queryKey: ['workspace', workspaceSlug] });
      queryClient.invalidateQueries({ queryKey: ['available-users', workspaceId] });
      queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      setMemberToRemove(null);
      setIsLeavingSelf(false);
    },
    onError: (err: any) => {
      setErrorMessage(err?.response?.data?.message || 'Failed to remove member');
      setMemberToRemove(null);
      setIsLeavingSelf(false);
    },
  });

  const getRoleBadge = (role: WorkspaceRole) => {
    switch (role) {
      case 'OWNER':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
            <Crown className="h-3 w-3" /> Owner
          </span>
        );
      case 'ADMIN':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/30">
            <Shield className="h-3 w-3" /> Admin
          </span>
        );
      case 'MEMBER':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-500/25">
            <User className="h-3 w-3" /> Member
          </span>
        );
      case 'VIEWER':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
            Viewer
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
    <div className="rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#131722] p-5 sm:p-6 shadow-xs">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">Team Members</h2>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold border border-slate-200 dark:border-slate-700">
              {members.length}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            People who have access to this workspace and its collaborative boards.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {(isOwner || isAdmin) && (
            <button
              onClick={() => setIsAddModalOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs shadow-sm shadow-indigo-600/20 flex items-center gap-1.5 transition-all hover:scale-[1.02] active:scale-[0.98]"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Add Members</span>
            </button>
          )}

          {!isOwner && (
            <button
              onClick={() => setIsLeavingSelf(true)}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 font-semibold text-xs flex items-center gap-1.5 transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Leave Workspace</span>
            </button>
          )}
        </div>
      </div>

      {errorMessage && (
        <div className="mt-4 p-3 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 text-red-600 dark:text-red-400 text-xs flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Member rows */}
      {isLoading ? (
        <div className="py-12 flex flex-col items-center justify-center text-slate-500 text-xs">
          <div className="h-8 w-8 skeleton rounded-full mb-2" />
          <span className="font-medium">Loading workspace members...</span>
        </div>
      ) : members.length === 0 ? (
        <div className="py-12 text-center text-xs text-slate-400">
          No members found in this workspace.
        </div>
      ) : (
        <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800/60">
          {members.map((member) => {
            const isSelf = member.userId === currentUserId;
            const isMemberOwner = member.role === 'OWNER';
            const isMemberAdmin = member.role === 'ADMIN';

            const canRemove =
              !isMemberOwner &&
              ((isOwner && !isSelf) || (isAdmin && !isMemberAdmin && !isSelf));

            const canChangeRole = isOwner && !isMemberOwner;

            return (
              <div
                key={member.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 group"
              >
                {/* User Info */}
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-10 w-10 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-xs font-bold text-white overflow-hidden shrink-0 shadow-2xs">
                    {member.user.avatarUrl ? (
                      <img
                        src={member.user.avatarUrl}
                        alt={member.user.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      member.user.name.slice(0, 2).toUpperCase()
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {member.user.name}
                      </span>
                      {isSelf && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300">
                          You
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {member.user.email}
                    </div>
                  </div>
                </div>

                {/* Role and Actions */}
                <div className="flex items-center gap-3 sm:gap-4 shrink-0 self-end sm:self-auto">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400 hidden md:flex">
                    <Calendar className="h-3 w-3" />
                    <span>
                      Joined{' '}
                      {new Date(member.joinedAt).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </span>
                  </div>

                  {/* Role picker (for Owner) or Badge (for others) */}
                  {canChangeRole ? (
                    <Select
                      size="sm"
                      fullWidth={false}
                      value={member.role}
                      disabled={updateRoleMutation.isPending}
                      onChange={(e) =>
                        updateRoleMutation.mutate({
                          memberUserId: member.userId,
                          role: e.target.value as WorkspaceRole,
                        })
                      }
                      aria-label={`Role for ${member.user.name}`}
                      className="border-slate-300 dark:border-slate-800 text-slate-800 dark:text-slate-200"
                    >
                      <option value="MEMBER">Member</option>
                      <option value="ADMIN">Admin</option>
                      <option value="VIEWER">Viewer</option>
                    </Select>
                  ) : (
                    <div>{getRoleBadge(member.role)}</div>
                  )}

                  {/* Remove Button */}
                  {canRemove && (
                    <button
                      type="button"
                      onClick={() => setMemberToRemove(member)}
                      title="Remove member"
                      className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Members / Send Invitation Modal */}
      {isAddModalOpen && (
        <AddMemberModal
          isOpen={isAddModalOpen}
          workspaceId={workspaceId}
          workspaceSlug={workspaceSlug}
          workspaceName={workspaceName}
          isOwner={isOwner}
          onClose={() => setIsAddModalOpen(false)}
        />
      )}

      {/* Remove Member Confirmation Dialog */}
      {memberToRemove && (
        <ConfirmDialog
          isOpen={!!memberToRemove}
          title="Remove Team Member"
          message={`Are you sure you want to remove ${memberToRemove.user.name} (${memberToRemove.user.email}) from this workspace? They will immediately lose access to all boards and tasks.`}
          confirmText="Remove Member"
          isDestructive={true}
          isLoading={removeMemberMutation.isPending}
          onConfirm={() => removeMemberMutation.mutate(memberToRemove.userId)}
          onCancel={() => setMemberToRemove(null)}
        />
      )}

      {/* Leave Workspace Confirmation Dialog */}
      {isLeavingSelf && (
        <ConfirmDialog
          isOpen={isLeavingSelf}
          title="Leave Workspace"
          message="Are you sure you want to leave this workspace? You will lose access to its boards until another member invites you back."
          confirmText="Yes, Leave Workspace"
          isDestructive={true}
          isLoading={removeMemberMutation.isPending}
          onConfirm={() => removeMemberMutation.mutate(currentUserId)}
          onCancel={() => setIsLeavingSelf(false)}
        />
      )}
    </div>

    {/* Email Invitations Management Section (Owner & Admin) */}
    <WorkspaceInvitationsList
      workspaceId={workspaceId}
      isOwner={isOwner}
      isAdmin={isAdmin}
      onOpenInviteModal={() => setIsAddModalOpen(true)}
    />
    </div>
  );
}
