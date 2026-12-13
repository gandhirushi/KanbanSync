'use client';

import React, { useState } from 'react';
import {
  Plus,
  MessageSquare,
  Trash2,
  Building2,
  Pencil,
  Check,
  X,
} from 'lucide-react';
import { AiConversation } from '../../types/ai-assistant.types';
import { Workspace } from '../../types/kanban.types';

interface ConversationSidebarProps {
  conversations: AiConversation[];
  activeConversationId: string | null;
  workspaces: Workspace[];
  selectedWorkspaceId: string | null;
  onSelectWorkspace: (workspaceId: string | null) => void;
  onSelectConversation: (id: string) => void;
  onNewConversation: () => void;
  onRenameConversation: (id: string, title: string) => void;
  onDeleteConversation: (id: string) => void;
  isCreating?: boolean;
}

export function ConversationSidebar({
  conversations,
  activeConversationId,
  workspaces,
  selectedWorkspaceId,
  onSelectWorkspace,
  onSelectConversation,
  onNewConversation,
  onRenameConversation,
  onDeleteConversation,
  isCreating,
}: ConversationSidebarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');

  const startEdit = (conv: AiConversation, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingId(conv.id);
    setEditTitle(conv.title);
  };

  const commitEdit = (id: string) => {
    if (editTitle.trim()) {
      onRenameConversation(id, editTitle.trim());
    }
    setEditingId(null);
  };

  return (
    <aside className="w-full lg:w-72 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200/80 dark:border-slate-800/80 bg-[#f8f9fb] dark:bg-[#0c101b] flex flex-col">
      <div className="p-3.5 space-y-3 border-b border-slate-200/80 dark:border-slate-800/80">
        <button
          type="button"
          onClick={onNewConversation}
          disabled={isCreating}
          className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-semibold shadow-sm shadow-indigo-500/20 disabled:opacity-50 transition-all"
        >
          <Plus className="h-4 w-4" />
          <span>New Conversation</span>
        </button>

        <div>
          <label className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
            <Building2 className="h-3 w-3 text-indigo-500" />
            <span>Workspace Context</span>
          </label>
          <select
            aria-label="Workspace Context"
            value={selectedWorkspaceId || ''}
            onChange={(e) => onSelectWorkspace(e.target.value || null)}
            className="w-full rounded-xl bg-white dark:bg-[#131722] border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          >
            <option value="">General Chat (No Workspace)</option>
            {workspaces.map((ws) => (
              <option key={ws.id} value={ws.id}>
                {ws.name} ({ws.userRole || 'MEMBER'})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-1 max-h-56 lg:max-h-none custom-scrollbar">
        <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Previous Chats
        </p>

        {conversations.length === 0 ? (
          <div className="px-3 py-6 text-center text-xs text-slate-400">
            No conversations yet. Start a new chat!
          </div>
        ) : (
          conversations.map((conv) => {
            const isActive = conv.id === activeConversationId;
            const isEditing = editingId === conv.id;

            return (
              <div
                key={conv.id}
                onClick={() => !isEditing && onSelectConversation(conv.id)}
                className={`group flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl cursor-pointer text-xs transition-all ${
                  isActive
                    ? 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 border border-indigo-200/80 dark:border-indigo-500/30 font-semibold'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800/50 border border-transparent'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <MessageSquare
                    className={`h-3.5 w-3.5 shrink-0 ${
                      isActive ? 'text-indigo-500' : 'text-slate-400'
                    }`}
                  />
                  {isEditing ? (
                    <input
                      type="text"
                      value={editTitle}
                      autoFocus
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setEditTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitEdit(conv.id);
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                      className="w-full bg-white dark:bg-[#131722] border border-indigo-400 rounded-md px-1.5 py-0.5 text-xs focus:outline-none"
                    />
                  ) : (
                    <div className="min-w-0 flex-1">
                      <p className="truncate leading-snug">{conv.title}</p>
                      {conv.workspaceName && (
                        <p className="text-[10px] text-slate-400 truncate">
                          {conv.workspaceName}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {isEditing ? (
                  <div
                    className="flex items-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => commitEdit(conv.id)}
                      className="p-1 rounded-md text-emerald-600 hover:bg-emerald-500/10"
                      title="Save title"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="p-1 rounded-md text-slate-400 hover:bg-slate-500/10"
                      title="Cancel"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => startEdit(conv, e)}
                      className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-700/60"
                      title="Rename"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteConversation(conv.id);
                      }}
                      className="p-1 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10"
                      title="Delete conversation"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
