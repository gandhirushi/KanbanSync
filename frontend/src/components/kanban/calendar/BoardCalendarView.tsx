'use client';

import React, { useState, useMemo, useCallback } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  DragStartEvent,
  DragEndEvent,
} from '@dnd-kit/core';
import { Board, Task, Column } from '../../../types/kanban.types';
import {
  CalendarViewMode,
  getCalendarHeaderTitle,
  navigateNext,
  navigatePrev,
  groupTasksByDate,
  getOverdueTasks,
  calculateNewDueDate,
  formatDateKey,
} from './calendar-utils';
import { CalendarMonthView } from './CalendarMonthView';
import { CalendarWeekView } from './CalendarWeekView';
import { CalendarDayView } from './CalendarDayView';
import { CalendarTaskCard } from './CalendarTaskCard';
import { OverdueTasksDrawer } from './OverdueTasksDrawer';
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  AlertCircle,
  Columns3,
  CalendarDays,
  Clock,
} from 'lucide-react';

import { UpdateTaskPayload } from '../../../hooks/useBoardTaskMutations';

interface BoardCalendarViewProps {
  board: Board;
  tasks: Task[];
  columns: Column[];
  onTaskClick: (task: Task) => void;
  onUpdateTask: (payload: UpdateTaskPayload) => void | Promise<any>;
  onOpenCreateModal: (columnId: string) => void;
}

