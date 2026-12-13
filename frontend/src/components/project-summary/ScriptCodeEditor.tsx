'use client';

import React, { useMemo } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { autocompletion, CompletionContext } from '@codemirror/autocomplete';
import { oneDark } from '@codemirror/theme-one-dark';
import { useTheme } from '../../providers/ThemeProvider';
import { ScriptLanguage } from '../../types/project-summary.types';

interface ScriptCodeEditorProps {
  value: string;
  onChange: (nextValue: string) => void;
  language: ScriptLanguage;
  height?: string;
  placeholder?: string;
}

const KANBAN_COMPLETIONS = [
  { label: 'input.counts', type: 'property', detail: 'Workspace/board numeric metrics' },
  { label: 'input.counts.totalTasks', type: 'property', detail: 'Total tasks count' },
  { label: 'input.counts.completedTasks', type: 'property', detail: 'Completed tasks count' },
  { label: 'input.counts.pendingTasks', type: 'property', detail: 'Pending tasks count' },
  { label: 'input.counts.overdueTasks', type: 'property', detail: 'Overdue tasks count' },
  { label: 'input.counts.completionPercentage', type: 'property', detail: 'Completion %' },
  { label: 'input.completedTasks', type: 'property', detail: 'Array of completed tasks' },
  { label: 'input.pendingTasks', type: 'property', detail: 'Array of pending tasks' },
  { label: 'input.overdueTasks', type: 'property', detail: 'Array of overdue tasks' },
  { label: 'input.memberProductivity', type: 'property', detail: 'Per-member metrics array' },
  { label: 'input.teamActivity', type: 'property', detail: 'Activity counts and recent events' },
  { label: 'helpers.round(value, decimals)', type: 'function', detail: 'Round numeric value' },
  { label: 'helpers.sum(numbers)', type: 'function', detail: 'Sum numeric array' },
  { label: 'helpers.avg(numbers)', type: 'function', detail: 'Average numeric array' },
  { label: 'helpers.fetchJson(url)', type: 'function', detail: 'SSRF-guarded HTTPS GET JSON' },
  { label: '@allow-domains:', type: 'keyword', detail: 'Optional comment directive for dynamic external URLs' },
];

function kanbanContextCompletion(context: CompletionContext) {
  const word = context.matchBefore(/[@\w.]+/);
  if (!word || (word.from === word.to && !context.explicit)) return null;
  return {
    from: word.from,
    options: KANBAN_COMPLETIONS,
  };
}

export function ScriptCodeEditor({
  value,
  onChange,
  language,
  height = '260px',
  placeholder,
}: ScriptCodeEditorProps) {
  const { theme } = useTheme();

  const extensions = useMemo(() => {
    if (language === 'python') {
      return [python(), autocompletion({ override: [kanbanContextCompletion] })];
    }
    return [
      javascript({ typescript: language === 'typescript' }),
      autocompletion({ override: [kanbanContextCompletion] }),
    ];
  }, [language]);

  return (
    <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 shadow-2xs text-xs">
      <CodeMirror
        value={value}
        height={height}
        theme={theme === 'dark' ? oneDark : 'light'}
        extensions={extensions}
        onChange={onChange}
        placeholder={placeholder}
        basicSetup={{
          lineNumbers: true,
          highlightActiveLineGutter: true,
          foldGutter: true,
          autocompletion: true,
          indentOnInput: true,
          tabSize: 2,
        }}
      />
    </div>
  );
}
