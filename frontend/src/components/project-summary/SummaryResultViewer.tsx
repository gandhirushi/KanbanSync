'use client';

import React, { useEffect, useMemo, useState } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Activity,
  AlertTriangle,
  Bot,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  Database,
  Globe,
  MessageSquare,
  Terminal,
  Users,
} from 'lucide-react';
import {
  GeneratedProjectSummaryResult,
  ProjectSummaryIncludedSections,
} from '../../types/project-summary.types';
import { CitationList } from '../ai-assistant/CitationList';

interface SummaryResultViewerProps {
  result: GeneratedProjectSummaryResult;
  compact?: boolean;
  fallbackIncludedSections?: ProjectSummaryIncludedSections;
}

type TabKey = 'summary' | 'internal' | 'script' | 'external';

function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0e131f] text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
    >
      {copied ? (
        <>
          <Check className="h-3 w-3 text-emerald-500" />
          <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
        </>
      ) : (
        <>
          <Copy className="h-3 w-3" />
          <span>{label}</span>
        </>
      )}
    </button>
  );
}

function getReportMarkdownComponents(compact: boolean): Components {
  return {
    h1: ({ node: _node, ...props }) => (
      <h1
        {...props}
        className={`${
          compact ? 'text-lg sm:text-xl mb-3 pb-2' : 'text-xl sm:text-2xl mb-4 pb-2.5'
        } font-extrabold tracking-tight text-slate-900 dark:text-white border-b border-slate-200/80 dark:border-slate-800 first:mt-0`}
      />
    ),
    h2: ({ node: _node, ...props }) => (
      <h2
        {...props}
        className={`${
          compact ? 'text-[15px] mt-4 mb-2 pb-1' : 'text-base sm:text-[17px] mt-6 mb-2.5 pb-1.5'
        } font-bold tracking-tight text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800/80 first:mt-0`}
      />
    ),
    h3: ({ node: _node, ...props }) => (
      <h3
        {...props}
        className={`${
          compact ? 'text-[13.5px] mt-3 mb-1.5' : 'text-sm sm:text-[15px] mt-4 mb-2'
        } font-bold text-slate-800 dark:text-slate-100 first:mt-0`}
      />
    ),
    h4: ({ node: _node, ...props }) => (
      <h4
        {...props}
        className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mt-3.5 mb-1.5 first:mt-0"
      />
    ),
    p: ({ node: _node, ...props }) => (
      <p
        {...props}
        className={`${
          compact ? 'text-[13px] leading-6 mb-2.5' : 'text-[13.5px] sm:text-sm leading-7 mb-3.5'
        } text-slate-700 dark:text-slate-300 last:mb-0`}
      />
    ),
    ul: ({ node: _node, ...props }) => (
      <ul
        {...props}
        className={`${
          compact ? 'text-[13px] leading-6 mb-2.5 space-y-1' : 'text-[13.5px] sm:text-sm leading-6 mb-3.5 space-y-1.5'
        } list-disc pl-5 text-slate-700 dark:text-slate-300 marker:text-indigo-500 dark:marker:text-indigo-400 last:mb-0`}
      />
    ),
    ol: ({ node: _node, ...props }) => (
      <ol
        {...props}
        className={`${
          compact ? 'text-[13px] leading-6 mb-2.5 space-y-1' : 'text-[13.5px] sm:text-sm leading-6 mb-3.5 space-y-1.5'
        } list-decimal pl-5 text-slate-700 dark:text-slate-300 marker:font-semibold marker:text-indigo-600 dark:marker:text-indigo-400 last:mb-0`}
      />
    ),
    li: ({ node: _node, ...props }) => (
      <li
        {...props}
        className="leading-relaxed pl-0.5 [&>p]:mb-1 [&>ul]:mt-1.5 [&>ul]:mb-1 [&>ol]:mt-1.5 [&>ol]:mb-1"
      />
    ),
    strong: ({ node: _node, ...props }) => (
      <strong
        {...props}
        className="font-semibold text-slate-900 dark:text-white"
      />
    ),
    em: ({ node: _node, ...props }) => (
      <em {...props} className="italic text-slate-700 dark:text-slate-300" />
    ),
    blockquote: ({ node: _node, ...props }) => (
      <blockquote
        {...props}
        className="my-3.5 rounded-r-xl border-l-4 border-indigo-500 bg-indigo-50/60 dark:bg-indigo-500/10 px-4 py-2.5 text-[13px] leading-relaxed text-slate-700 dark:text-slate-200 [&>p]:mb-0"
      />
    ),
    hr: ({ node: _node, ...props }) => (
      <hr
        {...props}
        className="my-5 border-slate-200/80 dark:border-slate-800"
      />
    ),
    a: ({ node: _node, ...props }) => (
      <a
        {...props}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-indigo-600 dark:text-indigo-400 underline decoration-indigo-400/50 underline-offset-2 hover:text-indigo-500"
      />
    ),
    code: ({ node: _node, ...props }) => (
      <code
        {...props}
        className="rounded-md bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70 px-1.5 py-0.5 text-[12px] font-mono text-indigo-700 dark:text-indigo-300"
      />
    ),
    pre: ({ node: _node, ...props }) => (
      <pre
        {...props}
        className="my-3.5 rounded-2xl bg-[#0c0d12] border border-slate-800 p-4 text-xs text-slate-100 overflow-x-auto font-mono leading-relaxed [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-inherit [&_code]:border-0 [&_code]:rounded-none"
      />
    ),
    table: ({ node: _node, ...props }) => (
      <div className="overflow-x-auto my-4 rounded-xl border border-slate-200/80 dark:border-slate-800">
        <table
          {...props}
          className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-xs sm:text-[13px]"
        />
      </div>
    ),
    thead: ({ node: _node, ...props }) => (
      <thead {...props} className="bg-slate-50 dark:bg-[#0e131f]" />
    ),
    th: ({ node: _node, ...props }) => (
      <th
        {...props}
        className="px-3.5 py-2.5 text-left font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap"
      />
    ),
    td: ({ node: _node, ...props }) => (
      <td
        {...props}
        className="px-3.5 py-2.5 border-t border-slate-100 dark:border-slate-800/70 text-slate-700 dark:text-slate-300"
      />
    ),
  };
}

