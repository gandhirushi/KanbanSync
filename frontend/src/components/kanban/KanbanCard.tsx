'use client';

import React from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Task } from '../../types/kanban.types';
import { getPriorityBadge, formatDueDate } from '../../lib/utils';
import { MessageSquare, Calendar, GripVertical } from 'lucide-react';

interface KanbanCardProps {
  task: Task;
  onClick: (task: Task) => void;
  isOverlay?: boolean;
}

export const KanbanCard = React.memo(
  function KanbanCard({ task, onClick, isOverlay = false }: KanbanCardProps) {
    const {
      attributes,
      listeners,
      setNodeRef,
      transform,
      transition,
      isDragging,
    } = useSortable({
      id: task.id,
      data: {
        type: 'Task',
        task,
      },
      disabled: isOverlay,
    });

    const style = {
      transform: CSS.Transform.toString(transform),
      transition,
    };

    const priorityBadge = getPriorityBadge(task.priority);
    const dueDateInfo = formatDueDate(task.dueDate);

    if (isDragging) {
      return (
        <div
          ref={setNodeRef}
          style={style}
          className="h-28 rounded-2xl border-2 border-dashed border-indigo-400/40 bg-indigo-500/5 opacity-50"
        />
      );
    }

    return (
      <div
        ref={setNodeRef}
        style={style}
        className={`group relative rounded-2xl border border-slate-200/90 dark:border-slate-800/90 bg-white dark:bg-[#181d2a] p-3.5 shadow-2xs hover:shadow-md hover:border-indigo-400/50 dark:hover:border-indigo-500/50 hover:-translate-y-0.5 transition-all duration-150 cursor-pointer select-none ${
          isOverlay ? 'shadow-2xl border-indigo-500 rotate-1 scale-105 ring-2 ring-indigo-500/30' : ''
        }`}
        onClick={() => onClick(task)}
      >
        {/* Top Header: Priority Badge + Drag Handle */}
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${priorityBadge.className}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${priorityBadge.dotColor}`} />
              {priorityBadge.label}
            </span>
          </div>

          {/* Drag Handle */}
          <div
            {...attributes}
            {...listeners}
            onClick={(e) => e.stopPropagation()}
            className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-grab active:cursor-grabbing p-1 rounded-md transition-opacity"
            title="Drag card"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </div>
        </div>

        {/* Task Title */}
        <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 line-clamp-2 leading-relaxed">
          {task.title}
        </h4>

        {/* Footer Info: Due Date, Comments, Assignees */}
        <div className="mt-3.5 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[11px]">
          <div className="flex items-center gap-3">
            {dueDateInfo.text && (
              <div
                className={`flex items-center gap-1 text-[10px] font-medium ${
                  dueDateInfo.isOverdue
                    ? 'text-rose-600 dark:text-rose-400 font-bold'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Calendar className="h-3 w-3" />
                <span>{dueDateInfo.text}</span>
              </div>
            )}

            {task.comments && task.comments.length > 0 && (
              <div className="flex items-center gap-1 text-[10px] text-slate-400 dark:text-slate-500 font-semibold">
                <MessageSquare className="h-3 w-3" />
                <span>{task.comments.length}</span>
              </div>
            )}
          </div>

          {/* Assignees Avatars Stack */}
          <div
            className="flex -space-x-1.5 overflow-hidden items-center"
            title={task.assignees?.map((a) => a.user?.name).filter(Boolean).join(', ')}
          >
            {task.assignees?.slice(0, 3).map((a) => (
              <div
                key={a.userId}
                className="h-5 w-5 rounded-full ring-2 ring-white dark:ring-[#181d2a] bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center overflow-hidden text-[9px] font-bold text-white shadow-2xs shrink-0"
                title={a.user?.name}
              >
                {a.user?.avatarUrl ? (
                  <img src={a.user.avatarUrl} alt={a.user.name} className="h-full w-full object-cover" />
                ) : (
                  a.user?.name?.slice(0, 2).toUpperCase() || 'U'
                )}
              </div>
            ))}
            {task.assignees && task.assignees.length > 3 && (
              <div
                className="h-5 w-5 rounded-full ring-2 ring-white dark:ring-[#181d2a] bg-slate-200 dark:bg-slate-700 flex items-center justify-center text-[9px] font-bold text-slate-700 dark:text-slate-200 shadow-2xs shrink-0"
                title={task.assignees.slice(3).map((a) => a.user?.name).filter(Boolean).join(', ')}
              >
                +{task.assignees.length - 3}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  },
  (prev, next) => {
    if (prev.isOverlay !== next.isOverlay) return false;
    if (prev.onClick !== next.onClick) return false;
    const pt = prev.task;
    const nt = next.task;
    if (pt.id !== nt.id) return false;
    if (pt.version !== nt.version) return false;
    if (pt.position !== nt.position) return false;
    if (pt.columnId !== nt.columnId) return false;
    if (pt.title !== nt.title) return false;
    if (pt.priority !== nt.priority) return false;
    if (pt.dueDate !== nt.dueDate) return false;
    if ((pt.comments?.length || 0) !== (nt.comments?.length || 0)) return false;
    if (pt.assignees !== nt.assignees) {
      if ((pt.assignees?.length || 0) !== (nt.assignees?.length || 0)) return false;
      const pIds = pt.assignees?.map((a) => a.userId).join(',');
      const nIds = nt.assignees?.map((a) => a.userId).join(',');
      if (pIds !== nIds) return false;
    }
    return true;
  },
);
