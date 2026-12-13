'use client';

import React from 'react';
import { ProjectSummaryForm } from '../../../../components/project-summary/ProjectSummaryForm';

export default function NewProjectSummaryPage() {
  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto">
      <ProjectSummaryForm mode="create" />
    </div>
  );
}
