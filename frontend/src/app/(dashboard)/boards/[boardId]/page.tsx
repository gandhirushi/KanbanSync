'use client';

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../../../lib/api-client';
import { Board, Task, TaskPriority } from '../../../../types/kanban.types';
import { useKanbanSync } from '../../../../hooks/useKanbanSync';
import { useBoardPresence } from '../../../../hooks/useBoardPresence';
import { useBoardViewPreference } from '../../../../hooks/useBoardViewPreference';
import { useBoardTaskMutations } from '../../../../hooks/useBoardTaskMutations';
import { BoardPresence } from '../../../../components/kanban/BoardPresence';
import { BoardFilterBar } from '../../../../components/kanban/BoardFilterBar';
import { BoardViewSwitcher } from '../../../../components/kanban/BoardViewSwitcher';
import { KanbanBoard } from '../../../../components/kanban/KanbanBoard';
import { BoardListView } from '../../../../components/kanban/BoardListView';
import { BoardTableView } from '../../../../components/kanban/BoardTableView';
import { BoardCalendarView } from '../../../../components/kanban/calendar/BoardCalendarView';
import { TaskDetailModal } from '../../../../components/kanban/TaskDetailModal';
import { TaskCreateModal } from '../../../../components/kanban/TaskCreateModal';
import { ColumnCreateModal } from '../../../../components/kanban/ColumnCreateModal';
import {
  ChevronRight,
  KanbanSquare,
  Building2,
  ChevronLeft,
  AlertTriangle,
  X,
} from 'lucide-react';

