'use client';

import React, { Suspense } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { useProjectSummaryDetailQuery } from '../../../../../hooks/useProjectSummaries';
import { ProjectSummaryForm } from '../../../../../components/project-summary/ProjectSummaryForm';

function EditProjectSummaryContent() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const returnTo = searchParams.get('returnTo');
  const summaryId = params?.id || null;
  const { data, isLoading, isError, error } = useProjectSummaryDetailQuery(
    summaryId,
  );

  if (isLoading) {
    return (
      <div className="p-8 flex items-center justify-center gap-2 text-xs text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
        Loading summary configuration...
      </div>
    );
  }

  if (isError || !data?.summary) {
    return (
      <div className="p-8 max-w-3xl mx-auto space-y-4">
        <Link
          href="/project-summary"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Project Summary
        </Link>
        <div className="rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 p-4 text-xs text-rose-700 dark:text-rose-300">
          {(error as any)?.response?.data?.message ||
            'Unable to load summary for editing.'}
        </div>
      </div>
    );
  }

  if (!data.summary.canEdit) {
    return (
      <div className="p-8 max-w-3xl mx-auto space-y-4">
        <Link
          href={`/project-summary/${data.summary.id}`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Summary
        </Link>
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 p-4 text-xs text-amber-800 dark:text-amber-200">
          You do not have permission to edit this project summary. Only the creator or a workspace Admin/Owner can edit it.
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto">
      <ProjectSummaryForm
        key={`${data.summary.id}-${data.summary.updatedAt}`}
        mode="edit"
        initialSummary={data.summary}
        returnTo={returnTo}
      />
    </div>
  );
}

export default function EditProjectSummaryPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
          Loading summary configuration...
        </div>
      }
    >
      <EditProjectSummaryContent />
    </Suspense>
  );
}
