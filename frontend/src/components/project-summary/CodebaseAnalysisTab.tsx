'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileCode2,
  FileMinus,
  FilePlus,
  FileSignature,
  FolderGit2,
  GitBranch,
  GitCommit,
  Loader2,
  Package,
  Server,
} from 'lucide-react';
import { useCaptureCodebaseSnapshotMutation } from '../../hooks/useProjectSummaries';
import {
  CodebaseAnalysisPayload,
  CodebaseFileChange,
} from '../../types/project-summary.types';

interface CodebaseAnalysisTabProps {
  analysis: CodebaseAnalysisPayload;
  workspaceId?: string;
}

function FileBadgeRow({ file }: { file: CodebaseFileChange }) {
  const icon =
    file.status === 'created' ? (
      <FilePlus className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
    ) : file.status === 'deleted' ? (
      <FileMinus className="h-3.5 w-3.5 text-rose-500 shrink-0" />
    ) : file.status === 'renamed' ? (
      <FileSignature className="h-3.5 w-3.5 text-amber-500 shrink-0" />
    ) : (
      <FileCode2 className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
    );

  return (
    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200/70 dark:border-slate-800/80 text-xs">
      <div className="flex items-center gap-2 min-w-0">
        {icon}
        <span className="font-mono text-[11px] text-slate-800 dark:text-slate-200 truncate">
          {file.previousPath ? `${file.previousPath} → ${file.path}` : file.path}
        </span>
      </div>
      {(file.additions > 0 || file.deletions > 0) && (
        <span className="shrink-0 text-[10px] font-mono">
          {file.additions > 0 && (
            <span className="text-emerald-600 dark:text-emerald-400 mr-1.5">
              +{file.additions}
            </span>
          )}
          {file.deletions > 0 && (
            <span className="text-rose-600 dark:text-rose-400">
              -{file.deletions}
            </span>
          )}
        </span>
      )}
    </div>
  );
}

