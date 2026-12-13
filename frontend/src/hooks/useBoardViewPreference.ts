'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Board, BoardViewType } from '../types/kanban.types';
import { apiClient } from '../lib/api-client';

const VALID_VIEWS: BoardViewType[] = ['KANBAN', 'LIST', 'TABLE', 'CALENDAR'];

function getStorageKey(boardId: string) {
  return `kanban_board_view:${boardId}`;
}

function isValidView(value: unknown): value is BoardViewType {
  return typeof value === 'string' && VALID_VIEWS.includes(value as BoardViewType);
}

/**
 * Manages the active board view (KANBAN | LIST | TABLE) with:
 * - Instant synchronous switching (zero reload / zero extra task fetch)
 * - Per-board localStorage hydration to avoid flicker on refresh
 * - Background persistence to PostgreSQL (`PATCH /boards/:id/view-preference`)
 */
export function useBoardViewPreference(
  boardId: string,
  serverPreferredView?: BoardViewType,
) {
  const queryClient = useQueryClient();
  const hasManualSwitchRef = useRef(false);

  const [viewType, setViewTypeState] = useState<BoardViewType>(() => {
    if (typeof window !== 'undefined' && boardId) {
      const stored = window.localStorage.getItem(getStorageKey(boardId));
      if (isValidView(stored)) {
        return stored;
      }
    }
    return isValidView(serverPreferredView) ? serverPreferredView : 'KANBAN';
  });

  // Reset manual flag when navigating between boards
  useEffect(() => {
    hasManualSwitchRef.current = false;
    if (typeof window !== 'undefined' && boardId) {
      const stored = window.localStorage.getItem(getStorageKey(boardId));
      if (isValidView(stored)) {
        setViewTypeState(stored);
      } else {
        setViewTypeState(isValidView(serverPreferredView) ? serverPreferredView : 'KANBAN');
      }
    }
  }, [boardId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Hydrate from server preference when board loads (unless user already switched manually)
  useEffect(() => {
    if (!boardId || !isValidView(serverPreferredView) || hasManualSwitchRef.current) {
      return;
    }
    setViewTypeState(serverPreferredView);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(getStorageKey(boardId), serverPreferredView);
    }
  }, [boardId, serverPreferredView]);

  const persistMutation = useMutation({
    mutationFn: async (nextView: BoardViewType) => {
      const res = await apiClient.patch<{ boardId: string; viewType: BoardViewType }>(
        `/boards/${boardId}/view-preference`,
        { viewType: nextView },
      );
      return res.data;
    },
  });

  const setViewType = useCallback(
    (nextView: BoardViewType) => {
      if (nextView === viewType) return;
      hasManualSwitchRef.current = true;
      setViewTypeState(nextView);

      if (typeof window !== 'undefined' && boardId) {
        window.localStorage.setItem(getStorageKey(boardId), nextView);
      }

      // Keep cached board in sync immediately so switching back/forth never flickers
      queryClient.setQueryData<Board>(['board', boardId], (old) =>
        old ? { ...old, preferredView: nextView } : old,
      );

      if (boardId) {
        persistMutation.mutate(nextView);
      }
    },
    [boardId, viewType, queryClient, persistMutation],
  );

  return {
    viewType,
    setViewType,
    isSavingPreference: persistMutation.isPending,
  };
}
