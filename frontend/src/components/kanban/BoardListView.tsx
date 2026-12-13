'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { format } from 'date-fns';
import {
  Board,
  Column,
  Task,
  TaskPriority,
} from '../../types/kanban.types';
import { formatDueDate } from '../../lib/utils';
import {
  InlineStatusSelect,
  InlinePrioritySelect,
  InlineAssigneeSelect,
  TaskLabelPills,
  MemberOption,
} from './TaskInlineControls';
import { AssigneeSelect } from './AssigneeSelect';
import { PaginationBar } from './PaginationBar';
import { ConfirmDialog } from '../workspace/ConfirmDialog';
import {
  ChevronRight,
  ChevronDown,
  Calendar,
  Clock,
  Plus,
  Trash2,
  ExternalLink,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Check,
  X,
  ListTodo,
  Save,
  User as UserIcon,
  Loader2,
  FileText,
} from 'lucide-react';
import { UpdateTaskPayload, CreateQuickTaskPayload } from '../../hooks/useBoardTaskMutations';

type ListSortField = 'boardOrder' | 'dueDate' | 'priority' | 'createdAt';
type SortDirection = 'asc' | 'desc';

const PRIORITY_WEIGHT: Record<TaskPriority, number> = {
  URGENT: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

interface BoardListViewProps {
  board: Board;
  tasks: Task[];
  totalUnfilteredTasks: number;
  hasActiveFilters: boolean;
  members: MemberOption[];
  onClearFilters: () => void;
  onOpenTaskDetail: (task: Task) => void;
  onOpenCreateModal: (defaultColumnId: string) => void;
  onUpdateTask: (payload: UpdateTaskPayload) => void;
  onDeleteTask: (taskId: string) => void;
  onCreateQuickTask: (payload: CreateQuickTaskPayload) => void;
  isDeletingTask?: boolean;
  isCreatingTask?: boolean;
}

interface ExpandedTaskEditorProps {
  task: Task;
  board: Board;
  columns: Column[];
  onSave: (data: UpdateTaskPayload['data']) => void;
  onOpenDetail: () => void;
  onRequestDelete: () => void;
}

function ExpandedTaskEditor({
  task,
  board,
  columns,
  onSave,
  onOpenDetail,
  onRequestDelete,
}: ExpandedTaskEditorProps) {
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description || '');
  const [dueDate, setDueDate] = useState(task.dueDate ? task.dueDate.split('T')[0] : '');
  const [savedFlash, setSavedFlash] = useState(false);

  // Sync local form state when remote WebSocket update arrives
  useEffect(() => {
    setTitle(task.title);
    setDescription(task.description || '');
    setDueDate(task.dueDate ? task.dueDate.split('T')[0] : '');
  }, [task.id, task.title, task.description, task.dueDate, task.version]);

  const isDirty =
    title.trim() !== task.title ||
    description !== (task.description || '') ||
    dueDate !== (task.dueDate ? task.dueDate.split('T')[0] : '');

  const handleSaveText = () => {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setTitle(task.title);
      return;
    }
    onSave({
      title: trimmedTitle,
      description,
      dueDate: dueDate ? new Date(dueDate).toISOString() : null,
    });
    setSavedFlash(true);
    setTimeout(() => setSavedFlash(false), 1600);
  };

  return (
    <div className="px-4 sm:px-5 pb-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-[#10141f]/70 space-y-4 animate-in fade-in duration-150">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Left 2 Columns: Title & Description */}
        <div className="lg:col-span-2 space-y-3">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
              Task Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && isDirty) handleSaveText();
              }}
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0c0d12] border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 transition-all"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1 flex items-center gap-1.5">
              <FileText className="h-3 w-3 text-indigo-500" />
              Description
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Add task details, acceptance criteria, or notes..."
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0c0d12] border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 placeholder-slate-400 leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 transition-all"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!isDirty || !title.trim()}
              onClick={handleSaveText}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:pointer-events-none text-white text-xs font-semibold shadow-xs shadow-indigo-600/20 transition-all"
            >
              <Save className="h-3.5 w-3.5" />
              Save Changes
            </button>
            {isDirty && (
              <button
                type="button"
                onClick={() => {
                  setTitle(task.title);
                  setDescription(task.description || '');
                  setDueDate(task.dueDate ? task.dueDate.split('T')[0] : '');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
              >
                <X className="h-3 w-3" /> Discard
              </button>
            )}
            {savedFlash && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                <Check className="h-3.5 w-3.5" /> Saved
              </span>
            )}
          </div>
        </div>

        {/* Right Column: Structured Properties */}
        <div className="space-y-3 bg-white/80 dark:bg-[#131722]/90 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl p-3.5">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Status
              </label>
              <select
                value={task.columnId}
                onChange={(e) => onSave({ columnId: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              >
                {columns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Priority
              </label>
              <select
                value={task.priority}
                onChange={(e) => onSave({ priority: e.target.value as TaskPriority })}
                className="w-full px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              >
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
              Due Date
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={dueDate}
                onChange={(e) => {
                  const next = e.target.value;
                  setDueDate(next);
                  onSave({ dueDate: next ? new Date(next).toISOString() : null });
                }}
                className="flex-1 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
              {dueDate && (
                <button
                  type="button"
                  onClick={() => {
                    setDueDate('');
                    onSave({ dueDate: null });
                  }}
                  title="Clear due date"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1 flex items-center gap-1">
              <UserIcon className="h-3 w-3 text-indigo-500" />
              Assignee
            </label>
            <AssigneeSelect
              workspaceId={board.workspaceId}
              workspaceMembers={board.workspace?.members || []}
              members={board.members || []}
              selectedAssigneeIds={(task.assignees || []).map((a) => a.userId)}
              onChange={(assigneeIds) => onSave({ assigneeIds })}
            />
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="truncate">
              Created {format(new Date(task.createdAt), 'MMM d, yyyy')}
              {task.creator?.name ? ` by ${task.creator.name}` : ''}
            </span>
            <span className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold shrink-0">
              v{task.version}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={onOpenDetail}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-indigo-50 dark:bg-slate-800 dark:hover:bg-indigo-500/20 text-slate-700 hover:text-indigo-600 dark:text-slate-200 dark:hover:text-indigo-300 text-xs font-semibold transition-colors"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Comments & Full Details
            </button>
            <button
              type="button"
              onClick={onRequestDelete}
              title="Delete task"
              className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export const BoardListView = React.memo(function BoardListView({
  board,
  tasks,
  totalUnfilteredTasks,
  hasActiveFilters,
  members,
  onClearFilters,
  onOpenTaskDetail,
  onOpenCreateModal,
  onUpdateTask,
  onDeleteTask,
  onCreateQuickTask,
  isDeletingTask = false,
  isCreatingTask = false,
}: BoardListViewProps) {
  const [sortField, setSortField] = useState<ListSortField>('boardOrder');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const [expandedTaskIds, setExpandedTaskIds] = useState<Set<string>>(new Set());
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [taskToDelete, setTaskToDelete] = useState<Task | null>(null);

  // Quick-add inline form state
  const [quickTitle, setQuickTitle] = useState('');
  const [quickColumnId, setQuickColumnId] = useState(board.columns[0]?.id || '');
  const [quickPriority, setQuickPriority] = useState<TaskPriority>('MEDIUM');

  useEffect(() => {
    if (!quickColumnId && board.columns.length > 0) {
      setQuickColumnId(board.columns[0].id);
    }
  }, [board.columns, quickColumnId]);

  const columnOrderMap = useMemo(() => {
    const map = new Map<string, number>();
    board.columns.forEach((col, idx) => map.set(col.id, idx));
    return map;
  }, [board.columns]);

  // Sort tasks
  const sortedTasks = useMemo(() => {
    const list = [...tasks];
    const dir = sortDirection === 'asc' ? 1 : -1;

    list.sort((a, b) => {
      if (sortField === 'boardOrder') {
        const colDiff = (columnOrderMap.get(a.columnId) ?? 999) - (columnOrderMap.get(b.columnId) ?? 999);
        if (colDiff !== 0) return colDiff * dir;
        return (a.position - b.position) * dir;
      }

      if (sortField === 'priority') {
        const diff = PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
        return diff !== 0 ? diff * dir : a.title.localeCompare(b.title);
      }

      if (sortField === 'dueDate') {
        const aTime = a.dueDate ? new Date(a.dueDate).getTime() : null;
        const bTime = b.dueDate ? new Date(b.dueDate).getTime() : null;
        if (aTime === null && bTime === null) return 0;
        if (aTime === null) return 1; // Always keep tasks without due dates at the end
        if (bTime === null) return -1;
        return (aTime - bTime) * dir;
      }

      if (sortField === 'createdAt') {
        const aTime = new Date(a.createdAt).getTime();
        const bTime = new Date(b.createdAt).getTime();
        return (aTime - bTime) * dir;
      }

      return 0;
    });

    return list;
  }, [tasks, sortField, sortDirection, columnOrderMap]);

  // Reset to page 1 when filtered set shrinks below current page
  useEffect(() => {
    const totalPages = Math.max(1, Math.ceil(sortedTasks.length / pageSize));
    if (currentPage > totalPages) {
      setCurrentPage(1);
    }
  }, [sortedTasks.length, pageSize, currentPage]);

  const paginatedTasks = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return sortedTasks.slice(start, start + pageSize);
  }, [sortedTasks, currentPage, pageSize]);

  const toggleExpand = (taskId: string) => {
    setExpandedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  };

  const handleSortClick = (field: ListSortField) => {
    if (sortField === field) {
      setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection(field === 'priority' || field === 'createdAt' ? 'desc' : 'asc');
    }
  };

  const handleQuickAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickTitle.trim();
    const targetColId = quickColumnId || board.columns[0]?.id;
    if (!trimmed || !targetColId) return;

    onCreateQuickTask({
      columnId: targetColId,
      title: trimmed,
      priority: quickPriority,
    });
    setQuickTitle('');
  };

  const defaultColId = board.columns[0]?.id || '';

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-transparent">
      {/* List View Action & Sort Header */}
      <div className="shrink-0 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 dark:border-slate-800/70 bg-white/40 dark:bg-[#131722]/40 backdrop-blur-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mr-1">
            Sort by
          </span>
          {(
            [
              { id: 'boardOrder', label: 'Board Order' },
              { id: 'dueDate', label: 'Due Date' },
              { id: 'priority', label: 'Priority' },
              { id: 'createdAt', label: 'Created Date' },
            ] as Array<{ id: ListSortField; label: string }>
          ).map((option) => {
            const isActive = sortField === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => handleSortClick(option.id)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold border transition-all ${
                  isActive
                    ? 'bg-indigo-50 dark:bg-indigo-500/15 border-indigo-200 dark:border-indigo-500/30 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                    : 'bg-white/80 dark:bg-[#131722] border-slate-200/80 dark:border-slate-800/80 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <span>{option.label}</span>
                {isActive ? (
                  sortDirection === 'asc' ? (
                    <ArrowUp className="h-3 w-3" />
                  ) : (
                    <ArrowDown className="h-3 w-3" />
                  )
                ) : (
                  <ArrowUpDown className="h-3 w-3 opacity-40" />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2.5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {sortedTasks.length} {sortedTasks.length === 1 ? 'task' : 'tasks'}
            {hasActiveFilters && totalUnfilteredTasks !== sortedTasks.length
              ? ` of ${totalUnfilteredTasks}`
              : ''}
          </span>
          {defaultColId && (
            <button
              type="button"
              onClick={() => onOpenCreateModal(defaultColId)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-sm shadow-indigo-600/20 transition-all hover:scale-[1.02] active:scale-[0.98]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Task</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Scrollable Vertical List */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4 space-y-2.5 custom-scrollbar">
        {/* Quick Inline Task Creation Bar */}
        {board.columns.length > 0 && (
          <form
            onSubmit={handleQuickAddSubmit}
            className="flex flex-wrap sm:flex-nowrap items-center gap-2 p-2.5 rounded-2xl border border-dashed border-slate-300/90 dark:border-slate-700/80 bg-white/60 dark:bg-[#131722]/60 hover:border-indigo-400/60 dark:hover:border-indigo-500/60 focus-within:border-indigo-500 focus-within:bg-white dark:focus-within:bg-[#181d2a] transition-all"
          >
            <div className="h-7 w-7 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <Plus className="h-4 w-4" />
            </div>
            <input
              type="text"
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder="Quick add a task title and press Enter..."
              className="flex-1 min-w-[180px] bg-transparent text-xs font-medium text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none px-1"
            />
            <select
              value={quickColumnId}
              onChange={(e) => setQuickColumnId(e.target.value)}
              aria-label="Column for new task"
              className="px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            >
              {board.columns.map((col) => (
                <option key={col.id} value={col.id}>
                  {col.title}
                </option>
              ))}
            </select>
            <select
              value={quickPriority}
              onChange={(e) => setQuickPriority(e.target.value as TaskPriority)}
              aria-label="Priority for new task"
              className="px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            >
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="URGENT">Urgent</option>
            </select>
            <button
              type="submit"
              disabled={!quickTitle.trim() || isCreatingTask}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:pointer-events-none text-white text-xs font-semibold transition-all shrink-0"
            >
              {isCreatingTask ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                'Add'
              )}
            </button>
          </form>
        )}

        {/* Empty State */}
        {paginatedTasks.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 px-4 text-center rounded-3xl border border-dashed border-slate-200 dark:border-slate-800 bg-white/50 dark:bg-[#131722]/40">
            <div className="h-12 w-12 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-500 flex items-center justify-center mb-3">
              <ListTodo className="h-6 w-6" />
            </div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {hasActiveFilters ? 'No tasks match your filters' : 'No tasks on this board yet'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
              {hasActiveFilters
                ? 'Try adjusting your search query, status, priority, or assignee filters.'
                : 'Create your first task to start organizing work across Kanban, List, and Table views.'}
            </p>
            <div className="mt-4 flex items-center gap-2">
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={onClearFilters}
                  className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold transition-all hover:opacity-90"
                >
                  Clear Filters
                </button>
              ) : (
                defaultColId && (
                  <button
                    type="button"
                    onClick={() => onOpenCreateModal(defaultColId)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-sm shadow-indigo-600/20 transition-all"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Create First Task
                  </button>
                )
              )}
            </div>
          </div>
        ) : (
          /* Task Rows */
          paginatedTasks.map((task) => {
            const isExpanded = expandedTaskIds.has(task.id);
            const dueDateInfo = formatDueDate(task.dueDate);
            const createdText = format(new Date(task.createdAt), 'MMM d, yyyy');

            return (
              <div
                key={task.id}
                className={`rounded-2xl border transition-all duration-150 overflow-hidden ${
                  isExpanded
                    ? 'border-indigo-300/90 dark:border-indigo-500/40 bg-white dark:bg-[#181d2a] shadow-md'
                    : 'border-slate-200/90 dark:border-slate-800/90 bg-white/95 dark:bg-[#181d2a]/95 hover:border-indigo-300/60 dark:hover:border-indigo-500/40 shadow-2xs hover:shadow-sm'
                }`}
              >
                {/* Collapsed Main Row */}
                <div
                  onClick={() => toggleExpand(task.id)}
                  className="px-3.5 sm:px-4 py-3 flex flex-col lg:flex-row lg:items-center gap-3 cursor-pointer select-none"
                >
                  {/* Left: Expand Chevron + Title + Labels */}
                  <div className="flex items-start sm:items-center gap-2.5 flex-1 min-w-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleExpand(task.id);
                      }}
                      aria-label={isExpanded ? 'Collapse task details' : 'Expand task details'}
                      className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 mt-0.5 sm:mt-0"
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-4 w-4 text-indigo-500" />
                      ) : (
                        <ChevronRight className="h-4 w-4" />
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs sm:text-[13px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {task.title}
                        </span>
                        <TaskLabelPills labels={task.labels} />
                      </div>
                      {!isExpanded && task.description && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {task.description}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Right: Status, Priority, Assignee, Due Date, Created Date, Actions */}
                  <div
                    className="flex flex-wrap items-center gap-2 sm:gap-3 pl-7 lg:pl-0 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {/* Status / Column */}
                    <div className="w-32 sm:w-36 flex items-center">
                      <InlineStatusSelect
                        columnId={task.columnId}
                        columns={board.columns}
                        compact
                        onChange={(nextColumnId) =>
                          onUpdateTask({
                            taskId: task.id,
                            version: task.version,
                            data: { columnId: nextColumnId },
                          })
                        }
                      />
                    </div>

                    {/* Priority */}
                    <div className="w-24 flex items-center">
                      <InlinePrioritySelect
                        priority={task.priority}
                        onChange={(nextPriority) =>
                          onUpdateTask({
                            taskId: task.id,
                            version: task.version,
                            data: { priority: nextPriority },
                          })
                        }
                      />
                    </div>

                    {/* Assignees */}
                    <div className="w-36 flex items-center">
                      <InlineAssigneeSelect
                        assignees={task.assignees || []}
                        members={members}
                        onChange={(assigneeIds) =>
                          onUpdateTask({
                            taskId: task.id,
                            version: task.version,
                            data: { assigneeIds },
                          })
                        }
                      />
                    </div>

                    {/* Due Date */}
                    <div className="w-24 flex items-center">
                      {dueDateInfo.text ? (
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                            dueDateInfo.isOverdue
                              ? 'text-rose-600 dark:text-rose-400 font-bold'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                          title={task.dueDate ? format(new Date(task.dueDate), 'PPP') : ''}
                        >
                          <Calendar className="h-3 w-3 shrink-0" />
                          <span>{dueDateInfo.text}</span>
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-400 dark:text-slate-600">
                          No due date
                        </span>
                      )}
                    </div>

                    {/* Created Date */}
                    <div
                      className="hidden xl:flex w-28 items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500"
                      title={`Created ${format(new Date(task.createdAt), 'PPpp')}`}
                    >
                      <Clock className="h-3 w-3 shrink-0" />
                      <span>{createdText}</span>
                    </div>

                    {/* Quick Actions */}
                    <div className="flex items-center gap-1 ml-auto lg:ml-0">
                      <button
                        type="button"
                        onClick={() => onOpenTaskDetail(task)}
                        title="Open full task details & comments"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 transition-colors"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setTaskToDelete(task)}
                        title="Delete task"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Expanded Inline Details & Editor */}
                {isExpanded && (
                  <ExpandedTaskEditor
                    task={task}
                    board={board}
                    columns={board.columns}
                    onSave={(data) =>
                      onUpdateTask({
                        taskId: task.id,
                        version: task.version,
                        data,
                      })
                    }
                    onOpenDetail={() => onOpenTaskDetail(task)}
                    onRequestDelete={() => setTaskToDelete(task)}
                  />
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Pagination Bar */}
      <PaginationBar
        currentPage={currentPage}
        pageSize={pageSize}
        totalItems={sortedTasks.length}
        onPageChange={setCurrentPage}
        onPageSizeChange={setPageSize}
      />

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={!!taskToDelete}
        title="Delete Task"
        message={
          taskToDelete
            ? `Are you sure you want to permanently delete "${taskToDelete.title}"? This will remove it from Kanban, List, and Table views for all collaborators.`
            : ''
        }
        confirmText="Delete Task"
        isDestructive
        isLoading={isDeletingTask}
        onCancel={() => setTaskToDelete(null)}
        onConfirm={() => {
          if (taskToDelete) {
            onDeleteTask(taskToDelete.id);
            setTaskToDelete(null);
          }
        }}
      />
    </div>
  );
});
