'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  Mail,
  Plus,
  Send,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { ReportDataPayload } from '../../types/reports.types';
import { ReportQueryParams, useShareReportMutation } from '../../hooks/useReports';

interface ShareReportModalProps {
  isOpen: boolean;
  workspaceId: string;
  report: ReportDataPayload;
  queryParams: ReportQueryParams;
  onClose: () => void;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ShareReportModal({
  isOpen,
  workspaceId,
  report,
  queryParams,
  onClose,
}: ShareReportModalProps) {
  const defaultSubject = `${report.workspace.name} — ${report.period.type} Report (${report.period.label})`;

  const [emailInput, setEmailInput] = useState('');
  const [recipients, setRecipients] = useState<string[]>([]);
  const [subject, setSubject] = useState(defaultSubject);
  const [customMessage, setCustomMessage] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const shareMutation = useShareReportMutation(workspaceId);

  useEffect(() => {
    if (isOpen) {
      setSubject(
        `${report.workspace.name} — ${report.period.type} Report (${report.period.label})`,
      );
      setValidationError(null);
      setSuccessMessage(null);
      setShowPreview(false);
    }
  }, [isOpen, report.workspace.name, report.period.type, report.period.label]);

  if (!isOpen) return null;

  const addEmails = (raw: string) => {
    setValidationError(null);
    const candidates = raw
      .split(/[\s,;]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    if (candidates.length === 0) return;

    const next = [...recipients];
    for (const candidate of candidates) {
      if (!EMAIL_REGEX.test(candidate)) {
        setValidationError(`Invalid email address: "${candidate}"`);
        return;
      }
      if (next.includes(candidate)) {
        setValidationError(`Duplicate email address: "${candidate}" is already added.`);
        return;
      }
      if (next.length >= 25) {
        setValidationError('Maximum 25 recipients allowed per share.');
        return;
      }
      next.push(candidate);
    }

    setRecipients(next);
    setEmailInput('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      if (emailInput.trim()) {
        addEmails(emailInput);
      }
    } else if (e.key === 'Backspace' && !emailInput && recipients.length > 0) {
      setRecipients(recipients.slice(0, -1));
    }
  };

  const removeRecipient = (email: string) => {
    setRecipients((prev) => prev.filter((r) => r !== email));
    setValidationError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    setSuccessMessage(null);

    let finalRecipients = [...recipients];
    if (emailInput.trim()) {
      const candidate = emailInput.trim().toLowerCase();
      if (!EMAIL_REGEX.test(candidate)) {
        setValidationError(`Invalid email address: "${candidate}"`);
        return;
      }
      if (finalRecipients.includes(candidate)) {
        setValidationError(`Duplicate email address: "${candidate}" is already added.`);
        return;
      }
      finalRecipients.push(candidate);
      setRecipients(finalRecipients);
      setEmailInput('');
    }

    if (finalRecipients.length === 0) {
      setValidationError('Please add at least one recipient email address.');
      return;
    }

    if (subject.trim().length < 3) {
      setValidationError('Subject must be at least 3 characters.');
      return;
    }

    try {
      const res = await shareMutation.mutateAsync({
        period: queryParams.period,
        boardId: queryParams.boardId,
        referenceDate: queryParams.referenceDate,
        startDate: queryParams.startDate,
        endDate: queryParams.endDate,
        recipients: finalRecipients,
        subject: subject.trim(),
        customMessage: customMessage.trim() || undefined,
      });
      setSuccessMessage(res.message);
      setRecipients([]);
      setCustomMessage('');
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        'Failed to share report via email. Please try again.';
      setValidationError(Array.isArray(msg) ? msg.join(', ') : msg);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-report-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-3xl bg-white dark:bg-[#131722] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
              <Mail className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2
                id="share-report-title"
                className="text-base font-bold text-slate-900 dark:text-white"
              >
                Share Report via Email
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {report.workspace.name} &bull; {report.period.label}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Modal Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4 custom-scrollbar">
          {/* Status Alerts */}
          {validationError && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-xs text-rose-700 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{validationError}</span>
            </div>
          )}

          {successMessage && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-xs text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{successMessage}</span>
            </div>
          )}

          {/* Recipients Input */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Recipients <span className="text-rose-500">*</span>
            </label>
            <div className="flex gap-2">
              <input
                type="email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Enter email address and press Enter..."
                className="flex-1 rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
              <button
                type="button"
                onClick={() => addEmails(emailInput)}
                disabled={!emailInput.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-50 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>

            {recipients.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {recipients.map((email) => (
                  <span
                    key={email}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200/80 dark:border-indigo-500/20 text-xs font-medium text-indigo-700 dark:text-indigo-300"
                  >
                    <span>{email}</span>
                    <button
                      type="button"
                      onClick={() => removeRecipient(email)}
                      className="text-indigo-400 hover:text-indigo-700 dark:hover:text-white"
                      aria-label={`Remove ${email}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <p className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
              Recipients are sent individually so email addresses are never exposed to others.
            </p>
          </div>

          {/* Subject Field */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Subject <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              maxLength={180}
              required
              className="w-full rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>

          {/* Optional Custom Message */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Custom Message <span className="text-slate-400 font-normal">(optional)</span>
            </label>
            <textarea
              rows={3}
              value={customMessage}
              onChange={(e) => setCustomMessage(e.target.value)}
              maxLength={1500}
              placeholder="Add context or highlights for your team..."
              className="w-full rounded-xl bg-slate-50 dark:bg-[#0e131f] border border-slate-200 dark:border-slate-800 px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 resize-none"
            />
          </div>

          {/* Preview Toggle & Section */}
          <div>
            <button
              type="button"
              onClick={() => setShowPreview((p) => !p)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              {showPreview ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {showPreview ? 'Hide Report Preview' : 'Preview Report Before Sending'}
            </button>

            {showPreview && (
              <div className="mt-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e131f] p-4 space-y-3 text-xs">
                <div className="border-b border-slate-200 dark:border-slate-800 pb-2.5">
                  <div className="text-[11px] uppercase tracking-wider font-bold text-indigo-600 dark:text-indigo-400">
                    Email Preview (with PDF Attachment)
                  </div>
                  <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                    {subject || defaultSubject}
                  </div>
                </div>

                {customMessage.trim() && (
                  <div className="p-2.5 rounded-lg bg-indigo-50/70 dark:bg-indigo-500/10 border-l-2 border-indigo-500 text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                    {customMessage}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
                  <div className="p-2 rounded-lg bg-white dark:bg-[#131722] border border-slate-200/70 dark:border-slate-800">
                    <div className="text-[10px] text-slate-400">Total Tasks</div>
                    <div className="font-bold text-slate-900 dark:text-white">{report.taskStatistics.totalTasks}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-white dark:bg-[#131722] border border-slate-200/70 dark:border-slate-800">
                    <div className="text-[10px] text-slate-400">Completed</div>
                    <div className="font-bold text-emerald-600">{report.taskStatistics.completedTasks}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-white dark:bg-[#131722] border border-slate-200/70 dark:border-slate-800">
                    <div className="text-[10px] text-slate-400">Pending</div>
                    <div className="font-bold text-amber-600">
                      {report.taskStatistics.pendingTasks}
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-white dark:bg-[#131722] border border-slate-200/70 dark:border-slate-800">
                    <div className="text-[10px] text-slate-400">In Progress</div>
                    <div className="font-bold text-blue-600">{report.taskStatistics.inProgressTasks}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-white dark:bg-[#131722] border border-slate-200/70 dark:border-slate-800 col-span-2 sm:col-span-1">
                    <div className="text-[10px] text-slate-400">Completion</div>
                    <div className="font-bold text-indigo-600">{report.productivityAnalytics.completionPercentage}%</div>
                  </div>
                </div>

                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Includes Task Statistics, Member-Wise Productivity ({report.taskStatistics.memberTaskCounts.length} member{report.taskStatistics.memberTaskCounts.length !== 1 ? 's' : ''}), and Brief Productivity Summary in both the email and attached PDF.
                </div>
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={shareMutation.isPending}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-sm disabled:opacity-60 transition-colors"
            >
              {shareMutation.isPending ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Sending...
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  Send Report
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
