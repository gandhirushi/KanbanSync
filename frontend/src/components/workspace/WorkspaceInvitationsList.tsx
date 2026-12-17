'use client';

import React, { useMemo, useState } from 'react';
import {
  Mail,
  RefreshCw,
  Ban,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Shield,
  User,
  Eye,
  Loader2,
  UserPlus,
} from 'lucide-react';
import {
  WorkspaceInvitation,
  WorkspaceInvitationStatus,
  WorkspaceRole,
} from '../../types/kanban.types';
import {
  useWorkspaceInvitationsQuery,
  useResendWorkspaceInvitationMutation,
  useRevokeWorkspaceInvitationMutation,
} from '../../hooks/useWorkspaceInvitations';
import { ConfirmDialog } from './ConfirmDialog';

interface WorkspaceInvitationsListProps {
  workspaceId: string;
  isOwner: boolean;
  isAdmin: boolean;
  onOpenInviteModal: () => void;
}

type StatusFilter = 'ALL' | WorkspaceInvitationStatus;

export function WorkspaceInvitationsList({
  workspaceId,
  isOwner,
  isAdmin,
  onOpenInviteModal,
}: WorkspaceInvitationsListProps) {
  const canManage = isOwner || isAdmin;
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [invitationToRevoke, setInvitationToRevoke] =
    useState<WorkspaceInvitation | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [resendingId, setResendingId] = useState<string | null>(null);

  const { data: invitations = [], isLoading } = useWorkspaceInvitationsQuery(
    workspaceId,
    canManage,
  );
  const resendMutation = useResendWorkspaceInvitationMutation(workspaceId);
  const revokeMutation = useRevokeWorkspaceInvitationMutation(workspaceId);

  const counts = useMemo(() => {
    const map: Record<StatusFilter, number> = {
      ALL: invitations.length,
      PENDING: 0,
      ACCEPTED: 0,
      EXPIRED: 0,
      REVOKED: 0,
    };
    invitations.forEach((inv) => {
      map[inv.status] = (map[inv.status] || 0) + 1;
    });
    return map;
  }, [invitations]);

  const filteredInvitations = useMemo(() => {
    if (statusFilter === 'ALL') return invitations;
    return invitations.filter((inv) => inv.status === statusFilter);
  }, [invitations, statusFilter]);

  if (!canManage) {
    return null;
  }

  const handleResend = async (inv: WorkspaceInvitation) => {
    setFeedback(null);
    setResendingId(inv.id);
    try {
      const res = await resendMutation.mutateAsync(inv.id);
      setFeedback({
        type: 'success',
        message: res.simulated
          ? `Invitation regenerated for ${inv.invitedEmail} (SMTP simulation mode active).`
          : `Invitation email resent to ${inv.invitedEmail}.`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message:
          err?.response?.data?.message || 'Failed to resend invitation.',
      });
    } finally {
      setResendingId(null);
    }
  };

  const handleConfirmRevoke = async () => {
    if (!invitationToRevoke) return;
    setFeedback(null);
    try {
      await revokeMutation.mutateAsync(invitationToRevoke.id);
      setFeedback({
        type: 'success',
        message: `Invitation to ${invitationToRevoke.invitedEmail} has been revoked.`,
      });
      setInvitationToRevoke(null);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message:
          err?.response?.data?.message || 'Failed to revoke invitation.',
      });
      setInvitationToRevoke(null);
    }
  };

  const getRoleBadge = (role: WorkspaceRole) => {
    switch (role) {
      case 'ADMIN':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/30">
            <Shield className="h-3 w-3" /> Admin
          </span>
        );
      case 'VIEWER':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
            <Eye className="h-3 w-3" /> Viewer
          </span>
        );
      case 'MEMBER':
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-500/25">
            <User className="h-3 w-3" /> Member
          </span>
        );
    }
  };

  const getStatusBadge = (status: WorkspaceInvitationStatus) => {
    switch (status) {
      case 'PENDING':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
            <Clock className="h-3 w-3" /> Pending
          </span>
        );
      case 'ACCEPTED':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
            <CheckCircle2 className="h-3 w-3" /> Accepted
          </span>
        );
      case 'EXPIRED':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-300/80 dark:border-slate-700">
            <AlertCircle className="h-3 w-3" /> Expired
          </span>
        );
      case 'REVOKED':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30">
            <XCircle className="h-3 w-3" /> Revoked
          </span>
        );
    }
  };

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });

  return (
    <div className="rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#131722] p-5 sm:p-6 shadow-xs">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
              Email Invitations
            </h2>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold border border-slate-200 dark:border-slate-700">
              {invitations.length}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Track pending, accepted, expired, and revoked invitations for this workspace.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenInviteModal}
          className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0c0d12] hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold text-xs flex items-center gap-1.5 transition-all self-start sm:self-auto"
        >
          <Mail className="h-3.5 w-3.5 text-indigo-500" />
          <span>Send Invitation</span>
        </button>
      </div>

      {/* Filter Pills */}
      <div className="mt-4 flex flex-wrap items-center gap-1.5">
        {(
          [
            { key: 'ALL', label: 'All' },
            { key: 'PENDING', label: 'Pending' },
            { key: 'ACCEPTED', label: 'Accepted' },
            { key: 'EXPIRED', label: 'Expired' },
            { key: 'REVOKED', label: 'Revoked' },
          ] as Array<{ key: StatusFilter; label: string }>
        ).map((tab) => {
          const active = statusFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all flex items-center gap-1.5 ${
                active
                  ? 'bg-indigo-50 dark:bg-indigo-500/15 border-indigo-200 dark:border-indigo-500/30 text-indigo-700 dark:text-indigo-300'
                  : 'bg-slate-50 dark:bg-[#0c0d12] border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <span>{tab.label}</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-md bg-white/80 dark:bg-slate-800 text-slate-500 dark:text-slate-300 font-bold">
                {counts[tab.key]}
              </span>
            </button>
          );
        })}
      </div>

      {feedback && (
        <div
          className={`mt-4 p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/20 text-emerald-700 dark:text-emerald-300'
              : 'bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/20 text-red-600 dark:text-red-400'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-[11px] font-semibold opacity-75 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Invitation Rows */}
      {isLoading ? (
        <div className="py-10 flex flex-col items-center justify-center text-slate-500 text-xs">
          <Loader2 className="h-5 w-5 animate-spin text-indigo-500 mb-2" />
          <span>Loading invitations...</span>
        </div>
      ) : filteredInvitations.length === 0 ? (
        <div className="py-10 text-center">
          <div className="h-10 w-10 rounded-2xl bg-slate-100 dark:bg-slate-800/80 text-slate-400 flex items-center justify-center mx-auto mb-2.5">
            <Mail className="h-5 w-5" />
          </div>
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            {statusFilter === 'ALL'
              ? 'No invitations sent yet'
              : `No ${statusFilter.toLowerCase()} invitations`}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5 mb-3">
            Invite team members via email to collaborate in this workspace.
          </p>
          {statusFilter === 'ALL' && (
            <button
              type="button"
              onClick={onOpenInviteModal}
              className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm shadow-indigo-600/20"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Invite Teammate
            </button>
          )}
        </div>
      ) : (
        <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800/60">
          {filteredInvitations.map((inv) => {
            const isPending = inv.status === 'PENDING';
            const isExpired = inv.status === 'EXPIRED';
            const canResend =
              (isPending || isExpired) &&
              (inv.role !== 'ADMIN' || isOwner);

            return (
              <div
                key={inv.id}
                className="py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="h-9 w-9 rounded-full bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200/60 dark:border-indigo-500/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0 mt-0.5">
                    <Mail className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white break-all">
                        {inv.invitedEmail}
                      </span>
                      {getRoleBadge(inv.role)}
                      {getStatusBadge(inv.status)}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>Sent {formatDate(inv.createdAt)}</span>
                      <span>&bull;</span>
                      <span>
                        {inv.status === 'ACCEPTED' && inv.acceptedAt
                          ? `Accepted ${formatDate(inv.acceptedAt)}`
                          : `Expires ${formatDate(inv.expiresAt)}`}
                      </span>
                      {inv.invitedBy?.name && (
                        <>
                          <span>&bull;</span>
                          <span>By {inv.invitedBy.name}</span>
                        </>
                      )}
                    </div>
                    {inv.personalMessage && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 italic line-clamp-1">
                        &ldquo;{inv.personalMessage}&rdquo;
                      </p>
                    )}
                  </div>
                </div>

                {/* Actions */}
                {(isPending || isExpired) && (
                  <div className="flex items-center gap-2 shrink-0 self-end lg:self-auto">
                    {canResend && (
                      <button
                        type="button"
                        disabled={resendingId === inv.id}
                        onClick={() => handleResend(inv)}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0c0d12] hover:bg-indigo-50 dark:hover:bg-indigo-500/15 hover:border-indigo-200 dark:hover:border-indigo-500/30 text-slate-700 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-indigo-300 text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50"
                      >
                        {resendingId === inv.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3 w-3" />
                        )}
                        <span>Resend</span>
                      </button>
                    )}

                    {isPending && (
                      <button
                        type="button"
                        disabled={revokeMutation.isPending}
                        onClick={() => setInvitationToRevoke(inv)}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-500/10 hover:border-rose-200 dark:hover:border-rose-500/30 text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50"
                      >
                        <Ban className="h-3 w-3" />
                        <span>Revoke</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Revoke Confirmation Dialog */}
      {invitationToRevoke && (
        <ConfirmDialog
          isOpen={!!invitationToRevoke}
          title="Revoke Workspace Invitation"
          message={`Are you sure you want to revoke the pending invitation sent to ${invitationToRevoke.invitedEmail}? The invitation link will immediately stop working.`}
          confirmText="Revoke Invitation"
          isDestructive={true}
          isLoading={revokeMutation.isPending}
          onConfirm={handleConfirmRevoke}
          onCancel={() => setInvitationToRevoke(null)}
        />
      )}
    </div>
  );
}
