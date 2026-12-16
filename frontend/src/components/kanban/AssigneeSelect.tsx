'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { WorkspaceMember, BoardMember, WorkspaceRole } from '../../types/kanban.types';
import { apiClient } from '../../lib/api-client';
import {
  User,
  UserX,
  Check,
  ChevronDown,
  Search,
  X,
  Crown,
  Shield,
} from 'lucide-react';

export interface AssigneeMemberOption {
  userId: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
  role?: WorkspaceRole | string;
}

interface AssigneeSelectProps {
  workspaceId?: string;
  workspaceMembers?: WorkspaceMember[];
  members?: BoardMember[];
  selectedAssigneeIds: string[];
  onChange: (assigneeIds: string[]) => void;
  disabled?: boolean;
  placeholder?: string;
}

export function AssigneeSelect({
  workspaceId,
  workspaceMembers = [],
  members = [],
  selectedAssigneeIds = [],
  onChange,
  disabled = false,
  placeholder = 'Unassigned',
}: AssigneeSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const hasProvidedMembers =
    (Array.isArray(workspaceMembers) && workspaceMembers.length > 0) ||
    (Array.isArray(members) && members.length > 0);

  // Fetch workspace members using existing workspace membership API only when not provided via props
  const { data: fetchedWsMembers } = useQuery<WorkspaceMember[]>({
    queryKey: ['workspace-members', workspaceId],
    queryFn: async () => {
      if (!workspaceId) return [];
      const res = await apiClient.get<WorkspaceMember[]>(`/workspaces/${workspaceId}/members`);
      return res.data;
    },
    enabled: !!workspaceId && !hasProvidedMembers,
    initialData: workspaceMembers && workspaceMembers.length > 0 ? workspaceMembers : undefined,
  });

  // Consolidate members belonging to the current workspace (including workspace owner)
  const memberList: AssigneeMemberOption[] = useMemo(() => {
    const map = new Map<string, AssigneeMemberOption>();

    const addMember = (
      userId: string,
      u?: { id: string; name: string; email: string; avatarUrl?: string | null },
      role?: WorkspaceRole | string,
    ) => {
      if (!userId || !u || map.has(userId)) return;
      map.set(userId, {
        userId,
        name: u.name || 'Member',
        email: u.email || '',
        avatarUrl: u.avatarUrl,
        role: role || 'MEMBER',
      });
    };

    // 1. Members fetched from API
    (fetchedWsMembers || []).forEach((wm) => addMember(wm.userId, wm.user, wm.role));

    // 2. Members from workspace prop
    (workspaceMembers || []).forEach((wm) => addMember(wm.userId, wm.user, wm.role));

    // 3. Members from board prop
    (members || []).forEach((bm) => addMember(bm.userId, bm.user, bm.role));

    const roleWeight: Record<string, number> = {
      OWNER: 1,
      ADMIN: 2,
      MEMBER: 3,
      VIEWER: 4,
    };

    return Array.from(map.values()).sort((a, b) => {
      const weightA = roleWeight[a.role || ''] || 99;
      const weightB = roleWeight[b.role || ''] || 99;
      if (weightA !== weightB) return weightA - weightB;
      return a.name.localeCompare(b.name);
    });
  }, [fetchedWsMembers, workspaceMembers, members]);

  // Filter members based on search
  const filteredMembers = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return memberList;
    return memberList.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q),
    );
  }, [memberList, searchQuery]);

  // Currently selected members
  const selectedMembers = useMemo(() => {
    return memberList.filter((m) => selectedAssigneeIds.includes(m.userId));
  }, [memberList, selectedAssigneeIds]);

  // Handle clicking outside to close
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  // Focus search input when dropdown opens
  useEffect(() => {
    if (isOpen) {
      setSearchQuery('');
      setHighlightedIndex(0);
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 50);
    }
  }, [isOpen]);

  // Keyboard navigation inside dropdown
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!isOpen) {
      if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === ' ') {
        e.preventDefault();
        setIsOpen(true);
      }
      return;
    }

    // Total selectable items: 1 (Unassigned option) + filteredMembers.length
    const totalItems = 1 + filteredMembers.length;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % totalItems);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev - 1 + totalItems) % totalItems);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (highlightedIndex === 0) {
        // Select Unassigned
        handleSelectUnassigned();
      } else {
        const targetMember = filteredMembers[highlightedIndex - 1];
        if (targetMember) {
          handleSelectMember(targetMember.userId);
        }
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
    }
  };

  const handleSelectUnassigned = () => {
    onChange([]);
  };

  const handleSelectMember = (userId: string) => {
    if (selectedAssigneeIds.includes(userId)) {
      // Deselect member
      const updated = selectedAssigneeIds.filter((id) => id !== userId);
      onChange(updated);
    } else {
      // Add member
      const updated = Array.from(new Set([...selectedAssigneeIds, userId]));
      onChange(updated);
    }
  };

  const handleClearAssignee = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange([]);
  };

  const isUnassigned = selectedAssigneeIds.length === 0;
  const primaryAssignee = selectedMembers[0];
  const allAssigneeNames = selectedMembers.map((m) => m.name).join(', ');

  return (
    <div className="relative w-full" ref={containerRef} onKeyDown={handleKeyDown}>
      {/* Trigger Button */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => setIsOpen((prev) => !prev)}
        title={allAssigneeNames || placeholder}
        className={`w-full min-h-[38px] px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-xs font-medium transition-all ${
          isOpen
            ? 'border-indigo-500 ring-2 ring-indigo-500/20 bg-white dark:bg-[#131722]'
            : 'bg-slate-50 dark:bg-[#0c0d12] border-slate-300 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-700'
        } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1 text-left">
          {isUnassigned ? (
            <>
              <div className="h-5 w-5 rounded-full bg-slate-200 dark:bg-slate-800 flex items-center justify-center shrink-0">
                <UserX className="h-3 w-3 text-slate-400" />
              </div>
              <span className="text-slate-500 dark:text-slate-400 truncate">
                {placeholder}
              </span>
            </>
          ) : (
            <>
              {/* Stacked avatars up to 3 */}
              <div className="flex -space-x-1.5 overflow-hidden items-center shrink-0">
                {selectedMembers.slice(0, 3).map((m) => (
                  <div key={m.userId} className="h-5 w-5 rounded-full ring-2 ring-white dark:ring-[#131722] overflow-hidden shrink-0">
                    {m.avatarUrl ? (
                      <img
                        src={m.avatarUrl}
                        alt={m.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div
                        className={`h-full w-full flex items-center justify-center text-[9px] font-bold text-white ${
                          m.role === 'OWNER'
                            ? 'bg-gradient-to-tr from-amber-500 to-orange-500'
                            : 'bg-gradient-to-tr from-indigo-500 to-violet-600'
                        }`}
                      >
                        {m.name.charAt(0).toUpperCase()}
                      </div>
                    )}
                  </div>
                ))}
                {selectedMembers.length > 3 && (
                  <div className="h-5 w-5 rounded-full ring-2 ring-white dark:ring-[#131722] bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[9px] font-bold flex items-center justify-center shrink-0">
                    +{selectedMembers.length - 3}
                  </div>
                )}
              </div>

              <span className="text-slate-900 dark:text-white font-semibold truncate">
                {primaryAssignee?.name}
                {selectedMembers.length > 1 && ` +${selectedMembers.length - 1}`}
              </span>

              {selectedMembers.length === 1 && primaryAssignee?.role === 'OWNER' && (
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-md text-[9px] font-bold uppercase tracking-wider bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 shrink-0">
                  <Crown className="h-2.5 w-2.5" /> Owner
                </span>
              )}
            </>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0 ml-1">
          {!isUnassigned && !disabled && (
            <span
              role="button"
              onClick={handleClearAssignee}
              title="Clear all assignees"
              className="p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="h-3 w-3" />
            </span>
          )}
          <ChevronDown
            className={`h-3.5 w-3.5 text-slate-400 transition-transform duration-200 ${
              isOpen ? 'rotate-180' : ''
            }`}
          />
        </div>
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="absolute left-0 top-full mt-1.5 w-full min-w-[260px] max-w-full rounded-2xl bg-white dark:bg-[#181d2a] shadow-2xl border border-slate-200 dark:border-slate-800 p-2 z-50 animate-in fade-in zoom-in-95 duration-150">
          {/* Search Box */}
          <div className="relative mb-2">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setHighlightedIndex(0);
              }}
              placeholder="Search members..."
              className="w-full pl-8 pr-7 py-1.5 bg-slate-50 dark:bg-[#0c0d12] border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          <div className="max-h-56 overflow-y-auto space-y-0.5 custom-scrollbar">
            {/* 1. Unassigned Option */}
            <button
              type="button"
              onClick={handleSelectUnassigned}
              className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between text-xs transition-colors ${
                highlightedIndex === 0
                  ? 'bg-slate-100 dark:bg-slate-800/80'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
              } ${isUnassigned ? 'font-semibold text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'}`}
            >
              <div className="flex items-center gap-2.5">
                <div className="h-6 w-6 rounded-full bg-slate-100 dark:bg-slate-800/90 flex items-center justify-center shrink-0 border border-slate-200 dark:border-slate-700/60">
                  <UserX className="h-3.5 w-3.5 text-slate-500" />
                </div>
                <div className="text-left">
                  <div className="text-xs font-medium">Unassigned</div>
                  <div className="text-[10px] text-slate-400">Clear all assignees</div>
                </div>
              </div>
              {isUnassigned && (
                <Check className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              )}
            </button>

            <div className="my-1 border-t border-slate-100 dark:border-slate-800/80" />

            {/* 2. Workspace Members List */}
            {filteredMembers.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-400">
                No workspace members found
              </div>
            ) : (
              filteredMembers.map((member, idx) => {
                const itemIndex = idx + 1;
                const isSelected = selectedAssigneeIds.includes(member.userId);
                const isOwner = member.role === 'OWNER';
                const isAdmin = member.role === 'ADMIN';

                return (
                  <button
                    key={member.userId}
                    type="button"
                    onClick={() => handleSelectMember(member.userId)}
                    className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between text-xs transition-colors ${
                      highlightedIndex === itemIndex
                        ? 'bg-indigo-50/70 dark:bg-indigo-500/15'
                        : isSelected
                        ? 'bg-indigo-50/40 dark:bg-indigo-500/10'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 pr-2">
                      {member.avatarUrl ? (
                        <img
                          src={member.avatarUrl}
                          alt={member.name}
                          className="h-6 w-6 rounded-full object-cover shrink-0 ring-1 ring-slate-200 dark:ring-slate-700"
                        />
                      ) : (
                        <div
                          className={`h-6 w-6 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0 ${
                            isOwner
                              ? 'bg-gradient-to-tr from-amber-500 to-orange-500 shadow-2xs shadow-amber-500/30'
                              : isAdmin
                              ? 'bg-gradient-to-tr from-indigo-500 to-violet-600'
                              : 'bg-gradient-to-tr from-slate-500 to-slate-700'
                          }`}
                        >
                          {member.name.charAt(0).toUpperCase()}
                        </div>
                      )}

                      <div className="text-left min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`font-semibold truncate text-xs ${
                              isSelected
                                ? 'text-indigo-600 dark:text-indigo-400'
                                : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {member.name}
                          </span>
                          {isOwner && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-md text-[9px] font-bold uppercase tracking-wider bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 shrink-0">
                              <Crown className="h-2.5 w-2.5" /> Owner
                            </span>
                          )}
                          {isAdmin && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-md text-[9px] font-bold uppercase tracking-wider bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 shrink-0">
                              <Shield className="h-2.5 w-2.5" /> Admin
                            </span>
                          )}
                        </div>
                        {member.email && (
                          <div className="text-[10px] text-slate-400 truncate">
                            {member.email}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isSelected && (
                        <div className="h-4 w-4 rounded-full bg-indigo-600 dark:bg-indigo-500 text-white flex items-center justify-center">
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        </div>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Footer action bar */}
          <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between px-1">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {selectedAssigneeIds.length === 0
                ? 'No assignees'
                : `${selectedAssigneeIds.length} assigned`}
            </span>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
