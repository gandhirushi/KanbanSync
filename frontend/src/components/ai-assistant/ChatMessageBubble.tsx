'use client';

import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Bot, User, Wrench, Check, AlertTriangle, Loader2 } from 'lucide-react';
import {
  ActiveToolStatus,
  AiChatMessage,
  AiPendingActionPreview,
} from '../../types/ai-assistant.types';
import { CitationList } from './CitationList';
import { ActionConfirmationCard } from './ActionConfirmationCard';

interface ChatMessageBubbleProps {
  message: AiChatMessage;
  isStreaming?: boolean;
  liveToolStatuses?: ActiveToolStatus[];
  onConfirmAction?: (executionId: string) => void;
  onRejectAction?: (executionId: string) => void;
  onEditAction?: (action: AiPendingActionPreview) => void;
  isConfirming?: boolean;
  isRejecting?: boolean;
}

export function ChatMessageBubble({
  message,
  isStreaming,
  liveToolStatuses,
  onConfirmAction,
  onRejectAction,
  onEditAction,
  isConfirming,
  isRejecting,
}: ChatMessageBubbleProps) {
  const isUser = message.role === 'user';
  const toolsUsed = message.metadata?.toolsUsed || [];

  return (
    <div
      className={`flex items-start gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
    >
      {!isUser && (
        <div className="h-8 w-8 rounded-xl bg-gradient-to-tr from-indigo-500 to-purple-600 flex items-center justify-center text-white shadow-sm shrink-0 mt-0.5">
          <Bot className="h-4 w-4" />
        </div>
      )}

      <div
        className={`max-w-[85%] sm:max-w-[78%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
          isUser
            ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white rounded-tr-sm shadow-sm'
            : 'bg-[#f8f9fb] dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800/80 text-slate-800 dark:text-slate-100 rounded-tl-sm shadow-2xs'
        }`}
      >
        {/* Live tool badges while streaming */}
        {!isUser && liveToolStatuses && liveToolStatuses.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-2.5">
            {liveToolStatuses.map((t, i) => (
              <span
                key={`${t.toolName}-${i}`}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border ${
                  t.status === 'running'
                    ? 'bg-indigo-50 dark:bg-indigo-500/10 border-indigo-200 dark:border-indigo-500/30 text-indigo-700 dark:text-indigo-300'
                    : t.status === 'error'
                      ? 'bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300'
                      : 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {t.status === 'running' ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : t.status === 'error' ? (
                  <AlertTriangle className="h-3 w-3" />
                ) : (
                  <Check className="h-3 w-3" />
                )}
                <span>{t.summary || t.label}</span>
              </span>
            ))}
          </div>
        )}

        {/* Saved tool chips for completed messages */}
        {!isUser &&
          (!liveToolStatuses || liveToolStatuses.length === 0) &&
          toolsUsed.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 mb-2">
              {toolsUsed.map((t) => (
                <span
                  key={t}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-500/20"
                >
                  <Wrench className="h-2.5 w-2.5" />
                  {t.replace(/_/g, ' ')}
                </span>
              ))}
            </div>
          )}

        {isUser ? (
          <p className="whitespace-pre-wrap break-words text-[13px]">
            {message.content}
          </p>
        ) : (
          <div className="prose prose-sm dark:prose-invert max-w-none text-[13px] prose-p:my-1.5 prose-ul:my-1.5 prose-ol:my-1.5 prose-li:my-0.5 prose-headings:my-2 prose-pre:bg-slate-900 prose-pre:text-slate-100 prose-pre:rounded-xl prose-pre:p-3 prose-code:text-indigo-600 dark:prose-code:text-indigo-300 prose-a:text-indigo-600 dark:prose-a:text-indigo-400">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                a: ({ node, ...props }) => (
                  <a
                    {...props}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline decoration-indigo-400/60 hover:text-indigo-500"
                  />
                ),
                table: ({ node, ...props }) => (
                  <div className="overflow-x-auto my-2 rounded-xl border border-slate-200 dark:border-slate-800">
                    <table
                      {...props}
                      className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-xs"
                    />
                  </div>
                ),
                th: ({ node, ...props }) => (
                  <th
                    {...props}
                    className="px-3 py-2 text-left font-semibold bg-slate-100 dark:bg-slate-800/70"
                  />
                ),
                td: ({ node, ...props }) => (
                  <td
                    {...props}
                    className="px-3 py-2 border-t border-slate-200/60 dark:border-slate-800/60"
                  />
                ),
              }}
            >
              {message.content || ''}
            </ReactMarkdown>
            {isStreaming && (
              <span className="inline-block w-2 h-4 ml-1 align-middle bg-indigo-500 animate-pulse rounded-xs" />
            )}
          </div>
        )}

        {!isUser && message.citations && message.citations.length > 0 && (
          <CitationList citations={message.citations} />
        )}

        {!isUser &&
          message.pendingAction &&
          onConfirmAction &&
          onRejectAction && (
            <ActionConfirmationCard
              action={message.pendingAction}
              onConfirm={onConfirmAction}
              onReject={onRejectAction}
              onEditAction={onEditAction}
              isConfirming={isConfirming}
              isRejecting={isRejecting}
            />
          )}
      </div>

      {isUser && (
        <div className="h-8 w-8 rounded-xl bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 shrink-0 mt-0.5">
          <User className="h-4 w-4" />
        </div>
      )}
    </div>
  );
}
