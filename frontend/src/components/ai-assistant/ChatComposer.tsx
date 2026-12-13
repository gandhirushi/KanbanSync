'use client';

import React, { useRef, useState } from 'react';
import { Code2, Send, Square, X } from 'lucide-react';

interface ChatComposerProps {
  value: string;
  onChange: (val: string) => void;
  onSend: (overrideText?: string) => void;
  onStop: () => void;
  isStreaming: boolean;
  disabled?: boolean;
  workspaceName?: string | null;
}

export function ChatComposer({
  value,
  onChange,
  onSend,
  onStop,
  isStreaming,
  disabled,
  workspaceName,
}: ChatComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [showScriptBuilder, setShowScriptBuilder] = useState(false);
  const [scriptText, setScriptText] = useState('');
  const [scriptDesc, setScriptDesc] = useState('');
  const [expectedOutput, setExpectedOutput] = useState('');

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming && value.trim() && !disabled) {
        onSend();
      }
    }
  };

  const handleSendScriptAutomation = () => {
    if (!scriptText.trim() || !scriptDesc.trim() || isStreaming) return;
    const composed = [
      'I want to create an automation from this script and description:',
      '',
      `Description: ${scriptDesc.trim()}`,
      expectedOutput.trim()
        ? `Expected Output / Action: ${expectedOutput.trim()}`
        : null,
      '',
      'Script:',
      '```',
      scriptText.trim(),
      '```',
    ]
      .filter((line) => line !== null)
      .join('\n');

    setShowScriptBuilder(false);
    setScriptText('');
    setScriptDesc('');
    setExpectedOutput('');
    onSend(composed);
  };

  return (
    <div className="p-3 sm:p-4 border-t border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0e131f]">
      <div className="max-w-4xl mx-auto space-y-2">
        {showScriptBuilder && (
          <div className="rounded-2xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/40 dark:bg-[#131722] p-3.5 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-bold text-indigo-700 dark:text-indigo-300">
                <Code2 className="h-3.5 w-3.5" />
                <span>Option B: Script + Brief Description Automation</span>
              </div>
              <button
                type="button"
                onClick={() => setShowScriptBuilder(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <textarea
              rows={3}
              value={scriptText}
              onChange={(e) => setScriptText(e.target.value)}
              placeholder="Paste automation script or logic (analyzed safely—never executed directly)..."
              className="w-full rounded-xl bg-white dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 px-3 py-2 font-mono text-[11px] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={scriptDesc}
                onChange={(e) => setScriptDesc(e.target.value)}
                placeholder="Brief description (e.g., Execute daily and email report)"
                className="rounded-xl bg-white dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                value={expectedOutput}
                onChange={(e) => setExpectedOutput(e.target.value)}
                placeholder="Expected output/action (optional)"
                className="rounded-xl bg-white dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={!scriptText.trim() || !scriptDesc.trim() || isStreaming}
                onClick={handleSendScriptAutomation}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold disabled:opacity-40"
              >
                <Send className="h-3 w-3" />
                Analyze &amp; Build Automation
              </button>
            </div>
          </div>
        )}

        <div className="flex items-end gap-2 rounded-2xl bg-[#f8f9fb] dark:bg-[#131722] border border-slate-200/90 dark:border-slate-800 px-3.5 py-2.5 focus-within:ring-2 focus-within:ring-indigo-500/25 focus-within:border-indigo-500/50 transition-all">
          <button
            type="button"
            onClick={() => setShowScriptBuilder((prev) => !prev)}
            className={`p-2 rounded-xl border text-xs font-semibold shrink-0 transition-colors ${
              showScriptBuilder
                ? 'bg-indigo-600 border-indigo-600 text-white'
                : 'bg-white dark:bg-[#0e131f] border-slate-200 dark:border-slate-800 text-slate-500 hover:text-indigo-600 dark:text-slate-400'
            }`}
            title="Create automation from script + description"
          >
            <Code2 className="h-4 w-4" />
          </button>

          <textarea
            ref={textareaRef}
            rows={1}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={disabled}
            placeholder={
              workspaceName
                ? `Ask about ${workspaceName}, create an automation, search the web, or manage tasks...`
                : 'Ask anything, search the web, or select a workspace to build automations...'
            }
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 resize-none focus:outline-none max-h-36 py-1"
            style={{ minHeight: '28px' }}
          />

          {isStreaming ? (
            <button
              type="button"
              onClick={onStop}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold shrink-0 transition-colors"
              title="Stop generating"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onSend()}
              disabled={!value.trim() || disabled}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-semibold shadow-xs disabled:opacity-40 shrink-0 transition-all"
              title="Send message"
            >
              <Send className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Send</span>
            </button>
          )}
        </div>
        <p className="text-[10px] text-slate-400 mt-1.5 text-center">
          Enter to send • Shift+Enter for newline • Click the {'</>'} button for Script + Description automations • Actions require your confirmation
        </p>
      </div>
    </div>
  );
}
