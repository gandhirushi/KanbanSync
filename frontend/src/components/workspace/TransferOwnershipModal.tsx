'use client';

import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../lib/api-client';
import { WorkspaceMember } from '../../types/kanban.types';
import { Crown, AlertTriangle, Loader2, X, Check } from 'lucide-react';

interface TransferOwnershipModalProps {
  isOpen: boolean;
  workspaceId: string;
  workspaceSlug: string;
  currentOwnerId: string;
  members: WorkspaceMember[];
  onClose: () => void;
  onSuccess?: () => void;
}

export function TransferOwnershipModal({
  isOpen,
  workspaceId,
  workspaceSlug,
  currentOwnerId,
  members,
  onClose,
  onSuccess,
}: TransferOwnershipModalProps) {
  const queryClient = useQueryClient();
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  // Eligible members: all members except current owner
  const eligibleMembers = members.filter((m) => m.userId !== currentOwnerId);

  const transferMutation = useMutation({
    mutationFn: async (newOwnerId: string) => {
      const res = await apiClient.post(`/workspaces/${workspaceId}/transfer-ownership`, {
        newOwnerId,
      });
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workspace', workspaceSlug] });
      queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      queryClient.invalidateQueries({ queryKey: ['workspace-members', workspaceId] });
      onClose();
      if (onSuccess) onSuccess();
    },
    onError: (err: any) => {
      setError(err?.response?.data?.message || 'Failed to transfer ownership');
    },
  });

  const handleTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserId) {
      setError('Please select a team member to become the new owner.');
      return;
    }
    transferMutation.mutate(selectedUserId);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div className="bg-white dark:bg-[#131722] border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-md p-6 shadow-2xl animate-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600 dark:text-amber-400">
              <Crown className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Transfer Workspace Ownership</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Designate another team member as the workspace owner.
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

        {/* Warning banner */}
        <div className="mt-4 p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <div className="leading-relaxed">
            <span className="font-bold block text-amber-900 dark:text-amber-100 mb-0.5">Irreversible Action</span>
            Transferring ownership grants full authority over workspace settings and member roles to the chosen member. Your role will become Admin.
          </div>
        </div>

        {error && (
          <div className="mt-4 p-3 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 text-red-600 dark:text-red-400 text-xs">
            {error}
          </div>
        )}

        {eligibleMembers.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No other members found in this workspace. Please add team members first before transferring ownership.
          </div>
        ) : (
          <form onSubmit={handleTransfer} className="mt-4 space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-700 dark:text-slate-300 mb-2">
                Select New Owner
              </label>
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1 custom-scrollbar">
                {eligibleMembers.map((m) => {
                  const isSelected = selectedUserId === m.userId;
                  return (
                    <div
                      key={m.id}
                      onClick={() => {
                        setSelectedUserId(m.userId);
                        setError(null);
                      }}
                      className={`p-3 rounded-2xl border flex items-center justify-between cursor-pointer transition-all ${
                        isSelected
                          ? 'bg-amber-50 dark:bg-amber-500/15 border-amber-300 dark:border-amber-500/40 text-slate-900 dark:text-white shadow-xs'
                          : 'bg-slate-50 dark:bg-[#0c0d12] border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800/40 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 truncate">
                        <div className="h-8 w-8 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-xs font-bold text-white overflow-hidden shrink-0 shadow-xs">
                          {m.user.avatarUrl ? (
                            <img
                              src={m.user.avatarUrl}
                              alt={m.user.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            m.user.name.slice(0, 2).toUpperCase()
                          )}
                        </div>
                        <div className="truncate">
                          <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{m.user.name}</div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">{m.user.email}</div>
                        </div>
                      </div>

                      <div
                        className={`h-4 w-4 rounded-full border flex items-center justify-center ${
                          isSelected
                            ? 'bg-amber-500 border-amber-500 text-white'
                            : 'border-slate-300 dark:border-slate-700'
                        }`}
                      >
                        {isSelected && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!selectedUserId || transferMutation.isPending}
                className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-semibold text-xs shadow-md shadow-amber-600/20 flex items-center gap-1.5 disabled:opacity-50 transition-all hover:scale-[1.02]"
              >
                {transferMutation.isPending ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Transferring...
                  </>
                ) : (
                  <>
                    <Crown className="h-3.5 w-3.5" /> Transfer Ownership
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
