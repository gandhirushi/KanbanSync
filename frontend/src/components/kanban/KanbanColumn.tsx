'use client';

import React, { useMemo } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { Column, Task } from '../../types/kanban.types';
import { KanbanCard } from './KanbanCard';
import { Plus } from 'lucide-react';

interface KanbanColumnProps {
  column: Column;
  tasks: Task[];
  onTaskClick: (task: Task) => void;
  onAddTask: (columnId: string) => void;
  isOverlay?: boolean;
  /** True when a task card is currently being dragged over this column */
  isDropTarget?: boolean;
}

export const KanbanColumn = React.memo(
  function KanbanColumn({
    column,
    tasks,
    onTaskClick,
    onAddTask,
    isOverlay = false,
    isDropTarget = false,
  }: KanbanColumnProps) {
    const {
      attributes,
      listeners,
      setNodeRef,
      transform,
      transition,
      isDragging,
    } = useSortable({
      id: column.id,
      data: {
        type: 'Column',
        column,
      },
      disabled: isOverlay,
    });

    const style = {
      transform: CSS.Transform.toString(transform),
      transition,
    };

    const taskIds = useMemo(() => tasks.map((t) => t.id), [tasks]);

    if (isDragging) {
      return (
        <div
          ref={setNodeRef}
          style={style}
          className="w-72 sm:w-80 shrink-0 h-full max-h-full rounded-3xl border-2 border-dashed border-indigo-500/40 bg-indigo-500/5 opacity-50"
        />
      );
    }

    return (
      <div
        ref={setNodeRef}
        style={style}
        className={`w-72 sm:w-80 shrink-0 h-full max-h-full rounded-3xl border flex flex-col overflow-hidden shadow-xs transition-all duration-150 backdrop-blur-md ${
          isDropTarget
            ? 'border-indigo-500/60 bg-indigo-500/5 dark:bg-indigo-500/8 ring-2 ring-indigo-500/30 shadow-indigo-500/10 shadow-lg'
            : 'border-slate-200/80 dark:border-slate-800/80 bg-[#f8f9fb]/90 dark:bg-[#131722]/80'
        } ${
          isOverlay ? 'shadow-2xl border-indigo-500/60 scale-[1.02] ring-2 ring-indigo-500/25' : ''
        }`}
      >
        {/* Column Header */}
        <div
          {...attributes}
          {...listeners}
          className="p-3.5 border-b border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between cursor-grab active:cursor-grabbing select-none bg-white/70 dark:bg-[#131722]/90 backdrop-blur-sm"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="h-2.5 w-2.5 rounded-full shadow-xs shrink-0"
              style={{
                backgroundColor: column.color || '#6366f1',
                boxShadow: `0 0 8px ${column.color || '#6366f1'}50`,
              }}
            />
            <h3 className="text-xs font-bold text-slate-900 dark:text-white tracking-tight truncate">
              {column.title}
            </h3>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 shrink-0">
              {tasks.length}
            </span>
          </div>

          <button
            onClick={(e) => {
              e.stopPropagation();
              onAddTask(column.id);
            }}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors shrink-0"
            title="Add task to column"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        {/* Droppable Task List Container */}
        <div className="flex-1 p-2.5 overflow-y-auto space-y-2.5 custom-scrollbar">
          <SortableContext items={taskIds} strategy={verticalListSortingStrategy}>
            {tasks.map((task) => (
              <KanbanCard key={task.id} task={task} onClick={onTaskClick} />
            ))}
          </SortableContext>

          {tasks.length === 0 && (
            <button
              type="button"
              onClick={() => onAddTask(column.id)}
              className="w-full h-24 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800 hover:border-indigo-400/50 dark:hover:border-indigo-500/50 flex flex-col items-center justify-center p-3 text-center text-slate-400 dark:text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition-all group"
            >
              <span className="text-xs font-semibold flex items-center gap-1.5 group-hover:scale-105 transition-transform">
                <Plus className="h-3.5 w-3.5" />
                <span>Add a card</span>
              </span>
            </button>
          )}
        </div>
      </div>
    );
  },
  (prev, next) => {
    if (prev.isOverlay !== next.isOverlay) return false;
    if (prev.isDropTarget !== next.isDropTarget) return false;
    if (prev.column.id !== next.column.id) return false;
    if (prev.column.title !== next.column.title) return false;
    if (prev.column.color !== next.column.color) return false;
    if (prev.column.position !== next.column.position) return false;
    if (prev.onTaskClick !== next.onTaskClick) return false;
    if (prev.onAddTask !== next.onAddTask) return false;
    if (prev.tasks !== next.tasks) {
      if (prev.tasks.length !== next.tasks.length) return false;
      for (let i = 0; i < prev.tasks.length; i++) {
        const pt = prev.tasks[i];
        const nt = next.tasks[i];
        if (
          pt.id !== nt.id ||
          pt.version !== nt.version ||
          pt.position !== nt.position
        ) {
          return false;
        }
      }
    }
    return true;
  },
);
