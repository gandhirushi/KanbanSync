'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Bell, Check, Inbox, MessageSquare, AtSign, UserCheck } from 'lucide-react';
import { apiClient } from '../../lib/api-client';
import { useSocket } from '../../providers/SocketProvider';
import { Notification } from '../../types/kanban.types';

interface DropdownCoords {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
}

export function NotificationBell() {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [coords, setCoords] = useState<DropdownCoords | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const { socket } = useSocket();
  const queryClient = useQueryClient();

  useEffect(() => {
    setMounted(true);
  }, []);

  const { data: notifications = [] } = useQuery<Notification[]>({
    queryKey: ['notifications'],
    queryFn: async () => {
      const res = await apiClient.get<Notification[]>('/notifications');
      return res.data;
    },
  });

  const updatePosition = useCallback(() => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const edgePadding = viewportWidth < 640 ? 8 : 16;
    const desiredWidth = viewportWidth >= 640 ? 384 : 320;
    const width = Math.min(desiredWidth, viewportWidth - edgePadding * 2);
    const top = Math.max(edgePadding, rect.bottom + 10);
    const idealLeft = rect.right - width;
    const left = Math.min(
      Math.max(edgePadding, idealLeft),
      viewportWidth - width - edgePadding,
    );
    const maxHeight = Math.max(200, viewportHeight - top - edgePadding);

    setCoords({ top, left, width, maxHeight });
  }, []);

  // Position dropdown via portal and close on outside click / Escape
  useEffect(() => {
    if (!isOpen) {
      setCoords(null);
      return;
    }

    updatePosition();

    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (
        buttonRef.current?.contains(target) ||
        panelRef.current?.contains(target)
      ) {
        return;
      }
      setIsOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen, updatePosition]);

  // Listen for real-time notifications over socket
  useEffect(() => {
    if (!socket) return;

    const handleNewNotification = (notification: Notification) => {
      queryClient.setQueryData<Notification[]>(['notifications'], (old = []) => {
        if (old.some((item) => item.id === notification.id)) {
          return old;
        }
        return [notification, ...old];
      });
    };

    socket.on('notification:new', handleNewNotification);
    return () => {
      socket.off('notification:new', handleNewNotification);
    };
  }, [socket, queryClient]);

  const markAllReadMutation = useMutation({
    mutationFn: async () => {
      await apiClient.patch('/notifications/read-all');
    },
    onSuccess: () => {
      queryClient.setQueryData<Notification[]>(['notifications'], (old = []) =>
        old.map((n) => ({ ...n, isRead: true })),
      );
    },
  });

  const handleNotificationClick = async (n: Notification) => {
    if (!n.isRead) {
      try {
        await apiClient.patch(`/notifications/${n.id}/read`);
        queryClient.setQueryData<Notification[]>(['notifications'], (old = []) =>
          old.map((item) => (item.id === n.id ? { ...item, isRead: true } : item)),
        );
      } catch (err) {
        console.error('Failed to mark notification read:', err);
      }
    }
    setIsOpen(false);
    const targetLink =
      n.link ||
      (n.metadata?.boardId && n.metadata?.taskId
        ? `/boards/${n.metadata.boardId}?taskId=${n.metadata.taskId}`
        : null);
    if (targetLink) {
      router.push(targetLink);
    }
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const dropdownContent =
    isOpen && coords && mounted
      ? createPortal(
          <div
            ref={panelRef}
            role="dialog"
            aria-label="Notifications"
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              width: coords.width,
              maxHeight: coords.maxHeight,
            }}
            className="flex flex-col rounded-2xl bg-white dark:bg-[#131722] border border-slate-200 dark:border-slate-800 shadow-2xl z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="shrink-0 p-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-[#0c0d12]/50">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-slate-900 dark:text-white">Notifications</span>
                {unreadCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300">
                    {unreadCount} new
                  </span>
                )}
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => markAllReadMutation.mutate()}
                  className="text-xs text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300 flex items-center gap-1 font-medium transition-colors"
                >
                  <Check className="h-3 w-3" /> Mark all read
                </button>
              )}
            </div>

            <div className="flex-1 min-h-0 max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60 custom-scrollbar">
              {notifications.length === 0 ? (
                <div className="py-10 px-4 text-center">
                  <div className="h-10 w-10 rounded-full bg-slate-100 dark:bg-slate-800/80 flex items-center justify-center text-slate-400 mx-auto mb-2">
                    <Inbox className="h-5 w-5" />
                  </div>
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">No notifications yet</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">We'll alert you when there are updates.</p>
                </div>
              ) : (
                notifications.map((n) => {
                  const isMention = n.title?.toLowerCase().includes('mentioned');
                  const isAssigned = n.type === 'TASK_ASSIGNED' || n.title?.toLowerCase().includes('assigned');
                  return (
                    <div
                      key={n.id}
                      onClick={() => handleNotificationClick(n)}
                      className={`p-3.5 text-xs transition-colors cursor-pointer ${
                        n.isRead
                          ? 'bg-transparent text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          : 'bg-indigo-50/60 dark:bg-indigo-950/25 text-slate-800 dark:text-slate-200 hover:bg-indigo-50/90 dark:hover:bg-indigo-950/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {isMention ? (
                            <div className="h-4 w-4 rounded-full bg-indigo-100 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                              <AtSign className="h-2.5 w-2.5" />
                            </div>
                          ) : isAssigned ? (
                            <div className="h-4 w-4 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                              <UserCheck className="h-2.5 w-2.5" />
                            </div>
                          ) : (
                            <div className="h-4 w-4 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center shrink-0">
                              <MessageSquare className="h-2.5 w-2.5" />
                            </div>
                          )}
                          <p className="font-semibold text-slate-900 dark:text-white truncate">{n.title}</p>
                        </div>
                        <span className="text-[10px] text-slate-400 dark:text-slate-500 shrink-0">
                          {new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2 pl-5.5">
                        {n.message}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="h-9 w-9 rounded-full text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white bg-[#f7f8fa] hover:bg-slate-100 dark:bg-[#131722] dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-800/80 flex items-center justify-center transition-colors relative shadow-2xs"
        title="Notifications"
        aria-label="Open notifications"
        aria-expanded={isOpen}
        aria-haspopup="dialog"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-[#131722]" />
        )}
      </button>

      {dropdownContent}
    </div>
  );
}
