'use client';

import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSocket } from '../providers/SocketProvider';
import { Board, Task, Column } from '../types/kanban.types';

export function useKanbanSync(boardId: string) {
  const { socket, isConnected } = useSocket();
  const queryClient = useQueryClient();
  const wasConnectedRef = useRef(false);
  const isInitialMountRef = useRef(true);

  // Automatic state re-synchronization on reconnection
  useEffect(() => {
    if (!socket || !boardId) return;

    if (isConnected) {
      if (!isInitialMountRef.current && !wasConnectedRef.current) {
        // Socket reconnected after a disconnection:
        // Invalidate board queries to re-synchronize state and fetch any updates
        // that occurred during the offline window.
        queryClient.invalidateQueries({ queryKey: ['board', boardId] });
      }
      isInitialMountRef.current = false;
      wasConnectedRef.current = true;
    } else {
      wasConnectedRef.current = false;
    }
  }, [isConnected, boardId, socket, queryClient]);

  useEffect(() => {
    if (!socket || !isConnected || !boardId) return;

    // 1. Task Created
    const onTaskCreated = (newTask: Task) => {
      if (newTask.boardId !== boardId) return;

      queryClient.setQueryData<Board>(['board', boardId], (oldBoard) => {
        if (!oldBoard) return oldBoard;
        return {
          ...oldBoard,
          columns: oldBoard.columns.map((col) => {
            if (col.id === newTask.columnId) {
              const exists = col.tasks.some((t) => t.id === newTask.id);
              if (exists) return col;
              return {
                ...col,
                tasks: [...col.tasks, newTask].sort((a, b) => a.position - b.position),
              };
            }
            return col;
          }),
        };
      });
    };

    // 2. Task Updated (handles property edits AND column/status changes from List/Table/Detail views)
    const onTaskUpdated = (updatedTask: Task) => {
      if (updatedTask.boardId !== boardId) return;

      queryClient.setQueryData<Board>(['board', boardId], (oldBoard) => {
        if (!oldBoard) return oldBoard;

        let existingTask: Task | undefined;
        for (const col of oldBoard.columns) {
          const found = col.tasks.find((t) => t.id === updatedTask.id);
          if (found) {
            existingTask = found;
            break;
          }
        }

        // Out-of-order check: ignore older events that arrive late
        if (existingTask && existingTask.version > updatedTask.version) {
          return oldBoard;
        }

        // Duplicate event check: if state is identical, skip re-allocating arrays
        if (
          existingTask &&
          existingTask.version === updatedTask.version &&
          existingTask.columnId === updatedTask.columnId &&
          existingTask.updatedAt === updatedTask.updatedAt &&
          existingTask.title === updatedTask.title &&
          existingTask.description === updatedTask.description
        ) {
          return oldBoard;
        }

        const mergedTask: Task = existingTask
          ? { ...existingTask, ...updatedTask }
          : updatedTask;

        return {
          ...oldBoard,
          columns: oldBoard.columns.map((col) => {
            const withoutTask = col.tasks.filter((t) => t.id !== updatedTask.id);
            if (col.id === mergedTask.columnId) {
              return {
                ...col,
                tasks: [...withoutTask, mergedTask].sort((a, b) => a.position - b.position),
              };
            }
            return {
              ...col,
              tasks: withoutTask,
            };
          }),
        };
      });

      // Keep open TaskDetailModal cache in sync
      queryClient.setQueryData<Task>(['task', updatedTask.id], (oldTask) => {
        if (!oldTask) return oldTask;
        if (oldTask.version > updatedTask.version) return oldTask;
        return { ...oldTask, ...updatedTask };
      });
    };

    // 3. Task Moved (Live drag-and-drop sync across peers)
    const onTaskMoved = (payload: {
      taskId: string;
      sourceColumnId: string;
      targetColumnId: string;
      position: number;
      version: number;
      task?: Task;
    }) => {
      queryClient.setQueryData<Board>(['board', boardId], (oldBoard) => {
        if (!oldBoard) return oldBoard;

        let movingTask: Task | undefined = payload.task;

        // Find existing task across columns
        for (const col of oldBoard.columns) {
          const found = col.tasks.find((t) => t.id === payload.taskId);
          if (found) {
            if (!movingTask) movingTask = { ...found };
            // Out-of-order event check: if current local version is higher, ignore
            if (found.version > payload.version) {
              return oldBoard;
            }
            // Duplicate event check: already at target position and version
            if (
              found.version === payload.version &&
              found.columnId === payload.targetColumnId &&
              found.position === payload.position
            ) {
              return oldBoard;
            }
            break;
          }
        }

        if (!movingTask) return oldBoard;

        // Apply new position and column
        const updatedTask: Task = {
          ...movingTask,
          columnId: payload.targetColumnId,
          position: payload.position,
          version: payload.version,
        };

        return {
          ...oldBoard,
          columns: oldBoard.columns.map((col) => {
            // Remove from source if different column
            const tasks = col.tasks.filter((t) => t.id !== payload.taskId);

            // Add to target
            if (col.id === payload.targetColumnId) {
              tasks.push(updatedTask);
              tasks.sort((a, b) => a.position - b.position);
            }

            return {
              ...col,
              tasks,
            };
          }),
        };
      });

      queryClient.setQueryData<Task>(['task', payload.taskId], (oldTask) => {
        if (!oldTask) return oldTask;
        if (oldTask.version > payload.version) return oldTask;
        return {
          ...oldTask,
          columnId: payload.targetColumnId,
          position: payload.position,
          version: payload.version,
        };
      });
    };

    // 4. Task Deleted
    const onTaskDeleted = (payload: { taskId: string; columnId: string }) => {
      queryClient.setQueryData<Board>(['board', boardId], (oldBoard) => {
        if (!oldBoard) return oldBoard;
        return {
          ...oldBoard,
          columns: oldBoard.columns.map((col) => ({
            ...col,
            tasks: col.tasks.filter((t) => t.id !== payload.taskId),
          })),
        };
      });
      queryClient.removeQueries({ queryKey: ['task', payload.taskId] });
    };

    // 5. Column Created
    const onColumnCreated = (newCol: Column) => {
      if (newCol.boardId !== boardId) return;

      queryClient.setQueryData<Board>(['board', boardId], (oldBoard) => {
        if (!oldBoard) return oldBoard;
        const exists = oldBoard.columns.some((c) => c.id === newCol.id);
        if (exists) return oldBoard;
        return {
          ...oldBoard,
          columns: [...oldBoard.columns, { ...newCol, tasks: [] }].sort(
            (a, b) => a.position - b.position,
          ),
        };
      });
    };

    // 6. Column Reordered
    const onColumnReordered = (reorderedCol: Column) => {
      if (reorderedCol.boardId !== boardId) return;

      queryClient.setQueryData<Board>(['board', boardId], (oldBoard) => {
        if (!oldBoard) return oldBoard;
        return {
          ...oldBoard,
          columns: oldBoard.columns
            .map((c) => (c.id === reorderedCol.id ? { ...c, position: reorderedCol.position } : c))
            .sort((a, b) => a.position - b.position),
        };
      });
    };

    // 7. Column Deleted
    const onColumnDeleted = (payload: { columnId: string }) => {
      queryClient.setQueryData<Board>(['board', boardId], (oldBoard) => {
        if (!oldBoard) return oldBoard;
        return {
          ...oldBoard,
          columns: oldBoard.columns.filter((c) => c.id !== payload.columnId),
        };
      });
    };

    socket.on('task:created', onTaskCreated);
    socket.on('task:updated', onTaskUpdated);
    socket.on('task:moved', onTaskMoved);
    socket.on('task:deleted', onTaskDeleted);
    socket.on('column:created', onColumnCreated);
    socket.on('column:reordered', onColumnReordered);
    socket.on('column:deleted', onColumnDeleted);

    return () => {
      socket.off('task:created', onTaskCreated);
      socket.off('task:updated', onTaskUpdated);
      socket.off('task:moved', onTaskMoved);
      socket.off('task:deleted', onTaskDeleted);
      socket.off('column:created', onColumnCreated);
      socket.off('column:reordered', onColumnReordered);
      socket.off('column:deleted', onColumnDeleted);
    };
  }, [socket, isConnected, boardId, queryClient]);
}
