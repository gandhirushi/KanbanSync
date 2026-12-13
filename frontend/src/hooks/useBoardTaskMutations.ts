'use client';

import { useState, useCallback } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Board, Task, TaskPriority, User } from '../types/kanban.types';
import { apiClient } from '../lib/api-client';

export interface UpdateTaskPayload {
  taskId: string;
  version?: number;
  data: {
    title?: string;
    description?: string | null;
    priority?: TaskPriority;
    dueDate?: string | null;
    columnId?: string;
    assigneeIds?: string[];
    isArchived?: boolean;
  };
}

export interface CreateQuickTaskPayload {
  columnId: string;
  title: string;
  priority?: TaskPriority;
  description?: string;
  dueDate?: string | null;
  assigneeIds?: string[];
}

export interface MemberLookup {
  id: string;
  name: string;
  email?: string;
  avatarUrl?: string | null;
}

/**
 * Shared task mutations hook for all board views (Kanban, List, Table).
 * Reads and updates the single shared `['board', boardId]` TanStack Query cache
 * with optimistic updates, OCC conflict rollback, and zero duplicate fetches.
 */
export function useBoardTaskMutations(
  boardId: string,
  memberLookup: MemberLookup[] = [],
) {
  const queryClient = useQueryClient();
  const [errorToast, setErrorToast] = useState<string | null>(null);

  const showError = useCallback((message: string) => {
    setErrorToast(message);
    setTimeout(() => {
      setErrorToast((curr) => (curr === message ? null : curr));
    }, 4500);
  }, []);

  const dismissError = useCallback(() => setErrorToast(null), []);

  const upsertTaskInBoardCache = useCallback(
    (task: Task) => {
      queryClient.setQueryData<Board>(['board', boardId], (oldBoard) => {
        if (!oldBoard) return oldBoard;
        return {
          ...oldBoard,
          columns: oldBoard.columns.map((col) => {
            const withoutTask = (col.tasks || []).filter((t) => t.id !== task.id);
            if (col.id === task.columnId) {
              return {
                ...col,
                tasks: [...withoutTask, task].sort((a, b) => a.position - b.position),
              };
            }
            return { ...col, tasks: withoutTask };
          }),
        };
      });
    },
    [boardId, queryClient],
  );

  // 1. Update Task (inline edit, status change, assignee change, priority, due date)
  const updateTaskMutation = useMutation({
    mutationFn: async ({ taskId, version, data }: UpdateTaskPayload) => {
      const payload: Record<string, any> = { ...data };
      if (version !== undefined) {
        payload.version = version;
      }
      const res = await apiClient.patch<Task>(`/tasks/${taskId}`, payload);
      return res.data;
    },
    onMutate: async ({ taskId, data }) => {
      await queryClient.cancelQueries({ queryKey: ['board', boardId] });
      const previousBoard = queryClient.getQueryData<Board>(['board', boardId]);

      if (previousBoard) {
        let targetTask: Task | undefined;
        for (const col of previousBoard.columns) {
          const found = col.tasks?.find((t) => t.id === taskId);
          if (found) {
            targetTask = found;
            break;
          }
        }

        if (targetTask) {
          const nextColumnId = data.columnId ?? targetTask.columnId;
          const columnChanged = nextColumnId !== targetTask.columnId;

          let nextPosition = targetTask.position;
          if (columnChanged) {
            const destCol = previousBoard.columns.find((c) => c.id === nextColumnId);
            const maxPos = (destCol?.tasks || []).reduce(
              (max, t) => (t.position > max ? t.position : max),
              0,
            );
            nextPosition = maxPos + 65536;
          }

          let nextAssignees = targetTask.assignees;
          if (data.assigneeIds !== undefined) {
            const existingByUserId = new Map(
              (targetTask.assignees || []).map((a) => [a.userId, a]),
            );
            const memberByUserId = new Map(memberLookup.map((m) => [m.id, m]));

            nextAssignees = data.assigneeIds.map((uId) => {
              const existing = existingByUserId.get(uId);
              if (existing) return existing;
              const lookup = memberByUserId.get(uId);
              const user: User = {
                id: uId,
                name: lookup?.name || 'Member',
                email: lookup?.email || '',
                avatarUrl: lookup?.avatarUrl || null,
                createdAt: new Date().toISOString(),
              };
              return {
                taskId,
                userId: uId,
                user,
                assignedAt: new Date().toISOString(),
              };
            });
          }

          const optimisticTask: Task = {
            ...targetTask,
            ...(data.title !== undefined ? { title: data.title } : {}),
            ...(data.description !== undefined ? { description: data.description } : {}),
            ...(data.priority !== undefined ? { priority: data.priority } : {}),
            ...(data.dueDate !== undefined ? { dueDate: data.dueDate } : {}),
            ...(data.isArchived !== undefined ? { isArchived: data.isArchived } : {}),
            columnId: nextColumnId,
            position: nextPosition,
            assignees: nextAssignees,
            updatedAt: new Date().toISOString(),
          };

          upsertTaskInBoardCache(optimisticTask);
        }
      }

      return { previousBoard };
    },
    onSuccess: (updatedTask) => {
      upsertTaskInBoardCache(updatedTask);
      queryClient.setQueryData<Task>(['task', updatedTask.id], (old) =>
        old ? { ...old, ...updatedTask } : old,
      );
    },
    onError: (err: any, _vars, context) => {
      if (context?.previousBoard) {
        queryClient.setQueryData(['board', boardId], context.previousBoard);
      }
      const msg =
        err?.response?.status === 409
          ? 'This task was updated by another teammate. Syncing latest changes...'
          : err?.response?.data?.message || 'Failed to update task';
      showError(Array.isArray(msg) ? msg[0] : msg);
      queryClient.invalidateQueries({ queryKey: ['board', boardId] });
    },
  });

  // 2. Delete Task
  const deleteTaskMutation = useMutation({
    mutationFn: async (taskId: string) => {
      await apiClient.delete(`/tasks/${taskId}`);
      return taskId;
    },
    onMutate: async (taskId) => {
      await queryClient.cancelQueries({ queryKey: ['board', boardId] });
      const previousBoard = queryClient.getQueryData<Board>(['board', boardId]);

      queryClient.setQueryData<Board>(['board', boardId], (oldBoard) => {
        if (!oldBoard) return oldBoard;
        return {
          ...oldBoard,
          columns: oldBoard.columns.map((col) => ({
            ...col,
            tasks: (col.tasks || []).filter((t) => t.id !== taskId),
          })),
        };
      });

      return { previousBoard };
    },
    onSuccess: (taskId) => {
      queryClient.removeQueries({ queryKey: ['task', taskId] });
    },
    onError: (err: any, _taskId, context) => {
      if (context?.previousBoard) {
        queryClient.setQueryData(['board', boardId], context.previousBoard);
      }
      const msg = err?.response?.data?.message || 'Failed to delete task';
      showError(Array.isArray(msg) ? msg[0] : msg);
    },
  });

  // 3. Quick Create Task (inline row in Table View or List View)
  const createTaskMutation = useMutation({
    mutationFn: async (payload: CreateQuickTaskPayload) => {
      const res = await apiClient.post<Task>('/tasks', {
        boardId,
        ...payload,
      });
      return res.data;
    },
    onSuccess: (createdTask) => {
      upsertTaskInBoardCache(createdTask);
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || 'Failed to create task';
      showError(Array.isArray(msg) ? msg[0] : msg);
    },
  });

  return {
    updateTask: updateTaskMutation.mutate,
    updateTaskAsync: updateTaskMutation.mutateAsync,
    isUpdatingTask: updateTaskMutation.isPending,
    deleteTask: deleteTaskMutation.mutate,
    deleteTaskAsync: deleteTaskMutation.mutateAsync,
    isDeletingTask: deleteTaskMutation.isPending,
    createTask: createTaskMutation.mutate,
    createTaskAsync: createTaskMutation.mutateAsync,
    isCreatingTask: createTaskMutation.isPending,
    errorToast,
    dismissError,
  };
}
