'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useSocket } from '../providers/SocketProvider';
import { useAuth } from '../providers/AuthProvider';
import { PresenceUser } from '../types/kanban.types';

export function useBoardPresence(boardId: string) {
  const { socket, isConnected } = useSocket();
  const { user } = useAuth();
  const [activeUsers, setActiveUsers] = useState<PresenceUser[]>([]);
  const [typingUsers, setTypingUsers] = useState<Record<string, { id: string; name: string }>>({});
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (!socket || !isConnected || !boardId || !user) return;

    // Join board room
    socket.emit('board:join', { boardId }, (res) => {
      if (!res?.success) {
        console.warn('Failed to join board room:', res?.error);
      }
    });

    // Listen to presence sync
    const handlePresenceSync = (data: { boardId: string; activeMembers: PresenceUser[] }) => {
      if (data.boardId === boardId) {
        setActiveUsers(data.activeMembers);
      }
    };

    // Listen to typing events
    const handleTyping = (data: {
      boardId: string;
      taskId: string;
      user: { id: string; name: string };
      isTyping: boolean;
    }) => {
      if (data.boardId !== boardId) return;

      setTypingUsers((prev) => {
        const next = { ...prev };
        if (data.isTyping) {
          next[data.taskId] = data.user;
        } else {
          delete next[data.taskId];
        }
        return next;
      });
    };

    socket.on('presence:sync', handlePresenceSync);
    socket.on('user:typing', handleTyping);

    // Heartbeat every 15 seconds to keep Redis TTL alive
    const interval = setInterval(() => {
      socket.emit('presence:heartbeat', { boardId });
    }, 15000);

    return () => {
      clearInterval(interval);
      socket.emit('board:leave', { boardId });
      socket.off('presence:sync', handlePresenceSync);
      socket.off('user:typing', handleTyping);
    };
  }, [socket, isConnected, boardId, user]);

  const emitTyping = useCallback(
    (taskId: string, isTyping: boolean) => {
      if (!socket || !isConnected || !boardId) return;

      socket.emit('user:typing', { boardId, taskId, isTyping });

      if (isTyping) {
        if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = setTimeout(() => {
          socket.emit('user:typing', { boardId, taskId, isTyping: false });
        }, 3000);
      }
    },
    [socket, isConnected, boardId],
  );

  return {
    activeUsers,
    typingUsers,
    emitTyping,
  };
}