export function SummaryResultViewer({
  result,
  compact = false,
  fallbackIncludedSections,
}: SummaryResultViewerProps) {
  const [activeTab, setActiveTab] = useState<TabKey>('summary');
  const markdownComponents = useMemo(
    () => getReportMarkdownComponents(compact),
    [compact],
  );
  const d = result.internalData;
  const s = d?.includedSections ?? fallbackIncludedSections;

  const hasSelectedSections = s ? Object.values(s).some(Boolean) : undefined;
  const hasInternalData =
    hasSelectedSections !== undefined
      ? hasSelectedSections
      : d?.hasInternalData !== undefined
        ? d.hasInternalData
        : Boolean(d && Object.keys(d.counts || {}).length > 0);

  const showExternalTab = Boolean(
    result.externalResearch?.enabled &&
      (result.externalResearch.executed ||
        result.externalResearch.warning ||
        (result.externalResearch.citations?.length ?? 0) > 0),
  );

  const visibleTabs: Array<{ id: TabKey; label: string; icon: React.ReactNode }> = [
    {
      id: 'summary',
      label: result.aiUsed ? 'AI Summary' : 'Summary',
      icon: <Bot className="h-3.5 w-3.5" />,
    },
    ...(hasInternalData
      ? [
          {
            id: 'internal' as const,
            label: 'Internal Project Data',
            icon: <Database className="h-3.5 w-3.5" />,
          },
        ]
      : []),
    ...(result.scriptResult
      ? [
          {
            id: 'script' as const,
            label: 'Script Output',
            icon: <Code2 className="h-3.5 w-3.5" />,
          },
        ]
      : []),
    ...(showExternalTab
      ? [
          {
            id: 'external' as const,
            label: 'External Research',
            icon: <Globe className="h-3.5 w-3.5" />,
          },
        ]
      : []),
  ];

  useEffect(() => {
    if (!visibleTabs.some((t) => t.id === activeTab)) {
      setActiveTab('summary');
    }
  }, [activeTab, hasInternalData, showExternalTab, result.scriptResult]);

  const counts = d?.counts || {};
  const allowOverview = !s || Boolean(s.overview);
  const allowCompleted = !s || Boolean(s.completedTasks);
  const allowPending = !s || Boolean(s.pendingTasks);
  const allowOverdue = !s || Boolean(s.overdueTasks);
  const allowMemberProductivity = !s || Boolean(s.memberProductivity);
  const allowTeamActivity = !s || Boolean(s.teamActivity);
  const allowTaskActivityHistory = !s || Boolean(s.taskActivityHistory);
  const allowComments = !s || Boolean(s.commentsAndDiscussions);

  const kpiCards = hasInternalData
    ? ([
        allowOverview &&
          counts.totalTasks !== undefined && {
            key: 'total',
            label: 'Total Tasks',
            value: counts.totalTasks,
            sub:
              counts.newlyCreatedTasks !== undefined
                ? `${counts.newlyCreatedTasks} newly created`
                : `${counts.boardsCount ?? 0} boards • ${counts.membersCount ?? 0} members`,
            boxClass:
              'bg-slate-50 dark:bg-[#0e131f] border-slate-200/80 dark:border-slate-800',
            labelClass: 'text-slate-500 dark:text-slate-400',
            valueClass: 'text-slate-900 dark:text-white',
            subClass: 'text-slate-500',
          },
        allowCompleted &&
          counts.completedTasks !== undefined && {
            key: 'completed',
            label: 'Completed',
            value: counts.completedTasks,
            sub:
              counts.completionPercentage !== undefined
                ? `${counts.completionPercentage}% completed`
                : 'Completed tasks',
            boxClass:
              'bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-200/80 dark:border-emerald-500/20',
            labelClass: 'text-emerald-700 dark:text-emerald-300',
            valueClass: 'text-emerald-700 dark:text-emerald-200',
            subClass: 'text-emerald-600/80 dark:text-emerald-300/80',
          },
        allowPending &&
          counts.pendingTasks !== undefined && {
            key: 'pending',
            label: 'Pending / Active',
            value: counts.pendingTasks + (counts.inProgressTasks ?? 0),
            sub:
              counts.inProgressTasks !== undefined
                ? `${counts.pendingTasks} pending • ${counts.inProgressTasks} active`
                : 'Pending tasks',
            boxClass:
              'bg-amber-50/70 dark:bg-amber-500/10 border-amber-200/80 dark:border-amber-500/20',
            labelClass: 'text-amber-700 dark:text-amber-300',
            valueClass: 'text-amber-700 dark:text-amber-200',
            subClass: 'text-amber-600/80 dark:text-amber-300/80',
          },
        allowOverdue &&
          counts.overdueTasks !== undefined && {
            key: 'overdue',
            label: 'Overdue',
            value: counts.overdueTasks,
            sub:
              allowTeamActivity && counts.totalActivitiesCount !== undefined
                ? `${counts.totalActivitiesCount} activities`
                : 'Overdue tasks',
            boxClass:
              'bg-rose-50/70 dark:bg-rose-500/10 border-rose-200/80 dark:border-rose-500/20',
            labelClass: 'text-rose-700 dark:text-rose-300',
            valueClass: 'text-rose-700 dark:text-rose-200',
            subClass: 'text-rose-600/80 dark:text-rose-300/80',
          },
      ].filter(Boolean) as Array<{
        key: string;
        label: string;
        value: number;
        sub: string;
        boxClass: string;
        labelClass: string;
        valueClass: string;
        subClass: string;
      }>)
    : [];

  const formattedScriptData =
    result.scriptResult?.data !== null &&
    result.scriptResult?.data !== undefined
      ? typeof result.scriptResult.data === 'string'
        ? result.scriptResult.data
        : JSON.stringify(result.scriptResult.data, null, 2)
      : null;

  const selectedTaskSlicesCount =
    (allowCompleted ? 1 : 0) + (allowPending ? 1 : 0) + (allowOverdue ? 1 : 0);

  return (
    <div className={compact ? 'space-y-3.5' : 'space-y-5'}>
      {/* Selected KPI Strip */}
      {!compact && kpiCards.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {kpiCards.map((card) => (
            <div
              key={card.key}
              className={`rounded-2xl border p-3.5 ${card.boxClass}`}
            >
              <p className={`text-[11px] font-semibold ${card.labelClass}`}>
                {card.label}
              </p>
              <p className={`text-xl font-extrabold mt-0.5 ${card.valueClass}`}>
                {card.value}
              </p>
              <p className={`text-[10px] mt-0.5 ${card.subClass}`}>{card.sub}</p>
            </div>
          ))}
        </div>
      )}

      {/* Section Tabs (shown only when multiple sections exist) */}
      {visibleTabs.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200/80 dark:border-slate-800 pb-2.5">
          {visibleTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                activeTab === t.id
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-[#0e131f] text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-slate-800'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* Tab 1: Final Markdown / Text Summary */}
      {activeTab === 'summary' && (
        <div
          className={`rounded-2xl sm:rounded-3xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800 ${
            compact ? 'p-4 space-y-3' : 'p-5 sm:p-6 space-y-4'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              {hasInternalData && d?.period && (
                <span>
                  Period:{' '}
                  <strong className="text-slate-700 dark:text-slate-200">
                    {d.period.label}
                  </strong>{' '}
                  ({d.period.timeZone})
                </span>
              )}
              {result.aiUsed && (result.aiModel || result.aiProvider) && (
                <span className="px-2 py-0.5 rounded-full bg-purple-50 dark:bg-purple-500/10 text-purple-700 dark:text-purple-300 font-semibold">
                  {result.aiModel || result.aiProvider}
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {new Date(result.generatedAt).toLocaleString()}
              </span>
            </div>

            {result.finalSummaryMarkdown && (
              <CopyButton text={result.finalSummaryMarkdown} label="Copy Summary" />
            )}
          </div>

          <div className="max-w-none antialiased">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={markdownComponents}
            >
              {result.finalSummaryMarkdown}
            </ReactMarkdown>
          </div>

          {result.externalResearch?.enabled &&
            result.externalResearch.citations.length > 0 && (
              <CitationList citations={result.externalResearch.citations} />
            )}
        </div>
      )}

      {/* Tab 2: Selected Internal Project Data Only */}
      {activeTab === 'internal' && hasInternalData && d && (
        <div className="space-y-4">
          {allowOverview && (
            <div className="rounded-2xl sm:rounded-3xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-white">
                <Building2 className="h-4 w-4 text-indigo-500" />
                <span>Workspace Overview</span>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200">
                  Workspace: <strong>{d.workspace.name}</strong>
                </span>
                {d.board && (
                  <span className="px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200">
                    Board: <strong>{d.board.title}</strong>
                  </span>
                )}
                {counts.boardsCount !== undefined && (
                  <span className="px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200">
                    Boards: <strong>{counts.boardsCount}</strong>
                  </span>
                )}
                {counts.membersCount !== undefined && (
                  <span className="px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200">
                    Members: <strong>{counts.membersCount}</strong>
                  </span>
                )}
                {counts.totalTasks !== undefined && (
                  <span className="px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200">
                    Total Tasks: <strong>{counts.totalTasks}</strong>
                  </span>
                )}
              </div>
              {d.observations.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {d.observations.map((obs, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0e131f] text-xs text-slate-700 dark:text-slate-200"
                    >
                      <strong>{obs.title}:</strong> {obs.message}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {allowMemberProductivity && d.memberProductivity.length > 0 && (
            <div className="rounded-2xl sm:rounded-3xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-white">
                <Users className="h-4 w-4 text-indigo-500" />
                <span>Member-Wise Productivity</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-3 font-semibold">Member</th>
                      <th className="py-2 px-2 font-semibold">Assigned</th>
                      <th className="py-2 px-2 font-semibold">Completed</th>
                      <th className="py-2 px-2 font-semibold">Pending</th>
                      <th className="py-2 px-2 font-semibold">Overdue</th>
                      <th className="py-2 pl-2 font-semibold">Completion</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {d.memberProductivity.map((m) => (
                      <tr key={m.userId}>
                        <td className="py-2 pr-3 font-semibold text-slate-800 dark:text-slate-200">
                          {m.name}
                        </td>
                        <td className="py-2 px-2">{m.assignedCount}</td>
                        <td className="py-2 px-2 text-emerald-600 dark:text-emerald-400 font-semibold">
                          {m.completedCount}
                        </td>
                        <td className="py-2 px-2">{m.pendingCount + m.inProgressCount}</td>
                        <td className="py-2 px-2 text-rose-600 dark:text-rose-400 font-semibold">
                          {m.overdueCount}
                        </td>
                        <td className="py-2 pl-2">{m.completionRate}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {selectedTaskSlicesCount > 0 && (
            <div
              className={`grid grid-cols-1 gap-4 ${
                selectedTaskSlicesCount >= 3
                  ? 'lg:grid-cols-3'
                  : selectedTaskSlicesCount === 2
                    ? 'lg:grid-cols-2'
                    : ''
              }`}
            >
              {allowCompleted && (
                <div className="rounded-2xl sm:rounded-3xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800 p-4 space-y-2.5">
                  <h4 className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                    Completed Tasks ({d.completedTasks.length})
                  </h4>
                  {d.completedTasks.length > 0 && (
                    <ul className="space-y-2 text-xs">
                      {d.completedTasks.map((t) => (
                        <li key={t.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0e131f]">
                          <p className="font-semibold text-slate-800 dark:text-slate-100">{t.title}</p>
                          <p className="text-[10px] text-slate-500 mt-0.5">
                            {t.boardTitle || 'Board'} • {t.priority}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {allowPending && (
                <div className="rounded-2xl sm:rounded-3xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800 p-4 space-y-2.5">
                  <h4 className="text-xs font-bold text-amber-700 dark:text-amber-300">
                    Pending Tasks ({d.pendingTasks.length})
                  </h4>
                  {d.pendingTasks.length > 0 && (
                    <ul className="space-y-2 text-xs">
                      {d.pendingTasks.map((t) => (
                        <li key={t.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0e131f]">
                          <p className="font-semibold text-slate-800 dark:text-slate-100">{t.title}</p>
                          <p className="text-[10px] text-slate-500 mt-0.5">
                            {t.columnTitle || 'Open'} • {t.priority}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {allowOverdue && (
                <div className="rounded-2xl sm:rounded-3xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800 p-4 space-y-2.5">
                  <h4 className="text-xs font-bold text-rose-700 dark:text-rose-300">
                    Overdue Tasks ({d.overdueTasks.length})
                  </h4>
                  {d.overdueTasks.length > 0 && (
                    <ul className="space-y-2 text-xs">
                      {d.overdueTasks.map((t) => (
                        <li key={t.id} className="p-2.5 rounded-xl bg-rose-50/50 dark:bg-rose-500/5">
                          <p className="font-semibold text-slate-800 dark:text-slate-100">{t.title}</p>
                          <p className="text-[10px] text-rose-600 dark:text-rose-400 mt-0.5">
                            {t.daysOverdue ?? 1}d overdue • {t.priority}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

          {allowTeamActivity && d.teamActivity && (
            <div className="rounded-2xl sm:rounded-3xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-white">
                <Activity className="h-4 w-4 text-indigo-500" />
                <span>Team Activity Summary</span>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200/80 dark:border-slate-800">
                  Total Activities: <strong>{d.teamActivity.totalActivitiesCount}</strong>
                </span>
                <span className="px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200/80 dark:border-slate-800">
                  Created: <strong>{d.teamActivity.tasksCreatedCount}</strong>
                </span>
                <span className="px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200/80 dark:border-slate-800">
                  Moved: <strong>{d.teamActivity.tasksMovedCount}</strong>
                </span>
                <span className="px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200/80 dark:border-slate-800">
                  Completed Transitions: <strong>{d.teamActivity.completedTransitionsCount}</strong>
                </span>
              </div>
            </div>
          )}

          {allowTaskActivityHistory &&
            d.teamActivity &&
            d.teamActivity.recentActivities.length > 0 && (
              <div className="rounded-2xl sm:rounded-3xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-white">
                  <Activity className="h-4 w-4 text-indigo-500" />
                  <span>Task Activity History</span>
                </div>
                <div className="space-y-2">
                  {d.teamActivity.recentActivities.map((a, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-3 text-xs p-2.5 rounded-xl bg-slate-50 dark:bg-[#0e131f]"
                    >
                      <span className="text-slate-700 dark:text-slate-200">
                        <strong>{a.actorName}</strong> • {a.action}
                        {a.taskTitle ? ` — "${a.taskTitle}"` : ''}
                      </span>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        {new Date(a.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

          {allowComments && d.recentComments && d.recentComments.length > 0 && (
            <div className="rounded-2xl sm:rounded-3xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-white">
                <MessageSquare className="h-4 w-4 text-indigo-500" />
                <span>Comments and Discussions ({d.recentComments.length})</span>
              </div>
              <div className="space-y-2">
                {d.recentComments.map((c, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0e131f] text-xs space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        {c.authorName} on &ldquo;{c.taskTitle}&rdquo;
                      </span>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        {new Date(c.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300">{c.excerpt}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Custom Script Output (Formatted Text, JSON, Logs, Errors) */}
      {activeTab === 'script' && result.scriptResult && (
        <div className="rounded-2xl sm:rounded-3xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {result.scriptResult.ok ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-rose-500" />
              )}
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                {result.scriptResult.ok
                  ? `Executed ${result.scriptResult.language} in ${result.scriptResult.durationMs}ms`
                  : `Script Error (${result.scriptResult.language})`}
              </span>
            </div>

            {formattedScriptData && (
              <CopyButton
                text={formattedScriptData}
                label={typeof result.scriptResult.data === 'string' ? 'Copy Text' : 'Copy JSON'}
              />
            )}
          </div>

          {result.scriptResult.error && (
            <pre className="rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 p-3.5 text-xs text-rose-700 dark:text-rose-300 whitespace-pre-wrap font-mono">
              {result.scriptResult.error}
            </pre>
          )}

          {formattedScriptData !== null && (
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                {typeof result.scriptResult.data === 'string'
                  ? 'Text Output'
                  : 'Structured JSON Output'}
              </p>
              {typeof result.scriptResult.data === 'string' ? (
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-200/80 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                  {formattedScriptData}
                </div>
              ) : (
                <pre className="p-4 rounded-2xl bg-[#0c0d12] border border-slate-800 text-emerald-300 text-xs overflow-x-auto font-mono leading-relaxed">
                  {formattedScriptData}
                </pre>
              )}
            </div>
          )}

          {result.scriptResult.logs && result.scriptResult.logs.length > 0 && (
            <div>
              <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                <Terminal className="h-3 w-3" />
                Console Logs
              </p>
              <pre className="p-3.5 rounded-2xl bg-slate-100 dark:bg-[#0e131f] border border-slate-200/70 dark:border-slate-800 text-slate-700 dark:text-slate-300 text-xs overflow-x-auto font-mono">
                {result.scriptResult.logs.join('\n')}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* Tab 4: External Research */}
      {activeTab === 'external' && result.externalResearch && (
        <div className="rounded-2xl sm:rounded-3xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
          {(result.externalResearch.warning || result.externalResearch.summary) && (
            <div className="text-xs text-slate-600 dark:text-slate-300">
              {result.externalResearch.warning ? (
                <div className="rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 p-3 text-amber-800 dark:text-amber-200">
                  {result.externalResearch.warning}
                </div>
              ) : (
                <p>{result.externalResearch.summary}</p>
              )}
            </div>
          )}

          {result.externalResearch.queries.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-400">
                Search Queries:
              </span>
              {result.externalResearch.queries.map((q, i) => (
                <span
                  key={i}
                  className="px-2.5 py-0.5 rounded-full text-[11px] bg-slate-100 dark:bg-[#0e131f] text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-slate-800"
                >
                  {q}
                </span>
              ))}
            </div>
          )}

          <CitationList citations={result.externalResearch.citations} />
        </div>
      )}
    </div>
  );
}
