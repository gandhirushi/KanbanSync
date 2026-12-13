'use client';

import React from 'react';
import { PresenceUser } from '../../types/kanban.types';
import { Users } from 'lucide-react';

interface BoardPresenceProps {
  activeUsers: PresenceUser[];
}

export function BoardPresence({ activeUsers }: BoardPresenceProps) {
  return (
    <div className="flex items-center gap-2">
      <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800/80 text-xs text-slate-600 dark:text-slate-400 shadow-2xs">
        <Users className="h-3.5 w-3.5 text-indigo-500" />
        <span className="font-bold text-slate-900 dark:text-slate-100">{activeUsers.length}</span>
        <span className="hidden sm:inline font-medium">viewing</span>
      </div>

      <div className="flex -space-x-1.5 overflow-hidden items-center pl-1">
        {activeUsers.map((u) => (
          <div
            key={u.id}
            className="relative group inline-block h-7 w-7 rounded-full ring-2 ring-white dark:ring-[#131722] bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center overflow-hidden cursor-pointer shadow-2xs transition-transform hover:scale-110 hover:z-10"
            title={`${u.name} (Active now)`}
          >
            {u.avatarUrl ? (
              <img src={u.avatarUrl} alt={u.name} className="h-full w-full object-cover" />
            ) : (
              <span className="text-[10px] font-bold text-white">
                {u.name.slice(0, 2).toUpperCase()}
              </span>
            )}
            <span className="absolute bottom-0 right-0 block h-2 w-2 rounded-full ring-1 ring-white dark:ring-slate-950 bg-emerald-500" />
          </div>
        ))}
      </div>
    </div>
  );
}
