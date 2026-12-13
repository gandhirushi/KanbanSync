'use client';

import React from 'react';
import { Users } from 'lucide-react';
import { MemberTaskMetrics } from '../../types/reports.types';

interface MemberProductivityTableProps {
  members: MemberTaskMetrics[];
}

export function MemberProductivityTable({ members }: MemberProductivityTableProps) {
  return (
    <div className="rounded-2xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800/80 shadow-2xs overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
            <Users className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Member-Wise Productivity
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tasks created or completed during the selected period per workspace member
            </p>
          </div>
        </div>
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          {members.length} member{members.length !== 1 ? 's' : ''}
        </span>
      </div>

      {members.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          No workspace members found.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/80 dark:bg-slate-900/40 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
                <th className="py-3 px-5">Member Name</th>
                <th className="py-3 px-4 text-right">Total Assigned</th>
                <th className="py-3 px-4 text-right">Completed</th>
                <th className="py-3 px-4 text-right">Pending</th>
                <th className="py-3 px-4 text-right">In Progress</th>
                <th className="py-3 px-5 text-right">Completion %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
              {members.map((member) => {
                const assigned = Number(member.assignedCount) || 0;
                const completed = Number(member.completedCount) || 0;
                const pending = Number(member.pendingCount) || 0;
                const inProgress = Number(member.inProgressCount) || 0;
                const completionRate =
                  assigned > 0
                    ? Number.isFinite(member.completionRate)
                      ? member.completionRate
                      : Math.round((completed / assigned) * 100)
                    : 0;

                const initials = (member.name || 'U')
                  .split(' ')
                  .map((p) => p[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase();

                return (
                  <tr
                    key={member.userId}
                    className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <td className="py-3.5 px-5">
                      <div className="flex items-center gap-3">
                        <div className="h-8 w-8 rounded-full bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 font-bold text-[11px] flex items-center justify-center shrink-0 overflow-hidden">
                          {member.avatarUrl ? (
                            <img
                              src={member.avatarUrl}
                              alt={member.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            initials
                          )}
                        </div>
                        <span className="font-semibold text-slate-900 dark:text-white truncate">
                          {member.name}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                      {assigned}
                    </td>
                    <td className="py-3.5 px-4 text-right font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {completed}
                    </td>
                    <td className="py-3.5 px-4 text-right font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                      {pending}
                    </td>
                    <td className="py-3.5 px-4 text-right font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                      {inProgress}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <div className="inline-flex items-center gap-2.5 justify-end">
                        <div className="w-16 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden hidden sm:block">
                          <div
                            className="h-full rounded-full bg-indigo-500"
                            style={{ width: `${Math.min(100, Math.max(0, completionRate))}%` }}
                          />
                        </div>
                        <span className="font-bold text-slate-900 dark:text-white w-9 text-right tabular-nums">
                          {completionRate}%
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
