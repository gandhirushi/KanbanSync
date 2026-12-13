'use client';

import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../lib/api-client';
import { User, WorkspaceRole } from '../../types/kanban.types';
import {
  Search,
  UserPlus,
  X,
  Check,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Users,
} from 'lucide-react';

interface AddMemberModalProps {
  isOpen: boolean;
  workspaceId: string;
  workspaceSlug: string;
  onClose: () => void;
  onSuccess?: () => void;
}

export function AddMemberModal({
  isOpen,
  workspaceId,
  workspaceSlug,
  onClose,
  onSuccess,
}: AddMemberModalProps) {
  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedUsers, setSelectedUsers] = useState<User[]>([]);
  const [selectedRole, setSelectedRole] = useState<WorkspaceRole>('MEMBER');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Debounce search input
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedQuery(searchQuery.trim());
    }, 250);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  // Query registered users who are not yet members
  const { data: availableUsers = [], isLoading: isSearching } = useQuery<User[]>({
    queryKey: ['available-users', workspaceId, debouncedQuery],
    queryFn: async () => {
      const endpoint = debouncedQuery
        ? `/workspaces/${workspaceId}/available-users?q=${encodeURIComponent(debouncedQuery)}`
        : `/workspaces/${workspaceId}/available-users`;
      const res = await apiClient.get<User[]>(endpoint);
      return res.data;
    },
    enabled: isOpen && !!workspaceId,
  });

  const addMembersMutation = useMutation({
    mutationFn: async (data: { userIds: string[]; role: WorkspaceRole }) => {
      const res = await apiClient.post(`/workspaces/${workspaceId}/members`, data);
      return res.data;
    },
    onSuccess: (data: any) => {
      const addedCount = data?.added?.length ?? selectedUsers.length;
      setSuccessMessage(`Successfully added ${addedCount} member${addedCount > 1 ? 's' : ''}!`);
      setSelectedUsers([]);
      setSearchQuery('');
      setErrorMessage(null);

      // Invalidate relevant queries
      queryClient.invalidateQueries({ queryKey: ['workspace', workspaceSlug] });
      queryClient.invalidateQueries({ queryKey: ['workspace-members', workspaceId] });
      queryClient.invalidateQueries({ queryKey: ['available-users', workspaceId] });

      setTimeout(() => {
        setSuccessMessage(null);
        onClose();
        if (onSuccess) onSuccess();
      }, 1200);
    },
    onError: (err: any) => {
      setErrorMessage(
        err?.response?.data?.message || 'Failed to add team members. Please try again.',
      );
    },
  });

  const toggleSelectUser = (user: User) => {
    setErrorMessage(null);
    if (selectedUsers.some((u) => u.id === user.id)) {
      setSelectedUsers(selectedUsers.filter((u) => u.id !== user.id));
    } else {
      setSelectedUsers([...selectedUsers, user]);
    }
  };

  const removeSelected = (userId: string) => {
    setSelectedUsers(selectedUsers.filter((u) => u.id !== userId));
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedUsers.length === 0) {
      setErrorMessage('Please select at least one user to add.');
      return;
    }
    addMembersMutation.mutate({
      userIds: selectedUsers.map((u) => u.id),
      role: selectedRole,
    });
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div className="bg-white dark:bg-[#131722] border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-lg p-6 shadow-2xl animate-in zoom-in-95 duration-150 flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200/60 dark:border-indigo-500/20 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
              <UserPlus className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Add Team Members</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Search and add existing registered users to this workspace.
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

        {/* Notifications */}
        {errorMessage && (
          <div className="mt-4 p-3 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 text-red-600 dark:text-red-400 text-xs flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {successMessage && (
          <div className="mt-4 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{successMessage}</span>
          </div>
        )}

        {/* Search Input */}
        <div className="mt-4 relative">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search registered users by name or email..."
            className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-[#0c0d12] border border-slate-300 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 transition-all font-medium"
          />
        </div>

        {/* Selected Users Chips */}
        {selectedUsers.length > 0 && (
          <div className="mt-3">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Selected Users ({selectedUsers.length})
              </span>
              <button
                type="button"
                onClick={() => setSelectedUsers([])}
                className="text-[10px] text-slate-400 hover:text-rose-500 transition-colors font-medium"
              >
                Clear all
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto p-2 rounded-xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-200 dark:border-slate-800/80 custom-scrollbar">
              {selectedUsers.map((u) => (
                <span
                  key={u.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:border dark:border-indigo-500/25 dark:text-indigo-300 text-xs font-semibold"
                >
                  <span className="truncate max-w-[120px]">{u.name}</span>
                  <button
                    type="button"
                    onClick={() => removeSelected(u.id)}
                    className="hover:text-rose-500"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Available Users List */}
        <div className="mt-3 flex-1 overflow-y-auto space-y-1.5 pr-1 min-h-[160px] max-h-[240px] custom-scrollbar">
          {isSearching ? (
            <div className="flex items-center justify-center py-10 text-slate-400 text-xs font-medium">
              <Loader2 className="h-4 w-4 animate-spin mr-2 text-indigo-500" />
              Searching registered accounts...
            </div>
          ) : availableUsers.length === 0 ? (
            <div className="text-center py-10 text-slate-400 text-xs">
              <Users className="h-8 w-8 mx-auto mb-2 opacity-30" />
              {debouncedQuery
                ? `No registered users matching "${debouncedQuery}"`
                : 'All existing registered users are already members of this workspace.'}
            </div>
          ) : (
            availableUsers.map((user) => {
              const isSelected = selectedUsers.some((u) => u.id === user.id);
              return (
                <div
                  key={user.id}
                  onClick={() => toggleSelectUser(user)}
                  className={`p-3 rounded-2xl border flex items-center justify-between cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-indigo-50 border-indigo-300 text-slate-900 dark:bg-indigo-600/15 dark:border-indigo-500/40 dark:text-white shadow-xs'
                      : 'bg-slate-50 dark:bg-[#0c0d12] border-slate-200 dark:border-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800/50 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-8 w-8 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-xs font-bold text-white overflow-hidden shrink-0 shadow-2xs">
                      {user.avatarUrl ? (
                        <img
                          src={user.avatarUrl}
                          alt={user.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        user.name.slice(0, 2).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0 truncate">
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{user.name}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{user.email}</div>
                    </div>
                  </div>

                  <div
                    className={`h-4 w-4 rounded-full border flex items-center justify-center ${
                      isSelected
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'border-slate-300 dark:border-slate-700'
                    }`}
                  >
                    {isSelected && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Role Selection & Actions */}
        <form onSubmit={handleAddSubmit} className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold uppercase text-slate-700 dark:text-slate-300">
              Assign Role
            </label>
            <select
              value={selectedRole}
              onChange={(e) => setSelectedRole(e.target.value as WorkspaceRole)}
              className="px-3 py-1.5 bg-slate-50 dark:bg-[#0c0d12] border border-slate-300 dark:border-slate-800 rounded-xl text-slate-800 dark:text-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 font-medium"
            >
              <option value="MEMBER">Member (Read & Edit)</option>
              <option value="ADMIN">Admin (Manage Members & Settings)</option>
              <option value="VIEWER">Viewer (Read Only)</option>
            </select>
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={selectedUsers.length === 0 || addMembersMutation.isPending}
              className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs shadow-md shadow-indigo-600/20 flex items-center gap-1.5 disabled:opacity-50 transition-all hover:scale-[1.02] active:scale-[0.98]"
            >
              {addMembersMutation.isPending ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Adding...
                </>
              ) : (
                <>
                  <UserPlus className="h-3.5 w-3.5" />
                  Add {selectedUsers.length > 0 ? `(${selectedUsers.length})` : ''} to Workspace
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
