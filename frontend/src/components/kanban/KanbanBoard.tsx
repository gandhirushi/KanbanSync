'use client';

import React, { useState, useCallback, useMemo } from 'react';
import {
  DndContext,
  DragOverlay,
  closestCorners,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragStartEvent,
  DragEndEvent,
  DragOverEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  horizontalListSortingStrategy,
} from '@dnd-kit/sortable';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Board, Column, Task } from '../../types/kanban.types';
import { KanbanColumn } from './KanbanColumn';
import { KanbanCard } from './KanbanCard';
import { apiClient } from '../../lib/api-client';
import { Plus, AlertTriangle } from 'lucide-react';

/**
 * Fractional index spacing constant — MUST match backend FRACTIONAL_INDEX_SPACING = 1000.0
 * in `backend/src/common/utils/fractional-index.util.ts`.
 * Using 65536 previously caused a mismatch where the frontend computed positions
 * inconsistent with backend rebalance thresholds.
 */
const FRACTIONAL_INDEX_SPACING = 1000;

/**
 * Calculates the new position for a task inserted between prevPos and nextPos.
 * Mirrors the backend `calculateNewPosition` logic so optimistic positions are
 * always consistent with what the server will store.
 */
function calculateClientPosition(
  prevPos: number | undefined,
  nextPos: number | undefined,
): number {
  const hasPrev = prevPos !== undefined;
  const hasNext = nextPos !== undefined;

  if (!hasPrev && !hasNext) return FRACTIONAL_INDEX_SPACING;
  if (!hasPrev && hasNext) return (nextPos as number) / 2;
  if (hasPrev && !hasNext) return (prevPos as number) + FRACTIONAL_INDEX_SPACING;
  return ((prevPos as number) + (nextPos as number)) / 2;
}

interface KanbanBoardProps {
  board: Board;
  filteredTasksByColumn: Record<string, Task[]>;
  onTaskClick: (task: Task) => void;
  onAddTask: (columnId: string) => void;
  onAddColumn: () => void;
}

