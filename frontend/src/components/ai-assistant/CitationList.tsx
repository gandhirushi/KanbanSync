'use client';

import React from 'react';
import { ExternalLink, Globe, Calendar } from 'lucide-react';
import { AiCitation } from '../../types/ai-assistant.types';

interface CitationListProps {
  citations: AiCitation[];
}

export function CitationList({ citations }: CitationListProps) {
  if (!citations || citations.length === 0) return null;

  return (
    <div className="mt-3 pt-3 border-t border-slate-200/70 dark:border-slate-800/80">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
        <Globe className="h-3.5 w-3.5 text-indigo-500" />
        <span>Sources ({citations.length})</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {citations.map((c, idx) => (
          <a
            key={`${c.url}-${idx}`}
            href={c.url}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex flex-col justify-between gap-1.5 p-2.5 rounded-xl bg-slate-50/90 dark:bg-[#0e131f] border border-slate-200/80 dark:border-slate-800 hover:border-indigo-400/70 dark:hover:border-indigo-500/50 transition-all"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 line-clamp-2 leading-snug">
                {c.title}
              </span>
              <ExternalLink className="h-3.5 w-3.5 text-slate-400 group-hover:text-indigo-500 shrink-0 mt-0.5" />
            </div>

            <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400">
              <span className="font-medium truncate px-1.5 py-0.5 rounded-md bg-white dark:bg-[#131722] border border-slate-200/60 dark:border-slate-800">
                {c.sourceName}
              </span>
              {c.publishedDate && (
                <span className="inline-flex items-center gap-1 shrink-0">
                  <Calendar className="h-2.5 w-2.5" />
                  {c.publishedDate}
                </span>
              )}
            </div>
          </a>
        ))}
      </div>
    </div>
  );
}