export default function BoardPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const boardId = params.boardId as string;
  const taskIdParam = searchParams.get('taskId');

  // Filter states (shared across Kanban, List, and Table views)
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPriority, setSelectedPriority] = useState<TaskPriority | 'ALL'>('ALL');
  const [selectedAssigneeId, setSelectedAssigneeId] = useState<string | 'ALL'>('ALL');
  const [selectedColumnId, setSelectedColumnId] = useState<string | 'ALL'>('ALL');

  // Modal states
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(taskIdParam);
  const [createTaskColumnId, setCreateTaskColumnId] = useState<string | null>(null);
  const [isColumnModalOpen, setIsColumnModalOpen] = useState(false);

  // Sync taskId if query param changes
  useEffect(() => {
    if (taskIdParam) {
      setSelectedTaskId(taskIdParam);
    }
  }, [taskIdParam]);

  // TanStack Query for Board Data (single source of truth for all views)
  const { data: board, isLoading, error } = useQuery<Board>({
    queryKey: ['board', boardId],
    queryFn: async () => {
      const res = await apiClient.get<Board>(`/boards/${boardId}`);
      return res.data;
    },
    enabled: !!boardId,
  });

  // Real-time synchronization hooks
  useKanbanSync(boardId);
  const { activeUsers, typingUsers, emitTyping } = useBoardPresence(boardId);

  // Per-user per-board view preference (Kanban | List | Table)
  const { viewType, setViewType } = useBoardViewPreference(boardId, board?.preferredView);

  // Consolidate unique assignees from workspace members, board members, and task assignees
  const availableAssignees = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; email?: string; avatarUrl?: string | null; role?: string }
    >();

    // Workspace members
    (board?.workspace?.members || []).forEach((wm) => {
      if (wm.user && !map.has(wm.userId)) {
        map.set(wm.userId, {
          id: wm.userId,
          name: wm.user.name,
          email: wm.user.email,
          avatarUrl: wm.user.avatarUrl,
          role: wm.role,
        });
      }
    });

    // Board members
    (board?.members || []).forEach((bm) => {
      if (bm.user && !map.has(bm.userId)) {
        map.set(bm.userId, {
          id: bm.userId,
          name: bm.user.name,
          email: bm.user.email,
          avatarUrl: bm.user.avatarUrl,
          role: bm.role,
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [board?.workspace?.members, board?.members]);

  // Shared optimistic task mutations across List & Table views
  const {
    updateTask,
    deleteTask,
    createTask,
    isDeletingTask,
    isCreatingTask,
    errorToast,
    dismissError,
  } = useBoardTaskMutations(boardId, availableAssignees);

  // Stable event handlers to prevent child component re-renders
  const handleTaskClick = useCallback((task: Task) => {
    setSelectedTaskId(task.id);
  }, []);

  const handleAddTask = useCallback((colId: string) => {
    setCreateTaskColumnId(colId);
  }, []);

  const handleAddColumn = useCallback(() => {
    setIsColumnModalOpen(true);
  }, []);

  const handleCloseTaskDetail = useCallback(() => {
    setSelectedTaskId(null);
    if (taskIdParam) {
      router.replace(`/boards/${boardId}`, { scroll: false });
    }
  }, [taskIdParam, router, boardId]);

  const handleCloseCreateModal = useCallback(() => {
    setCreateTaskColumnId(null);
  }, []);

  const handleCloseColumnModal = useCallback(() => {
    setIsColumnModalOpen(false);
  }, []);

  const clearAllFilters = useCallback(() => {
    setSearchQuery('');
    setSelectedPriority('ALL');
    setSelectedAssigneeId('ALL');
    setSelectedColumnId('ALL');
  }, []);

  // Filter tasks based on search, status/column, priority, and assignee
  const filteredTasksByColumn = useMemo(() => {
    if (!board) return {};

    const mapping: Record<string, Task[]> = {};
    const q = searchQuery.toLowerCase().trim();

    board.columns.forEach((col) => {
      if (selectedColumnId !== 'ALL' && col.id !== selectedColumnId) {
        mapping[col.id] = [];
        return;
      }

      const filtered = (col.tasks || []).filter((task) => {
        // Search query
        if (
          q &&
          !task.title.toLowerCase().includes(q) &&
          !(task.description || '').toLowerCase().includes(q)
        ) {
          return false;
        }

        // Priority filter
        if (selectedPriority !== 'ALL' && task.priority !== selectedPriority) {
          return false;
        }

        // Assignee filter: Supports All, Unassigned, or specific assignee ID
        if (selectedAssigneeId === 'UNASSIGNED') {
          if (task.assignees && task.assignees.length > 0) {
            return false;
          }
        } else if (
          selectedAssigneeId !== 'ALL' &&
          !task.assignees?.some((a) => a.userId === selectedAssigneeId)
        ) {
          return false;
        }

        return true;
      });

      // Sort by fractional position
      filtered.sort((a, b) => a.position - b.position);
      mapping[col.id] = filtered;
    });

    return mapping;
  }, [board, searchQuery, selectedPriority, selectedAssigneeId, selectedColumnId]);

  // Flattened filtered task list for List & Table views (derived directly from shared cache)
  const flattenedFilteredTasks = useMemo(() => {
    if (!board) return [];
    const list: Task[] = [];
    board.columns.forEach((col) => {
      const colTasks = filteredTasksByColumn[col.id] || [];
      list.push(...colTasks);
    });
    return list;
  }, [board, filteredTasksByColumn]);

  const totalUnfilteredTasks = useMemo(() => {
    if (!board) return 0;
    return board.columns.reduce((sum, col) => sum + (col.tasks?.length || 0), 0);
  }, [board?.columns]);

  const hasActiveFilters =
    searchQuery !== '' ||
    selectedPriority !== 'ALL' ||
    selectedAssigneeId !== 'ALL' ||
    selectedColumnId !== 'ALL';

  if (isLoading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-slate-500 dark:text-slate-400 p-8">
        <div className="h-10 w-10 skeleton rounded-xl mb-3" />
        <p className="text-xs font-medium">Loading collaborative board...</p>
      </div>
    );
  }

  if (error || !board) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-slate-500 dark:text-slate-400 p-8 text-center animate-fade-in">
        <KanbanSquare className="h-12 w-12 text-slate-300 dark:text-slate-700 mb-3" />
        <h2 className="text-base font-bold text-slate-800 dark:text-white">Board not found or access denied</h2>
        <p className="text-xs text-slate-500 mt-1 max-w-sm">
          You may not have permissions to view this board or it has been removed.
        </p>
        <Link
          href="/workspaces"
          className="mt-4 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm shadow-indigo-600/20 transition-all hover:scale-[1.02]"
        >
          <ChevronLeft className="h-4 w-4" /> Return to Workspaces
        </Link>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-transparent transition-colors duration-200">
      {/* Board Navigation Bar */}
      <div className="min-h-14 py-2 px-4 sm:px-6 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/40 dark:bg-[#131722]/50 backdrop-blur-md flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 text-xs min-w-0">
          <Link
            href="/workspaces"
            className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white font-medium transition-colors hidden sm:inline"
          >
            Workspaces
          </Link>
          <ChevronRight className="h-3.5 w-3.5 text-slate-400 dark:text-slate-600 shrink-0 hidden sm:inline" />
          <Link
            href={`/workspaces/${board.workspace?.slug || ''}`}
            className="flex items-center gap-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white font-medium transition-colors truncate max-w-[140px]"
          >
            <Building2 className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
            <span className="truncate">{board.workspace?.name || 'Workspace'}</span>
          </Link>
          <ChevronRight className="h-3.5 w-3.5 text-slate-400 dark:text-slate-600 shrink-0" />
          <div className="flex items-center gap-1.5 min-w-0">
            <div className="h-5 w-5 rounded-md bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-200/60 dark:border-indigo-500/20 flex items-center justify-center shrink-0">
              <KanbanSquare className="h-3 w-3" />
            </div>
            <h2 className="font-bold text-slate-900 dark:text-white tracking-tight truncate max-w-[160px] sm:max-w-[260px] lg:max-w-none">
              {board.title}
            </h2>
          </div>
        </div>

        {/* View Selector & Live Active Viewers Presence */}
        <div className="flex items-center gap-3 ml-auto">
          <BoardViewSwitcher activeView={viewType} onChange={setViewType} />
          <BoardPresence activeUsers={activeUsers} />
        </div>
      </div>

      {/* Shared Error / OCC Conflict Toast */}
      {errorToast && (
        <div className="fixed top-20 right-6 z-50 px-4 py-3 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-900 dark:text-amber-200 text-xs shadow-xl backdrop-blur-md flex items-center gap-2.5 animate-in fade-in slide-in-from-top-2 duration-150">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
          <span className="font-medium">{errorToast}</span>
          <button
            type="button"
            onClick={dismissError}
            className="p-0.5 rounded hover:bg-amber-500/20 transition-colors"
            aria-label="Dismiss error"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Filter and Search Bar */}
      <BoardFilterBar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        selectedPriority={selectedPriority}
        onPriorityChange={setSelectedPriority}
        selectedAssigneeId={selectedAssigneeId}
        onAssigneeChange={setSelectedAssigneeId}
        columns={viewType !== 'KANBAN' || selectedColumnId !== 'ALL' ? board.columns : []}
        selectedColumnId={selectedColumnId}
        onColumnChange={
          viewType !== 'KANBAN' || selectedColumnId !== 'ALL'
            ? setSelectedColumnId
            : undefined
        }
        assignees={availableAssignees}
        workspaceMembers={board.workspace?.members || []}
        members={board.members || []}
      />

      {/* Active Board View (All three views share the exact same board cache & live sync) */}
      {viewType === 'KANBAN' && (
        <KanbanBoard
          board={board}
          filteredTasksByColumn={filteredTasksByColumn}
          onTaskClick={handleTaskClick}
          onAddTask={handleAddTask}
          onAddColumn={handleAddColumn}
        />
      )}

      {viewType === 'LIST' && (
        <BoardListView
          board={board}
          tasks={flattenedFilteredTasks}
          totalUnfilteredTasks={totalUnfilteredTasks}
          hasActiveFilters={hasActiveFilters}
          members={availableAssignees}
          onClearFilters={clearAllFilters}
          onOpenTaskDetail={handleTaskClick}
          onOpenCreateModal={handleAddTask}
          onUpdateTask={updateTask}
          onDeleteTask={deleteTask}
          onCreateQuickTask={createTask}
          isDeletingTask={isDeletingTask}
          isCreatingTask={isCreatingTask}
        />
      )}

      {viewType === 'TABLE' && (
        <BoardTableView
          board={board}
          tasks={flattenedFilteredTasks}
          totalUnfilteredTasks={totalUnfilteredTasks}
          hasActiveFilters={hasActiveFilters}
          members={availableAssignees}
          onClearFilters={clearAllFilters}
          onOpenTaskDetail={handleTaskClick}
          onOpenCreateModal={handleAddTask}
          onUpdateTask={updateTask}
          onDeleteTask={deleteTask}
          onCreateQuickTask={createTask}
          isDeletingTask={isDeletingTask}
          isCreatingTask={isCreatingTask}
        />
      )}

      {viewType === 'CALENDAR' && (
        <BoardCalendarView
          board={board}
          tasks={flattenedFilteredTasks}
          columns={board.columns}
          onTaskClick={handleTaskClick}
          onUpdateTask={updateTask}
          onOpenCreateModal={handleAddTask}
        />
      )}

      {/* Task Details Slide-Over Modal */}
      {selectedTaskId && (
        <TaskDetailModal
          taskId={selectedTaskId}
          boardId={board.id}
          workspaceId={board.workspaceId}
          columns={board.columns}
          members={board.members || []}
          workspaceMembers={board.workspace?.members || []}
          typingUsers={typingUsers}
          emitTyping={emitTyping}
          onClose={handleCloseTaskDetail}
        />
      )}

      {/* Fast Task Creation Modal */}
      {createTaskColumnId && (
        <TaskCreateModal
          boardId={board.id}
          workspaceId={board.workspaceId}
          defaultColumnId={createTaskColumnId}
          columns={board.columns}
          members={board.members || []}
          workspaceMembers={board.workspace?.members || []}
          onClose={handleCloseCreateModal}
        />
      )}

      {/* Column Creation Modal */}
      {isColumnModalOpen && (
        <ColumnCreateModal
          boardId={board.id}
          onClose={handleCloseColumnModal}
        />
      )}
    </div>
  );
}
