'use client';

import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { format } from 'date-fns';
import { Board, Task, TaskPriority } from '../../types/kanban.types';
import { formatDueDate } from '../../lib/utils';
import {
  InlineStatusSelect,
  InlinePrioritySelect,
  InlineAssigneeSelect,
  TaskLabelPills,
  MemberOption,
} from './TaskInlineControls';
import { PaginationBar } from './PaginationBar';
import { ConfirmDialog } from '../workspace/ConfirmDialog';
import {
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  SlidersHorizontal,
  Plus,
  Trash2,
  ExternalLink,
  Calendar,
  Pencil,
  Check,
  X,
  Table2,
  RotateCcw,
  Loader2,
  Eye,
} from 'lucide-react';
import { UpdateTaskPayload, CreateQuickTaskPayload } from '../../hooks/useBoardTaskMutations';

type TableColumnKey =
  | 'title'
  | 'status'
  | 'assignee'
  | 'priority'
  | 'dueDate'
  | 'labels'
  | 'createdAt'
  | 'creator'
  | 'updatedAt';

type SortDirection = 'asc' | 'desc';

interface ColumnDef {
  key: TableColumnKey;
  label: string;
  defaultWidth: number;
  minWidth: number;
  maxWidth: number;
  sortable: boolean;
  lockedVisible?: boolean;
  defaultVisible: boolean;
}

const COLUMN_DEFS: ColumnDef[] = [
  {
    key: 'title',
    label: 'Task Name',
    defaultWidth: 320,
    minWidth: 200,
    maxWidth: 640,
    sortable: true,
    lockedVisible: true,
    defaultVisible: true,
  },
  {
    key: 'status',
    label: 'Status',
    defaultWidth: 165,
    minWidth: 130,
    maxWidth: 280,
    sortable: true,
    defaultVisible: true,
  },
  {
    key: 'assignee',
    label: 'Assignee',
    defaultWidth: 185,
    minWidth: 140,
    maxWidth: 300,
    sortable: true,
    defaultVisible: true,
  },
  {
    key: 'priority',
    label: 'Priority',
    defaultWidth: 135,
    minWidth: 115,
    maxWidth: 220,
    sortable: true,
    defaultVisible: true,
  },
  {
    key: 'dueDate',
    label: 'Due Date',
    defaultWidth: 160,
    minWidth: 135,
    maxWidth: 240,
    sortable: true,
    defaultVisible: true,
  },
  {
    key: 'labels',
    label: 'Labels',
    defaultWidth: 150,
    minWidth: 110,
    maxWidth: 280,
    sortable: false,
    defaultVisible: false,
  },
  {
    key: 'createdAt',
    label: 'Created At',
    defaultWidth: 145,
    minWidth: 120,
    maxWidth: 220,
    sortable: true,
    defaultVisible: true,
  },
  {
    key: 'creator',
    label: 'Creator',
    defaultWidth: 150,
    minWidth: 120,
    maxWidth: 240,
    sortable: true,
    defaultVisible: false,
  },
  {
    key: 'updatedAt',
    label: 'Updated At',
    defaultWidth: 145,
    minWidth: 120,
    maxWidth: 220,
    sortable: true,
    defaultVisible: false,
  },
];

