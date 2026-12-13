'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Task, BoardMember, WorkspaceMember, Column } from '../../types/kanban.types';
import { apiClient } from '../../lib/api-client';
import { useAuth } from '../../providers/AuthProvider';
import { renderCommentContent, cleanMentionName } from '../../lib/mention-utils';
import {
  X,
  Trash2,
  Calendar,
  User as UserIcon,
  MessageSquare,
  Send,
  Loader2,
  Check,
  AlertCircle,
  Clock,
  Layers,
  Sparkles,
  AtSign,
  Search,
} from 'lucide-react';
import { AssigneeSelect } from './AssigneeSelect';

interface TaskDetailModalProps {
  taskId: string;
  boardId: string;
  workspaceId?: string;
  columns: Column[];
  members: BoardMember[];
  workspaceMembers?: WorkspaceMember[];
  typingUsers: Record<string, { id: string; name: string }>;
  emitTyping: (taskId: string, isTyping: boolean) => void;
  onClose: () => void;
}



export function TaskDetailModal({
  taskId,
  boardId,
  workspaceId,
  columns,
  members,
  workspaceMembers = [],
  typingUsers,
  emitTyping,
  onClose,
}: TaskDetailModalProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  // Task form state
  const [commentText, setCommentText] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<string>('MEDIUM');
  const [columnId, setColumnId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Mention system state
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionMatchIndex, setMentionMatchIndex] = useState<number | null>(null);
  const [selectedMentionIndex, setSelectedMentionIndex] = useState(0);
  const [mentionUserIds, setMentionUserIds] = useState<string[]>([]);

  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Query single task with comments & mentions
  const { data: task, isLoading } = useQuery<Task>({
    queryKey: ['task', taskId],
    queryFn: async () => {
      const res = await apiClient.get<Task>(`/tasks/${taskId}`);
      return res.data;
    },
  });

  const effectiveWsId = task?.board?.workspaceId || workspaceId;
  const hasProvidedMembers = Array.isArray(workspaceMembers) && workspaceMembers.length > 0;

  // Query workspace members only as fallback if not already provided via parent board cache
  const { data: fetchedWsMembers } = useQuery<WorkspaceMember[]>({
    queryKey: ['workspace-members', effectiveWsId],
    queryFn: async () => {
      if (!effectiveWsId) return [];
      const res = await apiClient.get<WorkspaceMember[]>(`/workspaces/${effectiveWsId}/members`);
      return res.data;
    },
    enabled: !!effectiveWsId && !hasProvidedMembers,
    initialData: hasProvidedMembers ? workspaceMembers : undefined,
  });

  // Consolidate full list of workspace members for @mention dropdown
  const availableMembers = useMemo(() => {
    const list: Array<{
      id: string;
      name: string;
      email: string;
      avatarUrl?: string | null;
      role?: string;
    }> = [];
    const seen = new Set<string>();

    const add = (
      userId: string,
      u?: { id: string; name: string; email: string; avatarUrl?: string | null },
      role?: string,
    ) => {
      if (!userId || !u || seen.has(userId)) return;
      seen.add(userId);
      list.push({
        id: userId,
        name: u.name || 'Teammate',
        email: u.email || '',
        avatarUrl: u.avatarUrl,
        role,
      });
    };

    (fetchedWsMembers || []).forEach((wm) => add(wm.userId, wm.user, wm.role));
    (workspaceMembers || []).forEach((wm) => add(wm.userId, wm.user, wm.role));
    (members || []).forEach((bm) => add(bm.userId, bm.user, bm.role));

    return list;
  }, [fetchedWsMembers, workspaceMembers, members]);

  // Filter members based on current active mention query
  const filteredMembers = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase().trim();
    if (!q) return availableMembers;
    return availableMembers.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q),
    );
  }, [availableMembers, mentionQuery]);

  useEffect(() => {
    if (task) {
      setTitle(task.title);
      setDescription(task.description || '');
      setPriority(task.priority);
      setColumnId(task.columnId);
      setDueDate(task.dueDate ? task.dueDate.split('T')[0] : '');
    }
  }, [task]);

  // Handle outside click to close mention dropdown
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node) &&
        inputRef.current &&
        !inputRef.current.contains(e.target as Node)
      ) {
        setMentionQuery(null);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Update task mutation with OCC version check
  const updateMutation = useMutation({
    mutationFn: async (updatedData: any) => {
      const res = await apiClient.patch<Task>(`/tasks/${taskId}`, {
        ...updatedData,
        version: task?.version,
      });
      return res.data;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(['task', taskId], updated);
      queryClient.invalidateQueries({ queryKey: ['board', boardId] });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2000);
    },
  });

  // Delete task mutation
  const deleteMutation = useMutation({
    mutationFn: async () => {
      await apiClient.delete(`/tasks/${taskId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['board', boardId] });
      onClose();
    },
  });

  // Add comment mutation with mentions
  const commentMutation = useMutation({
    mutationFn: async ({
      content,
      mentionUserIds,
    }: {
      content: string;
      mentionUserIds?: string[];
    }) => {
      const res = await apiClient.post('/comments', {
        taskId,
        content,
        mentionUserIds,
      });
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['task', taskId] });
      setCommentText('');
      setMentionUserIds([]);
      setMentionQuery(null);
      emitTyping(taskId, false);
    },
  });

  const handleSave = () => {
    updateMutation.mutate({
      title,
      description,
      priority,
      columnId,
      dueDate: dueDate ? new Date(dueDate).toISOString() : null,
    });
  };

  const handleCommentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const content = commentText.trim();
    if (!content || commentMutation.isPending) return;

    // Collect all candidate mentioned member IDs:
    // 1. From mentionUserIds state (explicit selections from mention dropdown)
    // 2. From plain @Name mentions in typed text matching available workspace members
    const candidateIds = new Set<string>(mentionUserIds);

    availableMembers.forEach((m) => {
      const cleanName = cleanMentionName(m.name);
      const escapedClean = cleanName.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
      const escapedFull = m.name.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
      const pattern = new RegExp(
        `(^|\\s)@(?:${escapedClean}|${escapedFull})(?:-[a-zA-Z0-9]+)?\\b`,
        'i',
      );
      if (pattern.test(content)) {
        candidateIds.add(m.id);
      }
    });

    commentMutation.mutate({
      content,
      mentionUserIds: Array.from(candidateIds),
    });
  };

  const handleCommentChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    const cursorPos = e.target.selectionStart || 0;
    setCommentText(val);
    emitTyping(taskId, val.length > 0);

    // Look for active @mention token right before cursor
    const textBeforeCursor = val.slice(0, cursorPos);
    const atMatch = textBeforeCursor.match(/(?:^|\s)@([^\s@]*)$/);

    if (atMatch) {
      const query = atMatch[1];
      const matchStart = cursorPos - query.length - 1;
      setMentionQuery(query);
      setMentionMatchIndex(matchStart);
      setSelectedMentionIndex(0);
    } else {
      setMentionQuery(null);
    }
  };

  const insertMention = (member: { id: string; name: string; email: string }) => {
    if (mentionMatchIndex === null) return;

    const before = commentText.slice(0, mentionMatchIndex);
    const after = commentText.slice(mentionMatchIndex + 1 + (mentionQuery || '').length);
    const cleanName = cleanMentionName(member.name);
    const token = `@${cleanName} `;
    const newText = before + token + after;

    setCommentText(newText);
    setMentionUserIds((prev) => Array.from(new Set([...prev, member.id])));
    setMentionQuery(null);
    setSelectedMentionIndex(0);

    setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        const nextPos = before.length + token.length;
        inputRef.current.setSelectionRange(nextPos, nextPos);
      }
    }, 10);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // Keyboard navigation when mention dropdown is active
    if (mentionQuery !== null && filteredMembers.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedMentionIndex((prev) => (prev + 1) % filteredMembers.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedMentionIndex(
          (prev) => (prev - 1 + filteredMembers.length) % filteredMembers.length,
        );
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const targetMember = filteredMembers[selectedMentionIndex];
        if (targetMember) {
          insertMention(targetMember);
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setMentionQuery(null);
        return;
      }
    }
  };

  const typingUser = typingUsers[taskId];

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-end animate-fade-in">
      <div className="bg-white dark:bg-[#131722] border-l border-slate-200 dark:border-slate-800 w-full max-w-2xl h-full flex flex-col shadow-2xl animate-in slide-in-from-right duration-250">
        {/* Modal Header */}
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Task Details
            </span>
            {task && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                v{task.version}
              </span>
            )}
            {saveSuccess && (
              <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1 animate-fade-in">
                <Check className="h-3 w-3" /> Saved
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                if (confirm('Are you sure you want to delete this task?')) {
                  deleteMutation.mutate();
                }
              }}
              className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
              title="Delete task"
            >
              <Trash2 className="h-4 w-4" />
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        {isLoading || !task ? (
          <div className="flex-1 flex flex-col items-center justify-center text-slate-500 dark:text-slate-400 p-8">
            <div className="h-10 w-10 skeleton rounded-2xl mb-3" />
            <p className="text-xs font-semibold">Loading task details...</p>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6 custom-scrollbar">
            {/* Title Input */}
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Task Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={handleSave}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white font-semibold text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 transition-all"
              />
            </div>

            {/* Properties Grid: Column, Priority, Due Date */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  Status / Column
                </label>
                <select
                  value={columnId}
                  onChange={(e) => {
                    setColumnId(e.target.value);
                    updateMutation.mutate({ columnId: e.target.value });
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 font-medium"
                >
                  {columns.map((col) => (
                    <option key={col.id} value={col.id}>
                      {col.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  Priority
                </label>
                <select
                  value={priority}
                  onChange={(e) => {
                    setPriority(e.target.value);
                    updateMutation.mutate({ priority: e.target.value });
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 font-medium"
                >
                  <option value="LOW">Low</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HIGH">High</option>
                  <option value="URGENT">Urgent</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  Due Date
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => {
                    setDueDate(e.target.value);
                    updateMutation.mutate({
                      dueDate: e.target.value ? new Date(e.target.value).toISOString() : null,
                    });
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 font-medium"
                />
              </div>
            </div>

            {/* Assignee Field Dropdown */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <UserIcon className="h-3.5 w-3.5 text-indigo-500" /> Assignees
                  {task.assignees && task.assignees.length > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300">
                      {task.assignees.length}
                    </span>
                  )}
                </label>
              </div>
              <AssigneeSelect
                workspaceId={effectiveWsId}
                workspaceMembers={workspaceMembers}
                members={members}
                selectedAssigneeIds={(task.assignees || []).map((a) => a.userId)}
                onChange={(assigneeIds) => {
                  updateMutation.mutate({ assigneeIds });
                }}
              />

              {/* Selected Assignee Chips with quick remove buttons */}
              {task.assignees && task.assignees.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {task.assignees.map((a) => (
                    <div
                      key={a.userId}
                      className="inline-flex items-center gap-1.5 pl-1.5 pr-2 py-0.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/60 text-xs"
                    >
                      {a.user?.avatarUrl ? (
                        <img
                          src={a.user.avatarUrl}
                          alt={a.user.name}
                          className="h-4 w-4 rounded-full object-cover shrink-0"
                        />
                      ) : (
                        <span className="h-4 w-4 rounded-full bg-gradient-to-tr from-indigo-500 to-violet-600 text-white text-[9px] font-bold flex items-center justify-center shrink-0">
                          {a.user?.name?.charAt(0).toUpperCase() || 'U'}
                        </span>
                      )}
                      <span className="font-medium text-slate-800 dark:text-slate-200 text-[11px] max-w-[120px] truncate">
                        {a.user?.name || 'Member'}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const nextIds = task.assignees
                            .filter((item) => item.userId !== a.userId)
                            .map((item) => item.userId);
                          updateMutation.mutate({ assigneeIds: nextIds });
                        }}
                        className="text-slate-400 hover:text-rose-500 dark:hover:text-rose-400 p-0.5 rounded transition-colors"
                        title={`Remove ${a.user?.name || 'member'}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Description */}
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Description
              </label>
              <textarea
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                onBlur={handleSave}
                placeholder="Add more details, requirements or markdown notes..."
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 transition-all"
              />
            </div>

            {/* Comments Section with @Mention Support */}
            <div className="pt-5 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-indigo-500" />
                  <span>Activity & Comments ({task.comments?.length || 0})</span>
                </h3>

                {/* Real-Time Typing Indicator */}
                {typingUser && (
                  <span className="text-[11px] text-indigo-500 italic animate-pulse">
                    {typingUser.name} is typing...
                  </span>
                )}
              </div>

              {/* Comments Thread */}
              <div className="space-y-3 max-h-56 overflow-y-auto pr-1 custom-scrollbar">
                {task.comments?.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">
                    No comments yet. Mention teammates with <span className="font-semibold text-indigo-500">@name</span> to discuss!
                  </p>
                ) : (
                  task.comments?.map((c) => (
                    <div
                      key={c.id}
                      className="p-3.5 rounded-2xl bg-[#f8f9fb] dark:bg-[#181d2a] border border-slate-200/80 dark:border-slate-800/80 text-xs transition-colors"
                    >
                      <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1.5">
                        <div className="flex items-center gap-2">
                          <div className="h-5 w-5 rounded-full bg-gradient-to-tr from-indigo-500 to-violet-500 text-white font-bold text-[10px] flex items-center justify-center">
                            {c.author?.name ? c.author.name.charAt(0).toUpperCase() : 'U'}
                          </div>
                          <span className="font-bold text-slate-900 dark:text-slate-100">
                            {c.author?.name}
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-400">
                          {new Date(c.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <div className="text-slate-700 dark:text-slate-300 leading-relaxed break-words pl-7">
                        {renderCommentContent(c.content, c.mentionedUsers, availableMembers)}
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* New Comment Input with @Mention Suggestion Dropdown */}
              <div className="mt-4 relative">
                {/* Member Suggestion Dropdown */}
                {mentionQuery !== null && (
                  <div
                    ref={dropdownRef}
                    className="absolute bottom-full mb-2 left-0 w-80 sm:w-96 max-w-[calc(100vw-2.5rem)] rounded-2xl bg-white dark:bg-[#181d2a] shadow-2xl border border-slate-200/90 dark:border-slate-800/90 overflow-hidden z-50 animate-in fade-in zoom-in-95 duration-150"
                  >
                    <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-[#131722]/70 flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <div className="h-4 w-4 rounded-md bg-indigo-50 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                          <AtSign className="h-2.5 w-2.5" />
                        </div>
                        <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                          Mention Teammate
                        </span>
                      </div>
                      <span className="text-[10px] font-medium text-slate-400">
                        {filteredMembers.length} {filteredMembers.length === 1 ? 'member' : 'members'}
                      </span>
                    </div>

                    <div className="max-h-52 overflow-y-auto p-1.5 space-y-1 custom-scrollbar">
                      {filteredMembers.length === 0 ? (
                        <div className="py-5 px-3 text-center text-slate-400 dark:text-slate-500 text-xs">
                          <p className="font-medium">No members found</p>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            No workspace member matches "@{mentionQuery}"
                          </p>
                        </div>
                      ) : (
                        filteredMembers.map((m, idx) => {
                          const isSelected = idx === selectedMentionIndex;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                insertMention(m);
                              }}
                              className={`w-full text-left px-3 py-2 rounded-xl flex items-center gap-2.5 text-xs transition-all ${
                                isSelected
                                  ? 'bg-indigo-50 dark:bg-indigo-500/20 text-indigo-950 dark:text-white shadow-2xs font-medium'
                                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-slate-800/50'
                              }`}
                            >
                              {/* Avatar */}
                              {m.avatarUrl ? (
                                <img
                                  src={m.avatarUrl}
                                  alt={m.name}
                                  className="h-7 w-7 rounded-full object-cover shrink-0 ring-1 ring-slate-200 dark:ring-slate-700"
                                />
                              ) : (
                                <div className="h-7 w-7 rounded-full bg-gradient-to-tr from-indigo-500 to-violet-500 text-white font-bold text-xs flex items-center justify-center shrink-0 shadow-2xs">
                                  {m.name.charAt(0).toUpperCase()}
                                </div>
                              )}

                              <div className="flex-1 min-w-0">
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="font-semibold text-slate-900 dark:text-white truncate">
                                    {cleanMentionName(m.name)}
                                  </span>
                                  {m.role && (
                                    <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-full uppercase bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 shrink-0">
                                      {m.role}
                                    </span>
                                  )}
                                </div>
                                <span className="text-[10px] text-slate-400 dark:text-slate-500 truncate block">
                                  {m.email}
                                </span>
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>

                    <div className="px-3 py-1.5 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-[#131722]/50 text-[10px] text-slate-400 dark:text-slate-500 flex items-center justify-between">
                      <span>
                        Use <kbd className="px-1 py-0.5 bg-slate-200 dark:bg-slate-800 rounded text-[9px] font-mono">↑</kbd>{' '}
                        <kbd className="px-1 py-0.5 bg-slate-200 dark:bg-slate-800 rounded text-[9px] font-mono">↓</kbd> to navigate
                      </span>
                      <span>
                        <kbd className="px-1 py-0.5 bg-slate-200 dark:bg-slate-800 rounded text-[9px] font-mono">↵</kbd> select •{' '}
                        <kbd className="px-1 py-0.5 bg-slate-200 dark:bg-slate-800 rounded text-[9px] font-mono">esc</kbd> close
                      </span>
                    </div>
                  </div>
                )}

                {/* Form Input Container */}
                <form onSubmit={handleCommentSubmit} className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      ref={inputRef}
                      type="text"
                      value={commentText}
                      onChange={handleCommentChange}
                      onKeyDown={handleKeyDown}
                      placeholder="Write a comment... (type @ to mention a teammate)"
                      className="w-full pl-3.5 pr-8 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 transition-all placeholder:text-slate-400"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setCommentText((prev) => prev + '@');
                        setMentionQuery('');
                        setMentionMatchIndex(commentText.length);
                        inputRef.current?.focus();
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
                      title="Mention member (@)"
                    >
                      <AtSign className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={commentMutation.isPending || !commentText.trim()}
                    className="p-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white transition-all disabled:opacity-50 shadow-sm shadow-indigo-600/20 shrink-0"
                    title="Send comment"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </form>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
