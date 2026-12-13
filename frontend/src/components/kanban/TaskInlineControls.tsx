'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Column, TaskPriority, TaskAssignee, TaskLabel } from '../../types/kanban.types';
import { getPriorityBadge } from '../../lib/utils';
import { ChevronDown, Check, UserX, Search, X, Crown, Shield } from 'lucide-react';

export interface MemberOption {
  id: string;
  name: string;
  email?: string;
  avatarUrl?: string | null;
  role?: string;
}

interface FloatingPopoverProps {
  anchorEl: HTMLElement | null;
  isOpen: boolean;
  onClose: () => void;
  minWidth?: number;
  children: React.ReactNode;
}

/**
 * Portal-based floating popover so inline cell dropdowns inside scrollable
 * Table or List views are never clipped by overflow containers.
 */
function FloatingPopover({
  anchorEl,
  isOpen,
  onClose,
  minWidth = 180,
  children,
}: FloatingPopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number } | null>(null);

  useEffect(() => {
    if (!isOpen || !anchorEl) {
      setCoords(null);
      return;
    }

    const updatePosition = () => {
      const rect = anchorEl.getBoundingClientRect();
      const viewportHeight = window.innerHeight;
      const viewportWidth = window.innerWidth;
      const estimatedHeight = 250;
      const width = Math.max(minWidth, rect.width);

      const spaceBelow = viewportHeight - rect.bottom;
      const openUpward = spaceBelow < estimatedHeight && rect.top > estimatedHeight;

      const top = openUpward
        ? Math.max(8, rect.top - Math.min(estimatedHeight, rect.top - 8))
        : rect.bottom + 6;
      const left = Math.min(Math.max(8, rect.left), viewportWidth - width - 12);

      setCoords({ top, left, width });
    };

    updatePosition();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };

    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        !anchorEl.contains(target)
      ) {
        onClose();
      }
    };

    const handleScroll = (e: Event) => {
      // Close if user scrolls an outer container, but not when scrolling inside the popover itself
      if (popoverRef.current && popoverRef.current.contains(e.target as Node)) {
        return;
      }
      onClose();
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', updatePosition);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', updatePosition);
    };
  }, [isOpen, anchorEl, minWidth, onClose]);

  if (!isOpen || !coords || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={popoverRef}
      style={{
        position: 'fixed',
        top: coords.top,
        left: coords.left,
        minWidth: coords.width,
        zIndex: 100,
      }}
      onClick={(e) => e.stopPropagation()}
      className="rounded-2xl bg-white dark:bg-[#181d2a] shadow-2xl border border-slate-200/90 dark:border-slate-800/90 p-1.5 animate-in fade-in zoom-in-95 duration-100"
    >
      {children}
    </div>,
    document.body,
  );
}

/* -------------------------------------------------------------------------- */
/*  Inline Status / Column Picker                                             */
/* -------------------------------------------------------------------------- */

interface InlineStatusSelectProps {
  columnId: string;
  columns: Column[];
  onChange: (nextColumnId: string) => void;
  compact?: boolean;
}

