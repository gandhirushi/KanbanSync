import { Task, Column, PresenceUser, Notification } from './kanban.types';

export interface ServerToClientEvents {
  'presence:sync': (data: { boardId: string; activeMembers: PresenceUser[] }) => void;
  'user:typing': (data: {
    boardId: string;
    taskId: string;
    user: { id: string; name: string };
    isTyping: boolean;
  }) => void;
  'task:created': (task: Task) => void;
  'task:updated': (task: Task) => void;
  'task:moved': (payload: {
    taskId: string;
    sourceColumnId: string;
    targetColumnId: string;
    position: number;
    version: number;
    task: Task;
  }) => void;
  'task:deleted': (payload: { taskId: string; columnId: string }) => void;
  'column:created': (column: Column) => void;
  'column:reordered': (column: Column) => void;
  'column:deleted': (payload: { columnId: string }) => void;
  'notification:new': (notification: Notification) => void;
}

export interface ClientToServerEvents {
  'board:join': (
    data: { boardId: string },
    callback?: (response: { success: boolean; error?: string }) => void,
  ) => void;
  'board:leave': (data: { boardId: string }) => void;
  'presence:heartbeat': (data: { boardId: string }) => void;
  'user:typing': (data: { boardId: string; taskId: string; isTyping: boolean }) => void;
}
