'use client';

import React from 'react';
import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { Task, Column } from '../../../types/kanban.types';
import { getPriorityBadge, formatDueDate } from '../../../lib/utils';
import { isTaskOverdue } from './calendar-utils';
import {
  Calendar as CalendarIcon,
  Clock,
  AlertCircle,
  MessageSquare,
  GripVertical,
} from 'lucide-react';
import { format, parseISO, isValid } from 'date-fns';

interface CalendarTaskCardProps {
  task: Task;
  columns?: Column[];
  onClick: (task: Task) => void;
  isOverlay?: boolean;
  variant?: 'compact' | 'detailed';
}

export const CalendarTaskCard = React.memo(function CalendarTaskCard({
  task,
  columns = [],
  onClick,
  isOverlay = false,
  variant = 'compact',
}: CalendarTaskCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    isDragging,
  } = useDraggable({
    id: `calendar-task-${task.id}`,
    data: {
      type: 'Task',
      task,
    },
    disabled: isOverlay,
  });

  const style = {
    transform: CSS.Translate.toString(transform),
  };

  const priorityBadge = getPriorityBadge(task.priority);
  const isOverdue = isTaskOverdue(task, columns);
  const column = columns.find((c) => c.id === task.columnId);

  // Format due time if available (e.g. 15:30)
  let dueTimeString: string | null = null;
  if (task.dueDate) {
    const parsed = parseISO(task.dueDate);
    if (isValid(parsed)) {
      const hours = parsed.getHours();
      const minutes = parsed.getMinutes();
      if (hours !== 0 || minutes !== 0) {
        dueTimeString = format(parsed, 'h:mm a');
      }
    }
  }

  if (isDragging && !isOverlay) {
    return (
      <div
        ref={setNodeRef}
        style={style}
        className="h-8 rounded-lg border-2 border-dashed border-indigo-400/40 bg-indigo-500/10 opacity-60 my-0.5"
      />
    );
  }

  // --- COMPACT ROW (Optimized for Month View Cells) ---
  if (variant === 'compact') {
    return (
      <div
        ref={setNodeRef}
        style={style}
        {...attributes}
        {...listeners}
        onClick={(e) => {
          e.stopPropagation();
          onClick(task);
        }}
        title={`${task.title} (${column?.title || 'Unknown'})`}
        className={`group relative flex items-center gap-1.5 px-2 py-1 my-0.5 rounded-lg text-xs transition-all duration-150 cursor-pointer select-none border ${
          isOverlay
            ? 'bg-white dark:bg-[#181d2a] shadow-xl border-indigo-500 ring-2 ring-indigo-500/30 rotate-1 scale-102 z-50'
            : isOverdue
            ? 'bg-rose-50/90 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60 hover:border-rose-400 dark:hover:border-rose-600 text-rose-900 dark:text-rose-200 shadow-2xs'
            : 'bg-white dark:bg-[#181d2a] border-slate-200/90 dark:border-slate-800/90 hover:border-indigo-400/60 dark:hover:border-indigo-500/60 text-slate-800 dark:text-slate-200 shadow-2xs hover:shadow-xs hover:-translate-y-px'
        }`}
      >
        {/* Priority indicator dot */}
        <span
          className={`h-2 w-2 rounded-full shrink-0 ${priorityBadge.dotColor}`}
          title={`Priority: ${priorityBadge.label}`}
        />

        {/* Overdue alert icon */}
        {isOverdue && (
          <span title="Overdue task" className="inline-flex shrink-0">
            <AlertCircle className="h-3 w-3 text-rose-500" />
          </span>
        )}

        {/* Task Title */}
        <span className="truncate font-medium text-[11px] leading-tight flex-1">
          {task.title}
        </span>

        {/* Column color dot if available */}
        {column?.color && (
          <span
            className="h-1.5 w-1.5 rounded-full shrink-0 opacity-70"
            style={{ backgroundColor: column.color }}
            title={`Status: ${column.title}`}
          />
        )}

        {/* Primary assignee avatar */}
        {task.assignees && task.assignees.length > 0 && (
          <div className="shrink-0 flex items-center">
            {task.assignees[0].user?.avatarUrl ? (
              <img
                src={task.assignees[0].user.avatarUrl}
                alt={task.assignees[0].user.name || 'Assignee'}
                className="h-3.5 w-3.5 rounded-full object-cover border border-white dark:border-slate-800"
              />
            ) : (
              <div className="h-3.5 w-3.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 text-[8px] font-bold flex items-center justify-center border border-indigo-500/20">
                {(task.assignees[0].user?.name || 'U')[0].toUpperCase()}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // --- DETAILED CARD (For Week, Day, and Drawer Views) ---
  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={(e) => {
        e.stopPropagation();
        onClick(task);
      }}
      className={`group relative rounded-xl border p-3 transition-all duration-150 cursor-pointer select-none ${
        isOverlay
          ? 'bg-white dark:bg-[#181d2a] shadow-2xl border-indigo-500 ring-2 ring-indigo-500/30 scale-102 rotate-1 z-50'
          : isOverdue
          ? 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-200/90 dark:border-rose-900/50 hover:border-rose-400 dark:hover:border-rose-600 shadow-2xs hover:shadow-md'
          : 'bg-white dark:bg-[#181d2a] border-slate-200/90 dark:border-slate-800/90 hover:border-indigo-400/50 dark:hover:border-indigo-500/50 shadow-2xs hover:shadow-md hover:-translate-y-0.5'
      }`}
    >
      {/* Top Header: Column/Status Badge + Priority + Drag Handle */}
      <div className="flex items-center justify-between gap-1.5 mb-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          {column && (
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold"
              style={{
                backgroundColor: column.color ? `${column.color}18` : 'rgba(99, 102, 241, 0.12)',
                color: column.color || '#4f46e5',
                border: `1px solid ${column.color ? `${column.color}35` : 'rgba(99, 102, 241, 0.25)'}`,
              }}
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: column.color || '#4f46e5' }}
              />
              {column.title}
            </span>
          )}

          <span
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${priorityBadge.className}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${priorityBadge.dotColor}`} />
            {priorityBadge.label}
          </span>
        </div>

        {/* Drag handle */}
        <div
          {...attributes}
          {...listeners}
          onClick={(e) => e.stopPropagation()}
          className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-grab active:cursor-grabbing p-1 rounded-md transition-opacity"
          title="Drag to reschedule"
        >
          <GripVertical className="h-3.5 w-3.5" />
        </div>
      </div>

      {/* Title */}
      <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 line-clamp-2 leading-snug">
        {task.title}
      </h4>

      {/* Description Preview (if present) */}
      {task.description && (
        <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-1">
          {task.description}
        </p>
      )}

      {/* Footer Info */}
      <div className="mt-3 pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[11px]">
        <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
          {isOverdue ? (
            <div className="flex items-center gap-1 text-[10px] text-rose-600 dark:text-rose-400 font-bold">
              <AlertCircle className="h-3 w-3" />
              <span>Overdue</span>
            </div>
          ) : dueTimeString ? (
            <div className="flex items-center gap-1 text-[10px] font-medium">
              <Clock className="h-3 w-3 text-slate-400" />
              <span>{dueTimeString}</span>
            </div>
          ) : (
            <div className="flex items-center gap-1 text-[10px] text-slate-400">
              <CalendarIcon className="h-3 w-3" />
              <span>Due today</span>
            </div>
          )}

          {task.comments && task.comments.length > 0 && (
            <div className="flex items-center gap-1 text-[10px] text-slate-400">
              <MessageSquare className="h-3 w-3" />
              <span>{task.comments.length}</span>
            </div>
          )}
        </div>

        {/* Assignees stack */}
        <div className="flex -space-x-1.5 overflow-hidden items-center">
          {task.assignees?.slice(0, 3).map((a) => (
            <div
              key={a.userId}
              className="inline-block h-4 w-4 rounded-full ring-1 ring-white dark:ring-[#181d2a]"
              title={a.user?.name || 'Assignee'}
            >
              {a.user?.avatarUrl ? (
                <img
                  src={a.user.avatarUrl}
                  alt={a.user.name || 'User'}
                  className="h-full w-full rounded-full object-cover"
                />
              ) : (
                <div className="h-full w-full rounded-full bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 text-[8px] font-bold flex items-center justify-center">
                  {(a.user?.name || 'U')[0].toUpperCase()}
                </div>
              )}
            </div>
          ))}
          {(task.assignees?.length || 0) > 3 && (
            <div className="inline-flex h-4 w-4 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 text-[8px] font-bold items-center justify-center ring-1 ring-white dark:ring-[#181d2a]">
              +{(task.assignees?.length || 0) - 3}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
