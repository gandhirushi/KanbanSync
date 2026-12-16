'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Search, X, ChevronDown, Check, User, UserX, Filter, Layers } from 'lucide-react';
import { TaskPriority, BoardMember, WorkspaceMember, Column } from '../../types/kanban.types';

export interface AssigneeOption {
  id: string;
  name: string;
  avatarUrl?: string | null;
}

interface BoardFilterBarProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  selectedPriority: TaskPriority | 'ALL';
  onPriorityChange: (priority: TaskPriority | 'ALL') => void;
  selectedAssigneeId: string;
  onAssigneeChange: (assigneeId: string) => void;
  columns?: Column[];
  selectedColumnId?: string;
  onColumnChange?: (columnId: string) => void;
  members?: BoardMember[];
  workspaceMembers?: WorkspaceMember[];
  assignees?: AssigneeOption[];
  rightContent?: React.ReactNode;
}

export const BoardFilterBar = React.memo(function BoardFilterBar({
  searchQuery,
  onSearchChange,
  selectedPriority,
  onPriorityChange,
  selectedAssigneeId,
  onAssigneeChange,
  columns = [],
  selectedColumnId = 'ALL',
  onColumnChange,
  members = [],
  workspaceMembers = [],
  assignees,
  rightContent,
}: BoardFilterBarProps) {
  const [isPriorityOpen, setIsPriorityOpen] = useState(false);
  const [isAssigneeOpen, setIsAssigneeOpen] = useState(false);
  const [isStatusOpen, setIsStatusOpen] = useState(false);
  const [assigneeFilterText, setAssigneeFilterText] = useState('');

  const priorityRef = useRef<HTMLDivElement>(null);
  const assigneeRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);

  // Close dropdowns on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (priorityRef.current && !priorityRef.current.contains(e.target as Node)) {
        setIsPriorityOpen(false);
      }
      if (assigneeRef.current && !assigneeRef.current.contains(e.target as Node)) {
        setIsAssigneeOpen(false);
      }
      if (statusRef.current && !statusRef.current.contains(e.target as Node)) {
        setIsStatusOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Consolidate unique assignees
  const assigneeList: AssigneeOption[] = useMemo(() => {
    if (assignees && assignees.length > 0) {
      return assignees;
    }
    const map = new Map<string, AssigneeOption>();

    (workspaceMembers || []).forEach((wm) => {
      if (wm.user && !map.has(wm.userId)) {
        map.set(wm.userId, {
          id: wm.userId,
          name: wm.user.name,
          avatarUrl: wm.user.avatarUrl,
        });
      }
    });

    (members || []).forEach((bm) => {
      if (bm.user && !map.has(bm.userId)) {
        map.set(bm.userId, {
          id: bm.userId,
          name: bm.user.name,
          avatarUrl: bm.user.avatarUrl,
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [assignees, workspaceMembers, members]);

  // Filtered assignees for dropdown search
  const filteredAssignees = useMemo(() => {
    const q = assigneeFilterText.toLowerCase().trim();
    if (!q) return assigneeList;
    return assigneeList.filter((a) => a.name.toLowerCase().includes(q));
  }, [assigneeList, assigneeFilterText]);

  // Priority options configuration
  const priorities: Array<{
    id: TaskPriority | 'ALL';
    label: string;
    dotColor: string;
    activeText: string;
  }> = [
    {
      id: 'ALL',
      label: 'All Priorities',
      dotColor: 'bg-slate-400 dark:bg-slate-500',
      activeText: 'text-slate-700 dark:text-slate-300',
    },
    {
      id: 'URGENT',
      label: 'Urgent',
      dotColor: 'bg-rose-500',
      activeText: 'text-rose-600 dark:text-rose-400',
    },
    {
      id: 'HIGH',
      label: 'High',
      dotColor: 'bg-amber-500',
      activeText: 'text-amber-600 dark:text-amber-400',
    },
    {
      id: 'MEDIUM',
      label: 'Medium',
      dotColor: 'bg-amber-400',
      activeText: 'text-amber-500 dark:text-amber-400',
    },
    {
      id: 'LOW',
      label: 'Low',
      dotColor: 'bg-indigo-500',
      activeText: 'text-indigo-600 dark:text-indigo-400',
    },
  ];

  const currentPriority = priorities.find((p) => p.id === selectedPriority) || priorities[0];
  const selectedAssignee = assigneeList.find((a) => a.id === selectedAssigneeId);
  const selectedColumn = columns.find((c) => c.id === selectedColumnId);

  const hasActiveFilters =
    searchQuery !== '' ||
    selectedPriority !== 'ALL' ||
    selectedAssigneeId !== 'ALL' ||
    (onColumnChange !== undefined && selectedColumnId !== 'ALL');

  const clearAllFilters = () => {
    onSearchChange('');
    onPriorityChange('ALL');
    onAssigneeChange('ALL');
    onColumnChange?.('ALL');
    setAssigneeFilterText('');
  };

  return (
    <div className="relative z-30 shrink-0 flex flex-wrap items-center gap-2.5 py-2.5 px-4 sm:px-6 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-[#0e131f]/80 backdrop-blur-md text-xs transition-colors duration-200">
      {/* 1. Search Filter */}
      <div className="relative min-w-[200px] flex-1 sm:flex-initial">
        <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Filter tasks by name or desc..."
          className="w-full pl-9 pr-7 py-1.5 bg-[#f8f9fb] dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800/80 rounded-xl text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500/50 text-xs shadow-2xs transition-all"
        />
        {searchQuery && (
          <button
            onClick={() => onSearchChange('')}
            className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
            title="Clear search"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* 2. Optional Status / Column Filter Dropdown */}
      {onColumnChange && columns.length > 0 && (
        <div className={`relative ${isStatusOpen ? 'z-40' : 'z-20'}`} ref={statusRef}>
          <button
            type="button"
            onClick={() => {
              setIsStatusOpen(!isStatusOpen);
              setIsPriorityOpen(false);
              setIsAssigneeOpen(false);
            }}
            className={`h-8 px-3 rounded-xl border flex items-center gap-2 transition-all shadow-2xs font-medium max-w-[200px] ${
              selectedColumnId !== 'ALL'
                ? 'bg-indigo-50/70 border-indigo-200 text-slate-900 dark:bg-indigo-500/15 dark:border-indigo-500/30 dark:text-white'
                : 'bg-[#f8f9fb] dark:bg-[#131722] border-slate-200/80 dark:border-slate-800/80 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
            title="Filter by status / column"
          >
            {selectedColumn ? (
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: selectedColumn.color || '#6366f1' }}
              />
            ) : (
              <Layers className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            )}
            <span className={`truncate min-w-0 ${selectedColumnId !== 'ALL' ? 'font-semibold' : ''}`}>
              {selectedColumn ? selectedColumn.title : 'All Statuses'}
            </span>
            {selectedColumnId !== 'ALL' ? (
              <span
                role="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onColumnChange('ALL');
                }}
                className="p-0.5 rounded hover:bg-slate-200/60 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors ml-auto shrink-0"
                title="Reset status"
              >
                <X className="h-3 w-3" />
              </span>
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-slate-400 ml-auto shrink-0" />
            )}
          </button>

          {isStatusOpen && (
            <div className="absolute left-0 mt-2 w-52 max-w-[calc(100vw-2rem)] rounded-2xl bg-white dark:bg-[#181d2a] shadow-2xl border border-slate-200/90 dark:border-slate-800/90 p-1.5 z-50 animate-in fade-in zoom-in-95 duration-150">
              <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 border-b border-slate-100 dark:border-slate-800/80 mb-1">
                Filter by Status
              </div>
              <div className="max-h-56 overflow-y-auto space-y-0.5 custom-scrollbar">
                <button
                  type="button"
                  onClick={() => {
                    onColumnChange('ALL');
                    setIsStatusOpen(false);
                  }}
                  className={`w-full text-left px-2.5 py-1.5 rounded-xl flex items-center justify-between text-xs transition-colors ${
                    selectedColumnId === 'ALL'
                      ? 'bg-indigo-50 dark:bg-indigo-500/20 font-semibold text-indigo-900 dark:text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Layers className="h-3.5 w-3.5 text-slate-400" />
                    <span>All Statuses</span>
                  </div>
                  {selectedColumnId === 'ALL' && (
                    <Check className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                  )}
                </button>
                {columns.map((col) => {
                  const isSelected = selectedColumnId === col.id;
                  return (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => {
                        onColumnChange(col.id);
                        setIsStatusOpen(false);
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2 text-xs transition-colors ${
                        isSelected
                          ? 'bg-indigo-50 dark:bg-indigo-500/20 font-semibold text-indigo-900 dark:text-white'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: col.color || '#6366f1' }}
                        />
                        <span className="truncate">{col.title}</span>
                      </div>
                      {isSelected && (
                        <Check className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. Priority Filter Dropdown */}
      <div className={`relative ${isPriorityOpen ? 'z-40' : 'z-20'}`} ref={priorityRef}>
        <button
          type="button"
          onClick={() => {
            setIsPriorityOpen(!isPriorityOpen);
            setIsAssigneeOpen(false);
            setIsStatusOpen(false);
          }}
          className={`h-8 px-3 rounded-xl border flex items-center gap-2 transition-all shadow-2xs font-medium ${
            selectedPriority !== 'ALL'
              ? 'bg-indigo-50/70 border-indigo-200 text-slate-900 dark:bg-indigo-500/15 dark:border-indigo-500/30 dark:text-white'
              : 'bg-[#f8f9fb] dark:bg-[#131722] border-slate-200/80 dark:border-slate-800/80 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
          title="Filter by priority"
        >
          <Filter className="h-3.5 w-3.5 text-slate-400" />
          <span className="flex items-center gap-1.5 min-w-0">
            {selectedPriority !== 'ALL' && (
              <span className={`h-2 w-2 rounded-full shrink-0 ${currentPriority.dotColor}`} />
            )}
            <span className={`truncate ${selectedPriority !== 'ALL' ? 'font-semibold' : ''}`}>
              {currentPriority.label}
            </span>
          </span>

          {selectedPriority !== 'ALL' ? (
            <span
              role="button"
              onClick={(e) => {
                e.stopPropagation();
                onPriorityChange('ALL');
              }}
              className="p-0.5 rounded hover:bg-slate-200/60 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors ml-auto shrink-0"
              title="Reset priority"
            >
              <X className="h-3 w-3" />
            </span>
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-slate-400 ml-auto shrink-0" />
          )}
        </button>

        {isPriorityOpen && (
          <div className="absolute left-0 mt-2 w-48 max-w-[calc(100vw-2rem)] rounded-2xl bg-white dark:bg-[#181d2a] shadow-2xl border border-slate-200/90 dark:border-slate-800/90 p-1.5 z-50 animate-in fade-in zoom-in-95 duration-150">
            <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 border-b border-slate-100 dark:border-slate-800/80 mb-1">
              Filter by Priority
            </div>
            <div className="space-y-0.5">
              {priorities.map((p) => {
                const isSelected = selectedPriority === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onPriorityChange(p.id);
                      setIsPriorityOpen(false);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-xl flex items-center justify-between text-xs transition-colors ${
                      isSelected
                        ? 'bg-indigo-50 dark:bg-indigo-500/20 font-semibold text-indigo-900 dark:text-white'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className={`h-2 w-2 rounded-full ${p.dotColor}`} />
                      <span>{p.label}</span>
                    </div>
                    {isSelected && <Check className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 3. Assignee Filter Dropdown (Owner Name Only) */}
      <div className={`relative ${isAssigneeOpen ? 'z-40' : 'z-20'}`} ref={assigneeRef}>
        <button
          type="button"
          onClick={() => {
            setIsAssigneeOpen(!isAssigneeOpen);
            setIsPriorityOpen(false);
            setIsStatusOpen(false);
          }}
          className={`h-8 px-3 rounded-xl border flex items-center gap-2 transition-all shadow-2xs font-medium max-w-[220px] ${
            selectedAssigneeId !== 'ALL'
              ? 'bg-indigo-50/70 border-indigo-200 text-slate-900 dark:bg-indigo-500/15 dark:border-indigo-500/30 dark:text-white'
              : 'bg-[#f8f9fb] dark:bg-[#131722] border-slate-200/80 dark:border-slate-800/80 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
          title="Filter by assignee"
        >
          {selectedAssigneeId === 'UNASSIGNED' ? (
            <UserX className="h-3.5 w-3.5 text-amber-500 shrink-0" />
          ) : selectedAssignee ? (
            selectedAssignee.avatarUrl ? (
              <img
                src={selectedAssignee.avatarUrl}
                alt={selectedAssignee.name}
                className="h-4 w-4 rounded-full object-cover shrink-0"
              />
            ) : (
              <span className="h-4 w-4 rounded-full bg-gradient-to-tr from-indigo-500 to-violet-500 text-white font-bold text-[9px] flex items-center justify-center shrink-0">
                {selectedAssignee.name.charAt(0).toUpperCase()}
              </span>
            )
          ) : (
            <User className="h-3.5 w-3.5 text-slate-400 shrink-0" />
          )}

          {/* Displays only the selected person's name or All Assignees / Unassigned */}
          <span className="truncate min-w-0">
            {selectedAssigneeId === 'ALL'
              ? 'All Assignees'
              : selectedAssigneeId === 'UNASSIGNED'
              ? 'Unassigned'
              : selectedAssignee?.name || 'Assignee'}
          </span>

          {selectedAssigneeId !== 'ALL' ? (
            <span
              role="button"
              onClick={(e) => {
                e.stopPropagation();
                onAssigneeChange('ALL');
              }}
              className="p-0.5 rounded hover:bg-slate-200/60 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors ml-auto shrink-0"
              title="Reset assignee"
            >
              <X className="h-3 w-3" />
            </span>
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-slate-400 ml-auto shrink-0" />
          )}
        </button>

        {isAssigneeOpen && (
          <div className="absolute left-0 mt-2 w-60 max-w-[calc(100vw-2rem)] rounded-2xl bg-white dark:bg-[#181d2a] shadow-2xl border border-slate-200/90 dark:border-slate-800/90 p-1.5 z-50 animate-in fade-in zoom-in-95 duration-150">
            <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 border-b border-slate-100 dark:border-slate-800/80 mb-1 flex items-center justify-between">
              <span>Filter by Assignee</span>
              <span className="text-[9px] font-normal lowercase text-slate-400">
                {assigneeList.length} members
              </span>
            </div>

            {/* Optional search when list is long */}
            {assigneeList.length > 5 && (
              <div className="p-1 mb-1 border-b border-slate-100 dark:border-slate-800/60">
                <input
                  type="text"
                  value={assigneeFilterText}
                  onChange={(e) => setAssigneeFilterText(e.target.value)}
                  placeholder="Search name..."
                  className="w-full px-2.5 py-1 text-xs bg-slate-50 dark:bg-[#131722] border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  autoFocus
                />
              </div>
            )}

            <div className="max-h-56 overflow-y-auto space-y-0.5 custom-scrollbar">
              {/* Option 1: All Assignees */}
              <button
                type="button"
                onClick={() => {
                  onAssigneeChange('ALL');
                  setIsAssigneeOpen(false);
                }}
                className={`w-full text-left px-2.5 py-1.5 rounded-xl flex items-center justify-between text-xs transition-colors ${
                  selectedAssigneeId === 'ALL'
                    ? 'bg-indigo-50 dark:bg-indigo-500/20 font-semibold text-indigo-900 dark:text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
                }`}
              >
                <div className="flex items-center gap-2">
                  <User className="h-3.5 w-3.5 text-slate-400" />
                  <span>All Assignees</span>
                </div>
                {selectedAssigneeId === 'ALL' && (
                  <Check className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                )}
              </button>

              {/* Option 2: Unassigned Tasks */}
              <button
                type="button"
                onClick={() => {
                  onAssigneeChange('UNASSIGNED');
                  setIsAssigneeOpen(false);
                }}
                className={`w-full text-left px-2.5 py-1.5 rounded-xl flex items-center justify-between text-xs transition-colors ${
                  selectedAssigneeId === 'UNASSIGNED'
                    ? 'bg-amber-50 dark:bg-amber-500/20 font-semibold text-amber-900 dark:text-amber-300'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
                }`}
              >
                <div className="flex items-center gap-2">
                  <UserX className="h-3.5 w-3.5 text-amber-500" />
                  <span>Unassigned</span>
                </div>
                {selectedAssigneeId === 'UNASSIGNED' && (
                  <Check className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                )}
              </button>

              <div className="my-1 border-t border-slate-100 dark:border-slate-800/60" />

              {/* Individual Workspace Assignees - Owner Name Only */}
              {filteredAssignees.length === 0 ? (
                <div className="py-2 px-2.5 text-[11px] text-slate-400 text-center">
                  No member found
                </div>
              ) : (
                filteredAssignees.map((a) => {
                  const isSelected = selectedAssigneeId === a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => {
                        onAssigneeChange(a.id);
                        setIsAssigneeOpen(false);
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-xl flex items-center justify-between text-xs transition-colors ${
                        isSelected
                          ? 'bg-indigo-50 dark:bg-indigo-500/20 font-semibold text-indigo-900 dark:text-white'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {a.avatarUrl ? (
                          <img
                            src={a.avatarUrl}
                            alt={a.name}
                            className="h-4 w-4 rounded-full object-cover shrink-0"
                          />
                        ) : (
                          <div className="h-4 w-4 rounded-full bg-gradient-to-tr from-indigo-500 to-violet-500 text-white font-bold text-[9px] flex items-center justify-center shrink-0">
                            {a.name.charAt(0).toUpperCase()}
                          </div>
                        )}
                        {/* Only displays the person's name */}
                        <span className="truncate">{a.name}</span>
                      </div>
                      {isSelected && (
                        <Check className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* 4. Clear/Reset All Filters Button */}
      {hasActiveFilters && (
        <button
          onClick={clearAllFilters}
          className="flex items-center gap-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white px-2.5 py-1 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors font-medium ml-auto sm:ml-0"
          title="Reset all filters"
        >
          <X className="h-3 w-3" /> Clear filters
        </button>
      )}

      {/* Optional View-Specific Right Controls */}
      {rightContent && (
        <div className="ml-auto flex items-center gap-2">{rightContent}</div>
      )}
    </div>
  );
});