export const KanbanBoard = React.memo(function KanbanBoard({
  board,
  filteredTasksByColumn,
  onTaskClick,
  onAddTask,
  onAddColumn,
}: KanbanBoardProps) {
  const queryClient = useQueryClient();
  const [activeTask, setActiveTask] = useState<Task | null>(null);
  const [activeColumn, setActiveColumn] = useState<Column | null>(null);
  // Tracks which column the dragged task is currently hovering over
  const [overId, setOverId] = useState<string | null>(null);
  const [errorToast, setErrorToast] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5, // Avoid accidental drag on click
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const columnIds = useMemo(() => board.columns.map((c) => c.id), [board.columns]);

  /**
   * Returns the UNFILTERED task list for a given column directly from the board
   * cache. This is critical for correct fractional position calculation during
   * drag-and-drop: when filters are active, `filteredTasksByColumn` only contains
   * a subset of tasks, so using it for neighbor lookup would produce positions
   * that collide with hidden tasks, corrupting the sort order.
   */
  const getUnfilteredColumnTasks = useCallback(
    (columnId: string): Task[] => {
      const boardData = queryClient.getQueryData<Board>(['board', board.id]);
      const col = (boardData ?? board).columns.find((c) => c.id === columnId);
      return [...(col?.tasks || [])].sort((a, b) => a.position - b.position);
    },
    [board, queryClient],
  );

  // REST API mutation for task move
  const moveTaskMutation = useMutation({
    mutationFn: async ({
      taskId,
      targetColumnId,
      prevPosition,
      nextPosition,
      expectedVersion,
    }: {
      taskId: string;
      targetColumnId: string;
      prevPosition?: number;
      nextPosition?: number;
      expectedVersion: number;
    }) => {
      const res = await apiClient.patch<Task>(`/tasks/${taskId}/move`, {
        targetColumnId,
        prevPosition,
        nextPosition,
        expectedVersion,
      });
      return res.data;
    },
    onSuccess: (serverTask) => {
      // Surgically update only the moved task with the authoritative server position/version
      queryClient.setQueryData<Board>(['board', board.id], (old) => {
        if (!old) return old;
        return {
          ...old,
          columns: old.columns.map((col) => {
            // Remove task from all columns first
            const withoutTask = (col.tasks || []).filter((t) => t.id !== serverTask.id);
            if (col.id === serverTask.columnId) {
              // Re-insert with authoritative server data and re-sort
              return {
                ...col,
                tasks: [...withoutTask, serverTask].sort((a, b) => a.position - b.position),
              };
            }
            return { ...col, tasks: withoutTask };
          }),
        };
      });
    },
    onError: (err: any, vars) => {
      const is409 = err?.response?.status === 409;
      const msg = is409
        ? 'This task was modified by another user. Syncing latest state...'
        : 'Failed to save card movement';
      setErrorToast(msg);
      setTimeout(() => setErrorToast(null), 4000);

      if (is409) {
        // Fine-grained rollback: re-fetch only the conflicted task and patch it
        // surgically in cache — avoids re-fetching the entire board on a single conflict.
        apiClient
          .get<Task>(`/tasks/${vars.taskId}`)
          .then((res) => {
            const freshTask = res.data;
            queryClient.setQueryData<Board>(['board', board.id], (old) => {
              if (!old) return old;
              return {
                ...old,
                columns: old.columns.map((col) => {
                  const withoutTask = (col.tasks || []).filter((t) => t.id !== freshTask.id);
                  if (col.id === freshTask.columnId) {
                    return {
                      ...col,
                      tasks: [...withoutTask, freshTask].sort((a, b) => a.position - b.position),
                    };
                  }
                  return { ...col, tasks: withoutTask };
                }),
              };
            });
          })
          .catch(() => {
            // If even the single-task fetch fails, fall back to full board invalidation
            queryClient.invalidateQueries({ queryKey: ['board', board.id] });
          });
      } else {
        // For non-409 errors (network failure, 500, etc.) fall back to full invalidation
        queryClient.invalidateQueries({ queryKey: ['board', board.id] });
      }
    },
  });

  // REST API mutation for column move
  const moveColumnMutation = useMutation({
    mutationFn: async ({
      columnId,
      prevPosition,
      nextPosition,
    }: {
      columnId: string;
      prevPosition?: number;
      nextPosition?: number;
    }) => {
      const res = await apiClient.patch(`/columns/${columnId}/move`, {
        prevPosition,
        nextPosition,
      });
      return res.data;
    },
    onError: () => {
      setErrorToast('Failed to save column reorder');
      setTimeout(() => setErrorToast(null), 3000);
      queryClient.invalidateQueries({ queryKey: ['board', board.id] });
    },
  });

  const handleDragStart = (event: DragStartEvent) => {
    const { active } = event;
    const type = active.data.current?.type;

    if (type === 'Column') {
      setActiveColumn(active.data.current?.column);
      setActiveTask(null);
    } else if (type === 'Task') {
      setActiveTask(active.data.current?.task);
      setActiveColumn(null);
    }
    setOverId(null);
  };

  /**
   * onDragOver: fired continuously while dragging. Used only to track which
   * column/task the dragged item is currently hovering over for visual feedback
   * (highlighted drop zone). No data mutation happens here.
   */
  const handleDragOver = (event: DragOverEvent) => {
    const { over } = event;
    if (!over) {
      setOverId(null);
      return;
    }

    const overType = over.data.current?.type;
    if (overType === 'Column') {
      setOverId(over.id as string);
    } else if (overType === 'Task') {
      // Highlight the column that contains the hovered task
      const overTask = over.data.current?.task as Task | undefined;
      setOverId(overTask?.columnId ?? null);
    } else {
      setOverId(null);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveTask(null);
    setActiveColumn(null);
    setOverId(null);

    if (!over) return;

    const activeType = active.data.current?.type;
    const overType = over.data.current?.type;

    // --- Column Reordering ---
    if (activeType === 'Column' && active.id !== over.id) {
      const oldIndex = board.columns.findIndex((c) => c.id === active.id);
      const newIndex = board.columns.findIndex((c) => c.id === over.id);

      if (oldIndex !== -1 && newIndex !== -1) {
        const reordered = arrayMove(board.columns, oldIndex, newIndex);

        let prevPos: number | undefined;
        let nextPos: number | undefined;

        if (newIndex === 0) {
          prevPos = undefined;
          nextPos = reordered[1]?.position;
        } else if (newIndex === reordered.length - 1) {
          prevPos = reordered[reordered.length - 2]?.position;
          nextPos = undefined;
        } else {
          prevPos = reordered[newIndex - 1]?.position;
          nextPos = reordered[newIndex + 1]?.position;
        }

        // Optimistic cache update
        queryClient.setQueryData(['board', board.id], (old: Board | undefined) => {
          if (!old) return old;
          return { ...old, columns: reordered };
        });

        moveColumnMutation.mutate({
          columnId: active.id as string,
          prevPosition: prevPos,
          nextPosition: nextPos,
        });
      }
      return;
    }

    // --- Task Moving / Reordering ---
    if (activeType === 'Task') {
      const activeTaskId = active.id as string;
      const task = active.data.current?.task as Task;
      if (!task) return;

      const sourceColumnId = task.columnId;
      let targetColumnId: string;
      let targetIndex: number;

      // Determine target column and insertion index from the FILTERED view
      if (overType === 'Column') {
        targetColumnId = over.id as string;
        const targetTasks = filteredTasksByColumn[targetColumnId] || [];
        targetIndex = targetTasks.length; // Append to end of column
      } else if (overType === 'Task') {
        const overTask = over.data.current?.task as Task;
        targetColumnId = overTask.columnId;
        const targetTasks = (filteredTasksByColumn[targetColumnId] || []).filter(
          (t) => t.id !== activeTaskId,
        );
        const overIndex = targetTasks.findIndex((t) => t.id === over.id);
        targetIndex = overIndex >= 0 ? overIndex : targetTasks.length;
      } else {
        return;
      }

      /**
       * FIX: Use the UNFILTERED task list for neighbor position lookups.
       *
       * When filters are active, `filteredTasksByColumn` only shows a subset.
       * If we used filtered tasks for position calculation, the new position
       * might collide with a hidden (filtered-out) task, corrupting the order.
       *
       * Strategy:
       * 1. Get all unfiltered tasks sorted by position.
       * 2. Find where the dragged task should land relative to filtered visible
       *    tasks — specifically find the filtered neighbor tasks (prev/next).
       * 3. In the unfiltered list, find the first unfiltered task whose position
       *    is strictly less than the filtered-next-task's position (from above)
       *    and strictly greater than the filtered-prev-task's position. Use those
       *    unfiltered positions as the actual prevPos/nextPos sent to the server.
       */
      const unfilteredTasks = getUnfilteredColumnTasks(targetColumnId).filter(
        (t) => t.id !== activeTaskId,
      );

      const filteredTarget = (filteredTasksByColumn[targetColumnId] || []).filter(
        (t) => t.id !== activeTaskId,
      );

      let prevPos: number | undefined;
      let nextPos: number | undefined;

      if (filteredTarget.length === 0) {
        // Column is empty (or all tasks filtered out): use full unfiltered boundary
        prevPos = unfilteredTasks.length > 0
          ? unfilteredTasks[unfilteredTasks.length - 1].position
          : undefined;
        nextPos = undefined;
      } else if (targetIndex <= 0) {
        // Dropping before the first visible task
        const firstVisible = filteredTarget[0];
        // nextPos is the first unfiltered task at or after firstVisible.position
        const unfilteredNext = unfilteredTasks.find(
          (t) => t.position >= firstVisible.position,
        );
        nextPos = unfilteredNext?.position;
        // prevPos is the last unfiltered task before that
        const unfilteredPrev = unfilteredTasks
          .slice()
          .reverse()
          .find((t) => t.position < (nextPos ?? firstVisible.position));
        prevPos = unfilteredPrev?.position;
      } else if (targetIndex >= filteredTarget.length) {
        // Dropping after the last visible task
        const lastVisible = filteredTarget[filteredTarget.length - 1];
        // prevPos is the last unfiltered task at or before lastVisible.position
        const unfilteredPrev = unfilteredTasks
          .slice()
          .reverse()
          .find((t) => t.position <= lastVisible.position);
        prevPos = unfilteredPrev?.position;
        // nextPos is undefined (append to end)
        nextPos = undefined;
      } else {
        // Dropping between two visible tasks
        const prevVisible = filteredTarget[targetIndex - 1];
        const nextVisible = filteredTarget[targetIndex];
        prevPos = prevVisible.position;
        nextPos = nextVisible.position;
      }

      // Calculate new optimistic position using unified helper (matches backend logic)
      const newCalculatedPosition = calculateClientPosition(prevPos, nextPos);

      // Optimistic update in Query Client
      queryClient.setQueryData(['board', board.id], (old: Board | undefined) => {
        if (!old) return old;
        const updatedTask = {
          ...task,
          columnId: targetColumnId,
          position: newCalculatedPosition,
        };

        return {
          ...old,
          columns: old.columns.map((c) => {
            let tasks = [...(c.tasks || [])];
            if (c.id === sourceColumnId) {
              tasks = tasks.filter((t) => t.id !== activeTaskId);
            }
            if (c.id === targetColumnId) {
              tasks = tasks.filter((t) => t.id !== activeTaskId);
              tasks.push(updatedTask);
              tasks.sort((a, b) => a.position - b.position);
            }
            return { ...c, tasks };
          }),
        };
      });

      // Send authoritative REST mutation with OCC expectedVersion
      moveTaskMutation.mutate({
        taskId: activeTaskId,
        targetColumnId,
        prevPosition: prevPos,
        nextPosition: nextPos,
        expectedVersion: task.version,
      });
    }
  };

  return (
    <div className="flex-1 min-h-0 overflow-x-auto overflow-y-hidden px-4 sm:px-6 pt-5 pb-4 relative z-10 custom-scrollbar">
      {errorToast && (
        <div className="fixed top-20 right-8 z-50 p-4 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-900 dark:text-amber-200 text-xs shadow-xl backdrop-blur-md flex items-center gap-2 animate-bounce">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
          <span>{errorToast}</span>
        </div>
      )}

      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
      >
        <div className="flex items-start gap-4 sm:gap-5 h-full">
          <SortableContext items={columnIds} strategy={horizontalListSortingStrategy}>
            {board.columns.map((column) => {
              const tasks = filteredTasksByColumn[column.id] || [];
              const isDropTarget = !!(activeTask && overId === column.id);
              return (
                <KanbanColumn
                  key={column.id}
                  column={column}
                  tasks={tasks}
                  onTaskClick={onTaskClick}
                  onAddTask={onAddTask}
                  isDropTarget={isDropTarget}
                />
              );
            })}
          </SortableContext>

          {/* Add Column Button */}
          <button
            onClick={onAddColumn}
            className="w-72 sm:w-80 shrink-0 h-14 sm:h-16 rounded-3xl border-2 border-dashed border-slate-300/80 dark:border-slate-800 hover:border-indigo-500/50 dark:hover:border-indigo-500/50 bg-white/40 dark:bg-[#131722]/40 hover:bg-white dark:hover:bg-[#131722] text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400 flex items-center justify-center gap-2 text-xs font-bold transition-all shadow-2xs group"
          >
            <div className="h-6 w-6 rounded-lg bg-slate-200/80 dark:bg-slate-800 group-hover:bg-indigo-600 group-hover:text-white flex items-center justify-center transition-colors">
              <Plus className="h-3.5 w-3.5" />
            </div>
            <span>Add Column</span>
          </button>
        </div>

        {/* Drag Overlay for floating items */}
        <DragOverlay>
          {activeTask ? (
            <KanbanCard task={activeTask} onClick={() => {}} isOverlay />
          ) : activeColumn ? (
            <KanbanColumn
              column={activeColumn}
              tasks={activeColumn.tasks || []}
              onTaskClick={() => {}}
              onAddTask={() => {}}
              isOverlay
            />
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
});