const PRIORITY_WEIGHT: Record<TaskPriority, number> = {
  URGENT: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

function getDefaultWidths(): Record<TableColumnKey, number> {
  return COLUMN_DEFS.reduce(
    (acc, col) => {
      acc[col.key] = col.defaultWidth;
      return acc;
    },
    {} as Record<TableColumnKey, number>,
  );
}

function getDefaultVisibility(hasAnyLabels: boolean): Record<TableColumnKey, boolean> {
  return COLUMN_DEFS.reduce(
    (acc, col) => {
      acc[col.key] = col.key === 'labels' ? hasAnyLabels : col.defaultVisible;
      return acc;
    },
    {} as Record<TableColumnKey, boolean>,
  );
}

interface BoardTableViewProps {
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

export const BoardTableView = React.memo(function BoardTableView({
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
}: BoardTableViewProps) {
  const hasAnyLabels = useMemo(
    () => tasks.some((t) => t.labels && t.labels.length > 0),
    [tasks],
  );

  const storageVisibilityKey = `kanban_table_cols:${board.id}`;
  const storageWidthsKey = `kanban_table_widths:${board.id}`;

  // Visible columns state (persisted per board)
  const [visibleColumns, setVisibleColumns] = useState<Record<TableColumnKey, boolean>>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(storageVisibilityKey);
        if (raw) {
          return { ...getDefaultVisibility(hasAnyLabels), ...JSON.parse(raw), title: true };
        }
      } catch {
        // Ignore corrupted localStorage
      }
    }
    return getDefaultVisibility(hasAnyLabels);
  });

  // Column widths state (persisted per board)
  const [columnWidths, setColumnWidths] = useState<Record<TableColumnKey, number>>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(storageWidthsKey);
        if (raw) {
          return { ...getDefaultWidths(), ...JSON.parse(raw) };
        }
      } catch {
        // Ignore corrupted localStorage
      }
    }
    return getDefaultWidths();
  });

  // Persist visibility & widths
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(storageVisibilityKey, JSON.stringify(visibleColumns));
    }
  }, [storageVisibilityKey, visibleColumns]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(storageWidthsKey, JSON.stringify(columnWidths));
    }
  }, [storageWidthsKey, columnWidths]);

  // Sorting state
  const [sortConfig, setSortConfig] = useState<{
    key: TableColumnKey;
    direction: SortDirection;
  } | null>(null);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Column settings popover
  const [isColumnsMenuOpen, setIsColumnsMenuOpen] = useState(false);
  const columnsMenuRef = useRef<HTMLDivElement>(null);

  // Inline title editing state
  const [editingTitleTaskId, setEditingTitleTaskId] = useState<string | null>(null);
  const [editingTitleValue, setEditingTitleValue] = useState('');

  // Inline due date editing state
  const [editingDueDateTaskId, setEditingDueDateTaskId] = useState<string | null>(null);

  // Column resizing active indicator
  const [resizingKey, setResizingKey] = useState<TableColumnKey | null>(null);

  // Delete confirmation dialog state
  const [taskToDelete, setTaskToDelete] = useState<Task | null>(null);

  // Inline quick-add row state
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskColumnId, setNewTaskColumnId] = useState(board.columns[0]?.id || '');
  const [newTaskPriority, setNewTaskPriority] = useState<TaskPriority>('MEDIUM');

  useEffect(() => {
    if (!newTaskColumnId && board.columns.length > 0) {
      setNewTaskColumnId(board.columns[0].id);
    }
  }, [board.columns, newTaskColumnId]);

  // Close columns menu on outside click
  useEffect(() => {
    if (!isColumnsMenuOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (columnsMenuRef.current && !columnsMenuRef.current.contains(e.target as Node)) {
        setIsColumnsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [isColumnsMenuOpen]);

  const columnMap = useMemo(() => {
    const map = new Map<string, { title: string; position: number; color?: string | null }>();
    board.columns.forEach((col, idx) =>
      map.set(col.id, { title: col.title, position: idx, color: col.color }),
    );
    return map;
  }, [board.columns]);

  // Sort rows
  const sortedTasks = useMemo(() => {
    const list = [...tasks];
    if (!sortConfig) {
      // Default board order: column order, then fractional position
      return list.sort((a, b) => {
        const colDiff =
          (columnMap.get(a.columnId)?.position ?? 999) -
          (columnMap.get(b.columnId)?.position ?? 999);
        if (colDiff !== 0) return colDiff;
        return a.position - b.position;
      });
    }

    const dir = sortConfig.direction === 'asc' ? 1 : -1;
    return list.sort((a, b) => {
      switch (sortConfig.key) {
        case 'title':
          return a.title.localeCompare(b.title) * dir;
        case 'status': {
          const aCol = columnMap.get(a.columnId);
          const bCol = columnMap.get(b.columnId);
          const diff = (aCol?.position ?? 999) - (bCol?.position ?? 999);
          return diff !== 0 ? diff * dir : a.position - b.position;
        }
        case 'assignee': {
          const aName = (a.assignees || [])
            .map((item) => item.user?.name)
            .filter(Boolean)
            .join(', ');
          const bName = (b.assignees || [])
            .map((item) => item.user?.name)
            .filter(Boolean)
            .join(', ');
          if (!aName && !bName) return 0;
          if (!aName) return 1;
          if (!bName) return -1;
          return aName.localeCompare(bName) * dir;
        }
        case 'priority': {
          const diff = PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
          return diff !== 0 ? diff * dir : a.title.localeCompare(b.title);
        }
        case 'dueDate': {
          const aTime = a.dueDate ? new Date(a.dueDate).getTime() : null;
          const bTime = b.dueDate ? new Date(b.dueDate).getTime() : null;
          if (aTime === null && bTime === null) return 0;
          if (aTime === null) return 1;
          if (bTime === null) return -1;
          return (aTime - bTime) * dir;
        }
        case 'createdAt':
          return (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) * dir;
        case 'updatedAt':
          return (new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()) * dir;
        case 'creator': {
          const aName = a.creator?.name || '';
          const bName = b.creator?.name || '';
          return aName.localeCompare(bName) * dir;
        }
        default:
          return 0;
      }
    });
  }, [tasks, sortConfig, columnMap]);

  // Reset page when filter shrinks total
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

  const activeColumns = useMemo(
    () => COLUMN_DEFS.filter((col) => visibleColumns[col.key]),
    [visibleColumns],
  );

  // Handle column header sort click (asc -> desc -> clear)
  const handleHeaderSort = (key: TableColumnKey, sortable: boolean) => {
    if (!sortable) return;
    setSortConfig((prev) => {
      if (!prev || prev.key !== key) {
        return { key, direction: key === 'priority' || key === 'createdAt' ? 'desc' : 'asc' };
      }
      if (prev.direction === 'asc') {
        return { key, direction: 'desc' };
      }
      return null;
    });
  };

  // Column resize drag handler
  const startResize = useCallback(
    (e: React.MouseEvent, colDef: ColumnDef) => {
      e.preventDefault();
      e.stopPropagation();

      const startX = e.clientX;
      const startWidth = columnWidths[colDef.key] ?? colDef.defaultWidth;
      setResizingKey(colDef.key);

      const handleMouseMove = (moveEvent: MouseEvent) => {
        const delta = moveEvent.clientX - startX;
        const clamped = Math.min(colDef.maxWidth, Math.max(colDef.minWidth, startWidth + delta));
        setColumnWidths((prev) => ({ ...prev, [colDef.key]: Math.round(clamped) }));
      };

      const handleMouseUp = () => {
        setResizingKey(null);
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUp);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      };

      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    },
    [columnWidths],
  );

  const resetTableLayout = () => {
    setVisibleColumns(getDefaultVisibility(hasAnyLabels));
    setColumnWidths(getDefaultWidths());
    setSortConfig(null);
  };

  // Inline Title Edit Handlers
  const beginTitleEdit = (task: Task) => {
    setEditingTitleTaskId(task.id);
    setEditingTitleValue(task.title);
  };

  const commitTitleEdit = (task: Task) => {
    const trimmed = editingTitleValue.trim();
    setEditingTitleTaskId(null);
    if (!trimmed || trimmed === task.title) return;
    onUpdateTask({
      taskId: task.id,
      version: task.version,
      data: { title: trimmed },
    });
  };

  // Inline Quick Add Row Handler
  const handleInlineCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTaskTitle.trim();
    const targetColId = newTaskColumnId || board.columns[0]?.id;
    if (!trimmed || !targetColId) return;

    onCreateQuickTask({
      columnId: targetColId,
      title: trimmed,
      priority: newTaskPriority,
    });
    setNewTaskTitle('');
  };

  const defaultColId = board.columns[0]?.id || '';
  const visibleCount = activeColumns.length;

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-transparent">
      {/* Table Controls Toolbar */}
      <div className="shrink-0 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 dark:border-slate-800/70 bg-white/40 dark:bg-[#131722]/40 backdrop-blur-sm">
        <div className="flex items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
          <span className="font-semibold text-slate-700 dark:text-slate-200">
            {sortedTasks.length} {sortedTasks.length === 1 ? 'task' : 'tasks'}
          </span>
          {hasActiveFilters && totalUnfilteredTasks !== sortedTasks.length && (
            <span className="text-[11px] text-slate-400">
              (filtered from {totalUnfilteredTasks})
            </span>
          )}
          {sortConfig && (
            <button
              type="button"
              onClick={() => setSortConfig(null)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-[11px] font-semibold hover:bg-indigo-100 dark:hover:bg-indigo-500/25 transition-colors"
            >
              <span>
                Sorted by {COLUMN_DEFS.find((c) => c.key === sortConfig.key)?.label} (
                {sortConfig.direction})
              </span>
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {/* Show / Hide Columns Dropdown */}
          <div className="relative" ref={columnsMenuRef}>
            <button
              type="button"
              onClick={() => setIsColumnsMenuOpen((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all shadow-2xs ${
                isColumnsMenuOpen
                  ? 'bg-indigo-50 border-indigo-200 text-indigo-700 dark:bg-indigo-500/15 dark:border-indigo-500/30 dark:text-indigo-300'
                  : 'bg-white dark:bg-[#131722] border-slate-200/90 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Columns</span>
              <span className="px-1.5 py-0.2 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                {visibleCount}/{COLUMN_DEFS.length}
              </span>
            </button>

            {isColumnsMenuOpen && (
              <div className="absolute right-0 mt-2 w-56 rounded-2xl bg-white dark:bg-[#181d2a] shadow-2xl border border-slate-200/90 dark:border-slate-800/90 p-2 z-50 animate-in fade-in zoom-in-95 duration-150">
                <div className="px-2 py-1.5 border-b border-slate-100 dark:border-slate-800/80 mb-1 flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1">
                    <Eye className="h-3 w-3" /> Toggle Columns
                  </span>
                  <button
                    type="button"
                    onClick={resetTableLayout}
                    title="Reset columns and widths"
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    <RotateCcw className="h-2.5 w-2.5" /> Reset
                  </button>
                </div>

                <div className="space-y-0.5">
                  {COLUMN_DEFS.map((col) => {
                    const checked = !!visibleColumns[col.key];
                    return (
                      <label
                        key={col.key}
                        className={`flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs transition-colors ${
                          col.lockedVisible
                            ? 'opacity-60 cursor-not-allowed text-slate-500 dark:text-slate-400'
                            : 'cursor-pointer text-slate-700 dark:text-slate-200 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <span className="font-medium">{col.label}</span>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={col.lockedVisible}
                          onChange={() => {
                            if (col.lockedVisible) return;
                            setVisibleColumns((prev) => ({
                              ...prev,
                              [col.key]: !prev[col.key],
                            }));
                          }}
                          className="h-3.5 w-3.5 rounded border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-indigo-500"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Primary Create Task Button */}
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

      {/* Spreadsheet Table Container */}
      <div className="flex-1 min-h-0 overflow-auto custom-scrollbar">
        {paginatedTasks.length === 0 && totalUnfilteredTasks === 0 && !hasActiveFilters ? (
          <div className="h-full flex flex-col items-center justify-center p-8 text-center">
            <div className="h-12 w-12 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-500 flex items-center justify-center mb-3">
              <Table2 className="h-6 w-6" />
            </div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Your task table is empty
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
              Add a task to manage priorities, assignees, statuses, and due dates in a spreadsheet view.
            </p>
            {defaultColId && (
              <button
                type="button"
                onClick={() => onOpenCreateModal(defaultColId)}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-sm shadow-indigo-600/20"
              >
                <Plus className="h-3.5 w-3.5" /> Create First Task
              </button>
            )}
          </div>
        ) : (
          <table className="w-full border-collapse table-fixed text-left text-xs">
            <thead className="sticky top-0 z-20 bg-[#f8f9fb]/95 dark:bg-[#131722]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
              <tr>
                {activeColumns.map((col) => {
                  const isSorted = sortConfig?.key === col.key;
                  const width = columnWidths[col.key] ?? col.defaultWidth;
                  const isBeingResized = resizingKey === col.key;

                  return (
                    <th
                      key={col.key}
                      style={{ width: `${width}px`, minWidth: `${col.minWidth}px` }}
                      className="relative select-none border-r border-slate-200/70 dark:border-slate-800/70 last:border-r-0 p-0 font-bold text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400"
                    >
                      <button
                        type="button"
                        disabled={!col.sortable}
                        onClick={() => handleHeaderSort(col.key, col.sortable)}
                        className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left transition-colors ${
                          col.sortable
                            ? 'hover:bg-slate-100/80 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white cursor-pointer'
                            : 'cursor-default'
                        } ${isSorted ? 'text-indigo-600 dark:text-indigo-400' : ''}`}
                      >
                        <span className="truncate">{col.label}</span>
                        {col.sortable && (
                          <span className="shrink-0">
                            {isSorted ? (
                              sortConfig.direction === 'asc' ? (
                                <ArrowUp className="h-3.5 w-3.5 text-indigo-500" />
                              ) : (
                                <ArrowDown className="h-3.5 w-3.5 text-indigo-500" />
                              )
                            ) : (
                              <ArrowUpDown className="h-3 w-3 opacity-35" />
                            )}
                          </span>
                        )}
                      </button>

                      {/* Column Width Resize Handle */}
                      <div
                        role="separator"
                        aria-orientation="vertical"
                        title="Drag to resize column (double-click to reset)"
                        onMouseDown={(e) => startResize(e, col)}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setColumnWidths((prev) => ({
                            ...prev,
                            [col.key]: col.defaultWidth,
                          }));
                        }}
                        className={`absolute top-0 right-0 h-full w-1.5 cursor-col-resize transition-colors ${
                          isBeingResized
                            ? 'bg-indigo-500'
                            : 'hover:bg-indigo-400/70 dark:hover:bg-indigo-500/70'
                        }`}
                      />
                    </th>
                  );
                })}

                {/* Actions Fixed Header */}
                <th
                  style={{ width: '88px', minWidth: '88px' }}
                  className="px-3 py-2.5 text-right font-bold text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400"
                >
                  Actions
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 bg-white/85 dark:bg-[#151a26]/85">
              {paginatedTasks.length === 0 ? (
                <tr>
                  <td colSpan={activeColumns.length + 1} className="py-12 px-4 text-center">
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      No tasks match your current filters
                    </p>
                    <button
                      type="button"
                      onClick={onClearFilters}
                      className="mt-2.5 px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition-opacity"
                    >
                      Clear Filters
                    </button>
                  </td>
                </tr>
              ) : (
                paginatedTasks.map((task) => {
                  const isEditingTitle = editingTitleTaskId === task.id;
                  const isEditingDue = editingDueDateTaskId === task.id;
                  const dueDateInfo = formatDueDate(task.dueDate);
                  const dateInputValue = task.dueDate ? task.dueDate.split('T')[0] : '';

                  return (
                    <tr
                      key={task.id}
                      className="group hover:bg-indigo-50/35 dark:hover:bg-indigo-500/[0.06] transition-colors"
                    >
                      {activeColumns.map((col) => {
                        const width = columnWidths[col.key] ?? col.defaultWidth;

                        if (col.key === 'title') {
                          return (
                            <td
                              key={col.key}
                              style={{ width: `${width}px` }}
                              className="px-3.5 py-2.5 border-r border-slate-100 dark:border-slate-800/60 align-middle"
                            >
                              {isEditingTitle ? (
                                <div className="flex items-center gap-1">
                                  <input
                                    type="text"
                                    value={editingTitleValue}
                                    autoFocus
                                    onChange={(e) => setEditingTitleValue(e.target.value)}
                                    onBlur={() => commitTitleEdit(task)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') commitTitleEdit(task);
                                      if (e.key === 'Escape') setEditingTitleTaskId(null);
                                    }}
                                    className="w-full px-2 py-1 rounded-lg bg-white dark:bg-[#0c0d12] border border-indigo-500 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                                  />
                                  <button
                                    type="button"
                                    onMouseDown={(e) => {
                                      e.preventDefault();
                                      commitTitleEdit(task);
                                    }}
                                    className="p-1 rounded-md text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-500/10"
                                    title="Save title"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center justify-between gap-2 min-w-0">
                                  <button
                                    type="button"
                                    onClick={() => beginTitleEdit(task)}
                                    title="Click to edit title inline"
                                    className="flex-1 min-w-0 text-left truncate font-semibold text-slate-900 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                                  >
                                    {task.title}
                                  </button>
                                  <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => beginTitleEdit(task)}
                                      title="Edit title"
                                      className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                                    >
                                      <Pencil className="h-3 w-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onOpenTaskDetail(task)}
                                      title="Open task details"
                                      className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-indigo-600 hover:text-white transition-colors"
                                    >
                                      Open
                                    </button>
                                  </div>
                                </div>
                              )}
                            </td>
                          );
                        }

                        if (col.key === 'status') {
                          return (
                            <td
                              key={col.key}
                              style={{ width: `${width}px` }}
                              className="px-3 py-2 border-r border-slate-100 dark:border-slate-800/60 align-middle"
                            >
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
                            </td>
                          );
                        }

                        if (col.key === 'assignee') {
                          return (
                            <td
                              key={col.key}
                              style={{ width: `${width}px` }}
                              className="px-2 py-1.5 border-r border-slate-100 dark:border-slate-800/60 align-middle"
                            >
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
                            </td>
                          );
                        }

                        if (col.key === 'priority') {
                          return (
                            <td
                              key={col.key}
                              style={{ width: `${width}px` }}
                              className="px-3 py-2 border-r border-slate-100 dark:border-slate-800/60 align-middle"
                            >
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
                            </td>
                          );
                        }

                        if (col.key === 'dueDate') {
                          return (
                            <td
                              key={col.key}
                              style={{ width: `${width}px` }}
                              className="px-3 py-2 border-r border-slate-100 dark:border-slate-800/60 align-middle"
                            >
                              {isEditingDue ? (
                                <div className="flex items-center gap-1">
                                  <input
                                    type="date"
                                    defaultValue={dateInputValue}
                                    autoFocus
                                    onBlur={() => setEditingDueDateTaskId(null)}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      onUpdateTask({
                                        taskId: task.id,
                                        version: task.version,
                                        data: {
                                          dueDate: val ? new Date(val).toISOString() : null,
                                        },
                                      });
                                      setEditingDueDateTaskId(null);
                                    }}
                                    className="w-full px-1.5 py-1 rounded-lg bg-white dark:bg-[#0c0d12] border border-indigo-500 text-[11px] text-slate-900 dark:text-white focus:outline-none"
                                  />
                                  {dateInputValue && (
                                    <button
                                      type="button"
                                      onMouseDown={(e) => {
                                        e.preventDefault();
                                        onUpdateTask({
                                          taskId: task.id,
                                          version: task.version,
                                          data: { dueDate: null },
                                        });
                                        setEditingDueDateTaskId(null);
                                      }}
                                      title="Clear due date"
                                      className="p-1 rounded text-slate-400 hover:text-rose-500"
                                    >
                                      <X className="h-3 w-3" />
                                    </button>
                                  )}
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setEditingDueDateTaskId(task.id)}
                                  title="Click to edit due date"
                                  className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-xs ${
                                    dueDateInfo.text
                                      ? dueDateInfo.isOverdue
                                        ? 'text-rose-600 dark:text-rose-400 font-bold'
                                        : 'text-slate-700 dark:text-slate-300 font-medium'
                                      : 'text-slate-400 dark:text-slate-600'
                                  }`}
                                >
                                  <Calendar className="h-3 w-3 shrink-0" />
                                  <span className="truncate">
                                    {dueDateInfo.text || 'Set date'}
                                  </span>
                                </button>
                              )}
                            </td>
                          );
                        }

                        if (col.key === 'labels') {
                          return (
                            <td
                              key={col.key}
                              style={{ width: `${width}px` }}
                              className="px-3 py-2 border-r border-slate-100 dark:border-slate-800/60 align-middle"
                            >
                              {task.labels && task.labels.length > 0 ? (
                                <TaskLabelPills labels={task.labels} />
                              ) : (
                                <span className="text-slate-400 dark:text-slate-600">—</span>
                              )}
                            </td>
                          );
                        }

                        if (col.key === 'createdAt') {
                          return (
                            <td
                              key={col.key}
                              style={{ width: `${width}px` }}
                              className="px-3.5 py-2.5 border-r border-slate-100 dark:border-slate-800/60 align-middle text-slate-500 dark:text-slate-400 truncate"
                              title={format(new Date(task.createdAt), 'PPpp')}
                            >
                              {format(new Date(task.createdAt), 'MMM d, yyyy')}
                            </td>
                          );
                        }

                        if (col.key === 'creator') {
                          return (
                            <td
                              key={col.key}
                              style={{ width: `${width}px` }}
                              className="px-3.5 py-2.5 border-r border-slate-100 dark:border-slate-800/60 align-middle text-slate-600 dark:text-slate-300 truncate"
                            >
                              {task.creator?.name || '—'}
                            </td>
                          );
                        }

                        if (col.key === 'updatedAt') {
                          return (
                            <td
                              key={col.key}
                              style={{ width: `${width}px` }}
                              className="px-3.5 py-2.5 border-r border-slate-100 dark:border-slate-800/60 align-middle text-slate-500 dark:text-slate-400 truncate"
                              title={format(new Date(task.updatedAt), 'PPpp')}
                            >
                              {format(new Date(task.updatedAt), 'MMM d, yyyy')}
                            </td>
                          );
                        }

                        return null;
                      })}

                      {/* Actions Cell */}
                      <td className="px-3 py-2 align-middle text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => onOpenTaskDetail(task)}
                            title="Open task details & comments"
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
                      </td>
                    </tr>
                  );
                })
              )}

              {/* Spreadsheet Inline Quick-Add Footer Row */}
              {board.columns.length > 0 && (
                <tr className="bg-slate-50/70 dark:bg-[#10141f]/70 border-t border-slate-200/80 dark:border-slate-800/80">
                  <td colSpan={activeColumns.length + 1} className="px-3.5 py-2">
                    <form
                      onSubmit={handleInlineCreate}
                      className="flex flex-wrap sm:flex-nowrap items-center gap-2"
                    >
                      <Plus className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
                      <input
                        type="text"
                        value={newTaskTitle}
                        onChange={(e) => setNewTaskTitle(e.target.value)}
                        placeholder="Add a new task row and press Enter..."
                        className="flex-1 min-w-[200px] bg-transparent text-xs font-medium text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none py-1"
                      />
                      <select
                        value={newTaskColumnId}
                        onChange={(e) => setNewTaskColumnId(e.target.value)}
                        aria-label="Status for new task"
                        className="px-2 py-1 rounded-lg bg-white dark:bg-[#0c0d12] border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                      >
                        {board.columns.map((col) => (
                          <option key={col.id} value={col.id}>
                            {col.title}
                          </option>
                        ))}
                      </select>
                      <select
                        value={newTaskPriority}
                        onChange={(e) => setNewTaskPriority(e.target.value as TaskPriority)}
                        aria-label="Priority for new task"
                        className="px-2 py-1 rounded-lg bg-white dark:bg-[#0c0d12] border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                      >
                        <option value="LOW">Low</option>
                        <option value="MEDIUM">Medium</option>
                        <option value="HIGH">High</option>
                        <option value="URGENT">Urgent</option>
                      </select>
                      <button
                        type="submit"
                        disabled={!newTaskTitle.trim() || isCreatingTask}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:pointer-events-none text-white text-xs font-semibold transition-all shrink-0"
                      >
                        {isCreatingTask ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          'Add Row'
                        )}
                      </button>
                    </form>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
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