export function CodebaseAnalysisTab({
  analysis,
  workspaceId,
}: CodebaseAnalysisTabProps) {
  const captureMutation = useCaptureCodebaseSnapshotMutation();
  const [snapshotFeedback, setSnapshotFeedback] = useState<string | null>(null);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);

  const handleCaptureSnapshot = async () => {
    if (!workspaceId) return;
    setSnapshotFeedback(null);
    setSnapshotError(null);
    try {
      const res = await captureMutation.mutateAsync(workspaceId);
      setSnapshotFeedback(
        `Snapshot captured (${res.fileCount} files indexed at ${new Date(res.capturedAt).toLocaleTimeString()}).`,
      );
    } catch (err: any) {
      setSnapshotError(
        err?.response?.data?.message || 'Unable to capture local codebase snapshot.',
      );
    }
  };

  const { committedSummary, uncommittedChanges } = analysis;
  const totalUncommitted =
    uncommittedChanges.stagedFiles.length +
    uncommittedChanges.unstagedFiles.length +
    uncommittedChanges.untrackedFiles.length;

  return (
    <div className="space-y-4">
      {/* Repository & Mode Header */}
      <div className="rounded-2xl sm:rounded-3xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-white">
            <FolderGit2 className="h-4 w-4 text-indigo-500" />
            <span>
              {analysis.repository.label || 'Local Project Codebase'}
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-500/20">
              {analysis.trackingMode === 'git'
                ? 'Local Git'
                : analysis.trackingMode === 'snapshot'
                  ? 'Local Snapshots'
                  : 'Not Connected'}
            </span>
            {analysis.repository.branch && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono bg-slate-100 dark:bg-[#0e131f] text-slate-700 dark:text-slate-300">
                <GitBranch className="h-3 w-3" />
                {analysis.repository.branch}
              </span>
            )}
          </div>

          {workspaceId && analysis.executed && (
            <button
              type="button"
              disabled={captureMutation.isPending}
              onClick={handleCaptureSnapshot}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0e131f] text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
            >
              {captureMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Camera className="h-3.5 w-3.5 text-indigo-500" />
              )}
              Capture Snapshot Now
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2 text-[11px] text-slate-600 dark:text-slate-300">
          <span className="px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200/80 dark:border-slate-800">
            Period: <strong>{analysis.period.label}</strong> ({analysis.period.timeZone})
          </span>
          {analysis.trackingMode === 'git' && (
            <span className="px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200/80 dark:border-slate-800">
              Commits: <strong>{committedSummary.commitCount}</strong>
            </span>
          )}
          <span className="px-2.5 py-1 rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/20 text-emerald-700 dark:text-emerald-300">
            Created: <strong>{committedSummary.createdFiles.length}</strong>
          </span>
          <span className="px-2.5 py-1 rounded-xl bg-indigo-50/70 dark:bg-indigo-500/10 border border-indigo-200/70 dark:border-indigo-500/20 text-indigo-700 dark:text-indigo-300">
            Modified: <strong>{committedSummary.modifiedFiles.length}</strong>
          </span>
          {committedSummary.deletedFiles.length > 0 && (
            <span className="px-2.5 py-1 rounded-xl bg-rose-50/70 dark:bg-rose-500/10 border border-rose-200/70 dark:border-rose-500/20 text-rose-700 dark:text-rose-300">
              Deleted: <strong>{committedSummary.deletedFiles.length}</strong>
            </span>
          )}
          {committedSummary.renamedFiles.length > 0 && (
            <span className="px-2.5 py-1 rounded-xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200/70 dark:border-amber-500/20 text-amber-700 dark:text-amber-300">
              Renamed: <strong>{committedSummary.renamedFiles.length}</strong>
            </span>
          )}
          {uncommittedChanges.hasChanges && (
            <span className="px-2.5 py-1 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-300/70 dark:border-amber-500/30 text-amber-800 dark:text-amber-200">
              Uncommitted Local: <strong>{totalUncommitted}</strong>
            </span>
          )}
        </div>

        {analysis.warning && (
          <div className="rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 px-3 py-2 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{analysis.warning}</span>
          </div>
        )}

        {snapshotFeedback && (
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{snapshotFeedback}</span>
          </div>
        )}

        {snapshotError && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
            {snapshotError}
          </div>
        )}
      </div>

      {/* Commits List (Git Mode) */}
      {committedSummary.commits.length > 0 && (
        <div className="rounded-2xl sm:rounded-3xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800 p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-white">
            <GitCommit className="h-4 w-4 text-indigo-500" />
            <span>Local Commits ({committedSummary.commits.length})</span>
          </div>
          <div className="space-y-1.5">
            {committedSummary.commits.slice(0, 20).map((c) => (
              <div
                key={c.hash}
                className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0e131f] text-xs"
              >
                <div className="min-w-0 flex items-center gap-2">
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 shrink-0">
                    {c.shortHash}
                  </span>
                  <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                    {c.subject}
                  </span>
                </div>
                <span className="text-[10px] text-slate-400 shrink-0">
                  {c.authorName} • {new Date(c.timestamp).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Changed Files Lists */}
      {(committedSummary.createdFiles.length > 0 ||
        committedSummary.modifiedFiles.length > 0 ||
        committedSummary.deletedFiles.length > 0 ||
        committedSummary.renamedFiles.length > 0) && (
        <div className="rounded-2xl sm:rounded-3xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
          <h4 className="text-xs font-bold text-slate-800 dark:text-white">
            {analysis.trackingMode === 'git'
              ? 'Committed File Changes'
              : 'Detected File Changes'}
          </h4>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
            {[
              ...committedSummary.createdFiles,
              ...committedSummary.modifiedFiles,
              ...committedSummary.renamedFiles,
              ...committedSummary.deletedFiles,
            ]
              .slice(0, 40)
              .map((f, idx) => (
                <FileBadgeRow key={`${f.status}:${f.path}:${idx}`} file={f} />
              ))}
          </div>
        </div>
      )}

      {/* Uncommitted Local Changes */}
      {uncommittedChanges.hasChanges && (
        <div className="rounded-2xl sm:rounded-3xl bg-white dark:bg-[#131722] border border-amber-200/80 dark:border-amber-500/30 p-5 space-y-3">
          <h4 className="text-xs font-bold text-amber-700 dark:text-amber-300">
            Uncommitted Local Changes ({totalUncommitted})
          </h4>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
            {[
              ...uncommittedChanges.stagedFiles,
              ...uncommittedChanges.unstagedFiles,
              ...uncommittedChanges.untrackedFiles,
            ]
              .slice(0, 30)
              .map((f, idx) => (
                <FileBadgeRow key={`local:${f.path}:${idx}`} file={f} />
              ))}
          </div>
        </div>
      )}

      {/* Dependencies & API Hints */}
      {(analysis.dependencyChanges.length > 0 ||
        analysis.apiAndSymbolHints.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {analysis.dependencyChanges.length > 0 && (
            <div className="rounded-2xl sm:rounded-3xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800 p-5 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-white">
                <Package className="h-4 w-4 text-indigo-500" />
                <span>Libraries &amp; Dependencies</span>
              </div>
              <div className="space-y-1.5 text-xs">
                {analysis.dependencyChanges.map((d, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0e131f]"
                  >
                    <span className="font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                      {d.packageName}
                    </span>
                    <span className="text-[10px] text-slate-500">
                      {d.changeType}
                      {d.newVersion ? ` (${d.newVersion})` : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {analysis.apiAndSymbolHints.length > 0 && (
            <div className="rounded-2xl sm:rounded-3xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800 p-5 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-white">
                <Server className="h-4 w-4 text-indigo-500" />
                <span>Detected APIs &amp; Symbols</span>
              </div>
              <div className="space-y-1.5 text-xs">
                {analysis.apiAndSymbolHints.slice(0, 20).map((h, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0e131f]"
                  >
                    <span className="font-mono text-[11px] text-slate-800 dark:text-slate-100 truncate">
                      {h.method ? `${h.method} ` : ''}
                      {h.routeOrSymbol}
                    </span>
                    <span className="text-[10px] text-slate-400 truncate max-w-[160px]">
                      {h.file}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