export const BoardCalendarView = React.memo(function BoardCalendarView({
  board,
  tasks,
  columns,
  onTaskClick,
  onUpdateTask,
  onOpenCreateModal,
}: BoardCalendarViewProps) {
  // Calendar state
  const [currentDate, setCurrentDate] = useState<Date>(() => new Date());
  const [viewMode, setViewMode] = useState<CalendarViewMode>('MONTH');
  const [isOverdueDrawerOpen, setIsOverdueDrawerOpen] = useState(false);
  const [activeDragTask, setActiveDragTask] = useState<Task | null>(null);

  // Configure pointer sensor with a 5px activation distance so click events don't trigger accidental drags
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5,
      },
    }),
  );

  // Navigation handlers
  const handlePrev = useCallback(() => {
    setCurrentDate((prev) => navigatePrev(prev, viewMode));
  }, [viewMode]);

  const handleNext = useCallback(() => {
    setCurrentDate((prev) => navigateNext(prev, viewMode));
  }, [viewMode]);

  const handleToday = useCallback(() => {
    setCurrentDate(new Date());
  }, []);

  const handleSelectDate = useCallback((date: Date) => {
    setCurrentDate(date);
    setViewMode('DAY');
  }, []);

  // Bucket tasks by local YYYY-MM-DD
  const tasksByDate = useMemo(() => groupTasksByDate(tasks), [tasks]);

  // Extract overdue tasks
  const overdueTasks = useMemo(() => getOverdueTasks(tasks, columns), [tasks, columns]);

  // Tasks for current selected day (used in DAY view)
  const currentDayTasks = useMemo(() => {
    const key = formatDateKey(currentDate);
    return tasksByDate[key] || [];
  }, [currentDate, tasksByDate]);

  // Drag and Drop handlers
  const handleDragStart = useCallback((event: DragStartEvent) => {
    const taskData = event.active.data.current?.task as Task | undefined;
    if (taskData) {
      setActiveDragTask(taskData);
    }
  }, []);

  const handleDragEnd = useCallback(
    async (event: DragEndEvent) => {
      const { active, over } = event;
      setActiveDragTask(null);

      if (!over) return;

      const task = active.data.current?.task as Task | undefined;
      const overData = over.data.current as { date?: Date; dateKey?: string } | undefined;

      if (!task || !overData?.date) return;

      const targetDate = overData.date;
      const newDueDateIso = calculateNewDueDate(task.dueDate, targetDate);

      // Avoid redundant mutation if date hasn't changed
      if (task.dueDate && formatDateKey(new Date(task.dueDate)) === formatDateKey(targetDate)) {
        return;
      }

      try {
        await onUpdateTask({
          taskId: task.id,
          version: task.version,
          data: { dueDate: newDueDateIso },
        });
      } catch (err) {
        console.error('Failed to reschedule task:', err);
      }
    },
    [onUpdateTask],
  );

  const handleQuickAddTask = useCallback(
    (date: Date) => {
      // Default to first column in the board
      const defaultColId = columns[0]?.id;
      if (defaultColId) {
        onOpenCreateModal(defaultColId);
      }
    },
    [columns, onOpenCreateModal],
  );

  return (
    <DndContext
      sensors={sensors}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <div className="flex-1 flex flex-col h-full overflow-hidden p-4 sm:p-6 bg-slate-50/40 dark:bg-[#0c0d12]/40 gap-4">
        {/* Calendar Control Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white/70 dark:bg-[#131722]/70 backdrop-blur-md p-2.5 sm:px-4 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 shadow-2xs shrink-0">
          {/* Left: Month/Week/Day Navigation & Title */}
          <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
            {/* Today Button */}
            <button
              type="button"
              onClick={handleToday}
              className="px-3 py-1.5 rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-[#181d2a] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all shadow-2xs hover:scale-[1.02]"
            >
              Today
            </button>

            {/* Prev / Next Chevrons */}
            <div className="inline-flex items-center rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-[#181d2a] shadow-2xs overflow-hidden">
              <button
                type="button"
                onClick={handlePrev}
                className="p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                title="Previous"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <div className="h-4 w-px bg-slate-200 dark:bg-slate-700" />
              <button
                type="button"
                onClick={handleNext}
                className="p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                title="Next"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* Interval Title */}
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white tracking-tight ml-1">
              {getCalendarHeaderTitle(currentDate, viewMode)}
            </h2>
          </div>

          {/* Right: Overdue Drawer Button & View Mode Selector */}
          <div className="flex items-center gap-2 sm:gap-3 ml-auto">
            {/* Overdue alert trigger */}
            {overdueTasks.length > 0 && (
              <button
                type="button"
                onClick={() => setIsOverdueDrawerOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200/80 dark:border-rose-900/60 text-xs font-semibold hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-all shadow-2xs"
                title="View overdue tasks"
              >
                <AlertCircle className="h-3.5 w-3.5 text-rose-500 shrink-0" />
                <span>{overdueTasks.length} Overdue</span>
              </button>
            )}

            {/* View Mode Buttons (Month | Week | Day) */}
            <div
              role="tablist"
              aria-label="Calendar view resolution"
              className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-[#0c0d12] border border-slate-200/80 dark:border-slate-800/80 shadow-2xs"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'MONTH'}
                onClick={() => setViewMode('MONTH')}
                className={`px-2.5 sm:px-3 py-1 rounded-[10px] text-xs font-semibold transition-all duration-150 ${
                  viewMode === 'MONTH'
                    ? 'bg-white dark:bg-[#181d2a] text-indigo-600 dark:text-indigo-400 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                Month
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'WEEK'}
                onClick={() => setViewMode('WEEK')}
                className={`px-2.5 sm:px-3 py-1 rounded-[10px] text-xs font-semibold transition-all duration-150 ${
                  viewMode === 'WEEK'
                    ? 'bg-white dark:bg-[#181d2a] text-indigo-600 dark:text-indigo-400 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                Week
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'DAY'}
                onClick={() => setViewMode('DAY')}
                className={`px-2.5 sm:px-3 py-1 rounded-[10px] text-xs font-semibold transition-all duration-150 ${
                  viewMode === 'DAY'
                    ? 'bg-white dark:bg-[#181d2a] text-indigo-600 dark:text-indigo-400 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                Day
              </button>
            </div>
          </div>
        </div>

        {/* Calendar Grid Body */}
        <div className="flex-1 min-h-0 relative">
          {viewMode === 'MONTH' && (
            <CalendarMonthView
              currentDate={currentDate}
              tasksByDate={tasksByDate}
              columns={columns}
              onTaskClick={onTaskClick}
              onSelectDate={handleSelectDate}
              onQuickAddTask={handleQuickAddTask}
            />
          )}

          {viewMode === 'WEEK' && (
            <CalendarWeekView
              currentDate={currentDate}
              tasksByDate={tasksByDate}
              columns={columns}
              onTaskClick={onTaskClick}
              onSelectDate={handleSelectDate}
              onQuickAddTask={handleQuickAddTask}
            />
          )}

          {viewMode === 'DAY' && (
            <CalendarDayView
              currentDate={currentDate}
              tasks={currentDayTasks}
              columns={columns}
              onTaskClick={onTaskClick}
              onQuickAddTask={handleQuickAddTask}
            />
          )}
        </div>

        {/* Overdue Tasks Slide-Over Drawer */}
        <OverdueTasksDrawer
          isOpen={isOverdueDrawerOpen}
          onClose={() => setIsOverdueDrawerOpen(false)}
          overdueTasks={overdueTasks}
          columns={columns}
          onTaskClick={onTaskClick}
        />

        {/* Drag Overlay Preview */}
        <DragOverlay dropAnimation={null}>
          {activeDragTask ? (
            <CalendarTaskCard
              task={activeDragTask}
              columns={columns}
              onClick={() => {}}
              isOverlay={true}
              variant="compact"
            />
          ) : null}
        </DragOverlay>
      </div>
    </DndContext>
  );
});
