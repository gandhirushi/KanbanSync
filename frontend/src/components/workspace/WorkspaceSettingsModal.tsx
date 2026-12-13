'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../lib/api-client';
import { Workspace, WorkspaceMember } from '../../types/kanban.types';
import { TransferOwnershipModal } from './TransferOwnershipModal';
import { ConfirmDialog } from './ConfirmDialog';
import {
  Settings,
  X,
  Crown,
  Trash2,
  Save,
  Loader2,
  AlertCircle,
  CheckCircle2,
  FolderGit2,
} from 'lucide-react';

interface WorkspaceSettingsModalProps {
  isOpen: boolean;
  workspace: Workspace;
  currentUserId: string;
  isOwner: boolean;
  isAdmin: boolean;
  onClose: () => void;
}

export function WorkspaceSettingsModal({
  isOpen,
  workspace,
  currentUserId,
  isOwner,
  isAdmin,
  onClose,
}: WorkspaceSettingsModalProps) {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [name, setName] = useState(workspace.name);
  const [description, setDescription] = useState(workspace.description || '');
  const [repoLocalPath, setRepoLocalPath] = useState(
    workspace.repositoryConfig?.localPath || '',
  );
  const [repoLabel, setRepoLabel] = useState(
    workspace.repositoryConfig?.label || '',
  );
  const [verifyOutcome, setVerifyOutcome] = useState<{
    resolvedPath: string;
    hasGit: boolean;
    branch: string | null;
    trackingMode: 'git' | 'snapshot';
  } | null>(null);
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const verifyRepoMutation = useMutation({
    mutationFn: async (localPath: string) => {
      const res = await apiClient.post<{
        resolvedPath: string;
        hasGit: boolean;
        branch: string | null;
        trackingMode: 'git' | 'snapshot';
      }>(`/workspaces/${workspace.id}/repository/verify`, { localPath });
      return res.data;
    },
    onSuccess: (res) => {
      setErrorMessage(null);
      setVerifyOutcome(res);
      setRepoLocalPath(res.resolvedPath);
    },
    onError: (err: any) => {
      setVerifyOutcome(null);
      setErrorMessage(
        err?.response?.data?.message || 'Unable to verify local directory path.',
      );
    },
  });

  const updateMutation = useMutation({
    mutationFn: async (data: {
      name: string;
      description?: string;
      repositoryConfig?: { localPath: string; label?: string | null } | null;
    }) => {
      const res = await apiClient.patch(`/workspaces/${workspace.id}`, data);
      return res.data;
    },
    onSuccess: (updatedWs: any) => {
      queryClient.invalidateQueries({ queryKey: ['workspace', workspace.slug] });
      queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      setSuccessMessage('Workspace updated successfully!');
      setTimeout(() => setSuccessMessage(null), 2500);
    },
    onError: (err: any) => {
      setErrorMessage(err?.response?.data?.message || 'Failed to update workspace');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      await apiClient.delete(`/workspaces/${workspace.id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      router.push('/workspaces');
    },
    onError: (err: any) => {
      setErrorMessage(err?.response?.data?.message || 'Failed to delete workspace');
      setIsDeleteConfirmOpen(false);
    },
  });

  const handleUpdate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setErrorMessage(null);
    const trimmedPath = repoLocalPath.trim();
    updateMutation.mutate({
      name,
      description,
      repositoryConfig: trimmedPath
        ? {
            localPath: trimmedPath,
            label: repoLabel.trim() || null,
          }
        : null,
    });
  };

  if (!isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-150">
        <div className="bg-white dark:bg-[#131722] border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-lg p-6 shadow-2xl animate-in zoom-in-95 duration-150 flex flex-col max-h-[90vh]">
          {/* Header */}
          <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200/60 dark:border-indigo-500/20 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                <Settings className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">Workspace Settings</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Manage workspace details, owner access, and preferences.
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto py-4 space-y-5 custom-scrollbar">
            {errorMessage && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 text-red-600 dark:text-red-400 text-xs flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            {successMessage && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{successMessage}</span>
              </div>
            )}

            {/* Owner Details Card */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-200/80 dark:border-slate-800/80 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Crown className="h-3.5 w-3.5 text-amber-500" /> Workspace Owner
                </span>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => setIsTransferModalOpen(true)}
                    className="text-xs text-amber-600 hover:text-amber-700 dark:text-amber-400 dark:hover:text-amber-300 font-semibold transition-colors"
                  >
                    Transfer Ownership
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center text-xs font-bold text-white overflow-hidden shrink-0 shadow-2xs">
                  {workspace.owner?.avatarUrl ? (
                    <img
                      src={workspace.owner.avatarUrl}
                      alt={workspace.owner.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    workspace.owner?.name?.slice(0, 2).toUpperCase() || 'OW'
                  )}
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    {workspace.owner?.name || 'Workspace Creator'}
                    {isOwner && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300 border border-amber-200 dark:border-amber-500/25 font-semibold">
                        You
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{workspace.owner?.email}</div>
                </div>
              </div>
            </div>

            {/* Edit Workspace Form */}
            {(isOwner || isAdmin) && (
              <form onSubmit={handleUpdate} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-700 dark:text-slate-300 mb-1.5">
                    Workspace Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0c0d12] border border-slate-300 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 transition-all font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-700 dark:text-slate-300 mb-1.5">
                    Description
                  </label>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Workspace purpose or project goals"
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0c0d12] border border-slate-300 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 transition-all"
                  />
                </div>

                {/* Local Codebase Repository Binding */}
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-200/80 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                      <FolderGit2 className="h-4 w-4 text-indigo-500" />
                      Local Codebase Directory
                    </span>
                    <span className="text-[10px] text-slate-400">
                      For AI Research (No GitHub required)
                    </span>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Local Project Folder Path
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={repoLocalPath}
                        onChange={(e) => {
                          setRepoLocalPath(e.target.value);
                          setVerifyOutcome(null);
                        }}
                        placeholder="e.g. d:\Office\kanban"
                        className="flex-1 px-3 py-2 bg-white dark:bg-[#131722] border border-slate-300 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                      />
                      <button
                        type="button"
                        disabled={!repoLocalPath.trim() || verifyRepoMutation.isPending}
                        onClick={() => verifyRepoMutation.mutate(repoLocalPath.trim())}
                        className="px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-xs font-semibold hover:bg-indigo-100 dark:hover:bg-indigo-500/20 disabled:opacity-50 shrink-0"
                      >
                        {verifyRepoMutation.isPending ? 'Checking...' : 'Verify Path'}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Project Label <span className="text-slate-400 font-normal">(Optional)</span>
                    </label>
                    <input
                      type="text"
                      value={repoLabel}
                      onChange={(e) => setRepoLabel(e.target.value)}
                      placeholder="e.g. Kanban Monorepo"
                      className="w-full px-3 py-2 bg-white dark:bg-[#131722] border border-slate-300 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                    />
                  </div>

                  {verifyOutcome && (
                    <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-[11px] text-emerald-700 dark:text-emerald-300">
                      {verifyOutcome.hasGit ? (
                        <>
                          Verified local Git repository
                          {verifyOutcome.branch ? ` (branch: ${verifyOutcome.branch})` : ''}. Commit history, diffs, and local uncommitted changes will be analyzed.
                        </>
                      ) : (
                        <>
                          Verified local folder (no <code>.git</code> found). Local Snapshot &amp; Diff tracking will be used automatically without requiring GitHub.
                        </>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={updateMutation.isPending}
                    className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs shadow-md shadow-indigo-600/20 flex items-center gap-1.5 disabled:opacity-50 transition-all hover:scale-[1.02] active:scale-[0.98]"
                  >
                    {updateMutation.isPending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    Save Changes
                  </button>
                </div>
              </form>
            )}

            {/* Danger Zone: Delete Workspace (Owner only) */}
            {isOwner && (
              <div className="pt-4 border-t border-rose-200 dark:border-rose-500/20">
                <h3 className="text-xs font-bold text-rose-600 dark:text-rose-400 uppercase tracking-wider mb-2">
                  Danger Zone
                </h3>
                <div className="p-4 rounded-2xl border border-rose-200 dark:border-rose-500/20 bg-rose-50/50 dark:bg-rose-500/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white">Delete this workspace</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Permanently removes all boards, tasks, columns, and team memberships.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsDeleteConfirmOpen(true)}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs shadow-md shadow-rose-600/20 flex items-center gap-1.5 self-start sm:self-auto shrink-0 transition-all hover:scale-[1.02] active:scale-[0.98]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete Workspace
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Transfer Ownership Modal */}
      {isTransferModalOpen && (
        <TransferOwnershipModal
          isOpen={isTransferModalOpen}
          workspaceId={workspace.id}
          workspaceSlug={workspace.slug}
          currentOwnerId={workspace.ownerId}
          members={workspace.members || []}
          onClose={() => setIsTransferModalOpen(false)}
        />
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={isDeleteConfirmOpen}
        title="Delete Workspace"
        message={`Are you sure you want to permanently delete "${workspace.name}"? This will delete all boards, columns, and task data. This action cannot be undone.`}
        confirmText="Yes, Delete Workspace"
        isDestructive={true}
        isLoading={deleteMutation.isPending}
        onConfirm={() => deleteMutation.mutate()}
        onCancel={() => setIsDeleteConfirmOpen(false)}
      />
    </>
  );
}