export function InlineStatusSelect({
  columnId,
  columns,
  onChange,
  compact = false,
}: InlineStatusSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const currentCol = columns.find((c) => c.id === columnId);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen((prev) => !prev);
        }}
        className={`inline-flex items-center gap-1.5 rounded-full border border-slate-200/90 dark:border-slate-700/80 bg-slate-50/90 dark:bg-[#131722] hover:border-indigo-400/60 dark:hover:border-indigo-500/60 text-slate-700 dark:text-slate-200 font-semibold transition-all max-w-full ${
          compact ? 'px-2.5 py-1 text-[11px]' : 'px-2.5 py-1 text-xs'
        }`}
        title="Change task status"
      >
        <span
          className="h-2 w-2 rounded-full shrink-0"
          style={{ backgroundColor: currentCol?.color || '#6366f1' }}
        />
        <span className="truncate">{currentCol?.title || 'Unknown'}</span>
        <ChevronDown className="h-3 w-3 text-slate-400 shrink-0" />
      </button>

      <FloatingPopover
        anchorEl={triggerRef.current}
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        minWidth={175}
      >
        <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 border-b border-slate-100 dark:border-slate-800/80 mb-1">
          Move to Column
        </div>
        <div className="max-h-56 overflow-y-auto space-y-0.5 custom-scrollbar">
          {columns.map((col) => {
            const isSelected = col.id === columnId;
            return (
              <button
                key={col.id}
                type="button"
                onClick={() => {
                  if (col.id !== columnId) {
                    onChange(col.id);
                  }
                  setIsOpen(false);
                }}
                className={`w-full text-left px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2 text-xs transition-colors ${
                  isSelected
                    ? 'bg-indigo-50 dark:bg-indigo-500/20 font-semibold text-indigo-900 dark:text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/60'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: col.color || '#6366f1' }}
                  />
                  <span className="truncate">{col.title}</span>
                </span>
                {isSelected && (
                  <Check className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      </FloatingPopover>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/*  Inline Priority Picker                                                    */
/* -------------------------------------------------------------------------- */

const PRIORITY_OPTIONS: TaskPriority[] = ['URGENT', 'HIGH', 'MEDIUM', 'LOW'];

interface InlinePrioritySelectProps {
  priority: TaskPriority;
  onChange: (nextPriority: TaskPriority) => void;
}

export function InlinePrioritySelect({ priority, onChange }: InlinePrioritySelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const badge = getPriorityBadge(priority);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen((prev) => !prev);
        }}
        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] border hover:brightness-95 dark:hover:brightness-110 transition-all ${badge.className}`}
        title="Change priority"
      >
        <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${badge.dotColor}`} />
        <span>{badge.label}</span>
        <ChevronDown className="h-2.5 w-2.5 opacity-60 shrink-0" />
      </button>

      <FloatingPopover
        anchorEl={triggerRef.current}
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        minWidth={155}
      >
        <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 border-b border-slate-100 dark:border-slate-800/80 mb-1">
          Set Priority
        </div>
        <div className="space-y-0.5">
          {PRIORITY_OPTIONS.map((p) => {
            const pBadge = getPriorityBadge(p);
            const isSelected = p === priority;
            return (
              <button
                key={p}
                type="button"
                onClick={() => {
                  if (p !== priority) onChange(p);
                  setIsOpen(false);
                }}
                className={`w-full text-left px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2 text-xs transition-colors ${
                  isSelected
                    ? 'bg-indigo-50 dark:bg-indigo-500/20 font-semibold text-indigo-900 dark:text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/60'
                }`}
              >
                <span className="flex items-center gap-2">
                  <span className={`h-2 w-2 rounded-full ${pBadge.dotColor}`} />
                  <span>{pBadge.label}</span>
                </span>
                {isSelected && (
                  <Check className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      </FloatingPopover>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/*  Inline Assignee Picker                                                    */
/* -------------------------------------------------------------------------- */

interface InlineAssigneeSelectProps {
  assignees: TaskAssignee[];
  members: MemberOption[];
  onChange: (assigneeIds: string[]) => void;
}

export function InlineAssigneeSelect({
  assignees,
  members,
  onChange,
}: InlineAssigneeSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const triggerRef = useRef<HTMLButtonElement>(null);

  const selectedIds = useMemo(() => assignees.map((a) => a.userId), [assignees]);

  const filteredMembers = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.name.toLowerCase().includes(q) || (m.email || '').toLowerCase().includes(q),
    );
  }, [members, search]);

  const primary = assignees[0]?.user;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setSearch('');
          setIsOpen((prev) => !prev);
        }}
        className="inline-flex items-center gap-2 px-2 py-1 rounded-xl hover:bg-slate-100/90 dark:hover:bg-slate-800/70 transition-colors max-w-full text-left group"
        title={
          assignees.length > 0
            ? assignees.map((a) => a.user?.name).filter(Boolean).join(', ')
            : 'Assign member'
        }
      >
        {assignees.length === 0 ? (
          <span className="inline-flex items-center gap-1.5 text-slate-400 dark:text-slate-500 text-xs">
            <span className="h-5 w-5 rounded-full border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center shrink-0">
              <UserX className="h-2.5 w-2.5" />
            </span>
            <span className="truncate">Unassigned</span>
          </span>
        ) : (
          <span className="inline-flex items-center gap-2 min-w-0">
            <span className="flex -space-x-1.5 shrink-0">
              {assignees.slice(0, 3).map((a) => (
                <span
                  key={a.userId}
                  className="h-5 w-5 rounded-full ring-2 ring-white dark:ring-[#181d2a] bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center overflow-hidden text-[9px] font-bold text-white shrink-0"
                >
                  {a.user?.avatarUrl ? (
                    <img
                      src={a.user.avatarUrl}
                      alt={a.user.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    a.user?.name?.slice(0, 2).toUpperCase() || 'U'
                  )}
                </span>
              ))}
              {assignees.length > 3 && (
                <span className="h-5 w-5 rounded-full ring-2 ring-white dark:ring-[#181d2a] bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[9px] font-bold flex items-center justify-center shrink-0">
                  +{assignees.length - 3}
                </span>
              )}
            </span>
            <span className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
              {primary?.name || 'Assigned'}
              {assignees.length > 1 ? ` +${assignees.length - 1}` : ''}
            </span>
          </span>
        )}
      </button>

      <FloatingPopover
        anchorEl={triggerRef.current}
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        minWidth={240}
      >
        <div className="p-1 mb-1">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search members..."
              autoFocus
              className="w-full pl-8 pr-6 py-1.5 bg-slate-50 dark:bg-[#0c0d12] border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        <div className="max-h-52 overflow-y-auto space-y-0.5 custom-scrollbar">
          <button
            type="button"
            onClick={() => {
              if (selectedIds.length > 0) onChange([]);
            }}
            className={`w-full px-2.5 py-1.5 rounded-xl flex items-center justify-between text-xs transition-colors ${
              selectedIds.length === 0
                ? 'bg-slate-100 dark:bg-slate-800 font-semibold text-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50'
            }`}
          >
            <span className="flex items-center gap-2">
              <UserX className="h-3.5 w-3.5 text-slate-400" />
              <span>Unassigned</span>
            </span>
            {selectedIds.length === 0 && (
              <Check className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
            )}
          </button>

          <div className="my-1 border-t border-slate-100 dark:border-slate-800/80" />

          {filteredMembers.length === 0 ? (
            <div className="py-3 text-center text-[11px] text-slate-400">
              No members found
            </div>
          ) : (
            filteredMembers.map((member) => {
              const isSelected = selectedIds.includes(member.id);
              return (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => {
                    const next = isSelected
                      ? selectedIds.filter((id) => id !== member.id)
                      : Array.from(new Set([...selectedIds, member.id]));
                    onChange(next);
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2 text-xs transition-colors ${
                    isSelected
                      ? 'bg-indigo-50 dark:bg-indigo-500/15 font-semibold text-indigo-900 dark:text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0 pr-1">
                    {member.avatarUrl ? (
                      <img
                        src={member.avatarUrl}
                        alt={member.name}
                        className="h-5 w-5 rounded-full object-cover shrink-0"
                      />
                    ) : (
                      <span className="h-5 w-5 rounded-full bg-gradient-to-tr from-indigo-500 to-violet-600 text-white text-[9px] font-bold flex items-center justify-center shrink-0">
                        {member.name.charAt(0).toUpperCase()}
                      </span>
                    )}
                    <span className="truncate">{member.name}</span>
                    {member.role === 'OWNER' && (
                      <Crown className="h-3 w-3 text-amber-500 shrink-0" />
                    )}
                    {member.role === 'ADMIN' && (
                      <Shield className="h-3 w-3 text-indigo-500 shrink-0" />
                    )}
                  </span>
                  {isSelected && (
                    <Check className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Footer info bar */}
        <div className="mt-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between px-2 pb-0.5">
          <span className="text-[10px] text-slate-400">
            {selectedIds.length === 0 ? 'No assignees' : `${selectedIds.length} assigned`}
          </span>
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="px-2 py-0.5 text-[10px] font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
          >
            Done
          </button>
        </div>
      </FloatingPopover>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/*  Optional Label Pills Helper (gracefully renders labels if present)        */
/* -------------------------------------------------------------------------- */

export function TaskLabelPills({ labels }: { labels?: TaskLabel[] }) {
  if (!labels || labels.length === 0) return null;
  return (
    <div className="flex items-center gap-1 flex-wrap">
      {labels.map((label) => (
        <span
          key={label.id}
          className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border"
          style={{
            backgroundColor: `${label.color}18`,
            borderColor: `${label.color}40`,
            color: label.color,
          }}
        >
          {label.name}
        </span>
      ))}
    </div>
  );
}
