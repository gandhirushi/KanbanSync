import { ReportDataPayload } from '../../reports/interfaces/report-data.interface';

function escapeHtml(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildReportEmailHtml(
  report: ReportDataPayload,
  senderName: string,
  customMessage?: string,
): string {
  const { workspace, period, taskStatistics, productivityAnalytics } = report;

  const totalTasks = Number(taskStatistics?.totalTasks) || 0;
  const completedTasks = Number(taskStatistics?.completedTasks) || 0;
  const pendingTasks = Number(taskStatistics?.pendingTasks) || 0;
  const inProgressTasks = Number(taskStatistics?.inProgressTasks) || 0;
  const overdueTasks = Number(taskStatistics?.overdueTasks) || 0;
  const createdInPeriod = Number(productivityAnalytics?.createdInPeriod ?? taskStatistics?.newlyCreatedTasks) || 0;
  const completedInPeriod = Number(productivityAnalytics?.completedInPeriod ?? completedTasks) || 0;
  const completedOnTime = Number(productivityAnalytics?.completedOnTimeTasks) || 0;
  const completedLate = Number(productivityAnalytics?.completedLateTasks) || 0;

  const rawPct = productivityAnalytics?.completionPercentage;
  const completionPct =
    totalTasks > 0
      ? Number.isFinite(rawPct)
        ? Math.min(100, Math.max(0, rawPct))
        : Math.round((completedTasks / totalTasks) * 100)
      : 0;

  const memberRows = (taskStatistics?.memberTaskCounts ?? [])
    .map((m) => {
      const assigned = Number(m.assignedCount) || 0;
      const completed = Number(m.completedCount) || 0;
      const pending = Number(m.pendingCount) || 0;
      const inProgress = Number(m.inProgressCount) || 0;
      const completionRate =
        assigned > 0
          ? Number.isFinite(m.completionRate)
            ? m.completionRate
            : Math.round((completed / assigned) * 100)
          : 0;

      return `
      <tr>
        <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#0f172a;font-weight:600;">${escapeHtml(m.name)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#475569;text-align:center;">${assigned}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#10b981;font-weight:600;text-align:center;">${completed}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#d97706;text-align:center;">${pending}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#3b82f6;text-align:center;">${inProgress}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#4338ca;font-weight:700;text-align:right;">${completionRate}%</td>
      </tr>`;
    })
    .join('');

  const customMessageBlock = customMessage?.trim()
    ? `
      <div style="margin:20px 0;padding:14px 16px;background:#eef2ff;border-left:4px solid #6366f1;border-radius:8px;">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:#4f46e5;font-weight:700;margin-bottom:4px;">
          Note from ${escapeHtml(senderName)}
        </div>
        <div style="font-size:14px;color:#1e293b;line-height:1.5;white-space:pre-wrap;">${escapeHtml(customMessage)}</div>
      </div>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(workspace.name)} - ${escapeHtml(period.type)} Report</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="680" cellspacing="0" cellpadding="0" style="max-width:680px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
          <!-- Header -->
          <tr>
            <td style="background:linear-gradient(135deg,#4f46e5,#7c3aed);padding:28px 32px;color:#ffffff;">
              <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.1em;opacity:0.85;font-weight:700;">
                KanbanSync Analytics Report
              </div>
              <h1 style="margin:6px 0 4px;font-size:22px;font-weight:800;color:#ffffff;">
                ${escapeHtml(workspace.name)} — ${escapeHtml(period.type)} Report
              </h1>
              <div style="font-size:13px;opacity:0.9;">
                Period: ${escapeHtml(period.label)} (${escapeHtml(period.timeZone)}) &bull; Generated: ${new Date(report.generatedAt).toUTCString()}
              </div>
            </td>
          </tr>

          <!-- Content -->
          <tr>
            <td style="padding:24px 32px;">
              ${customMessageBlock}

              <!-- 1. Task Statistics -->
              <h2 style="margin:12px 0 12px;font-size:15px;font-weight:700;color:#0f172a;text-transform:uppercase;letter-spacing:0.04em;">
                Task Statistics
              </h2>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td width="20%" style="padding:4px;">
                    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px;text-align:center;">
                      <div style="font-size:10px;color:#64748b;font-weight:700;text-transform:uppercase;">Total</div>
                      <div style="font-size:20px;font-weight:800;color:#0f172a;margin-top:4px;">${totalTasks}</div>
                    </div>
                  </td>
                  <td width="20%" style="padding:4px;">
                    <div style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:10px;padding:12px;text-align:center;">
                      <div style="font-size:10px;color:#059669;font-weight:700;text-transform:uppercase;">Completed</div>
                      <div style="font-size:20px;font-weight:800;color:#047857;margin-top:4px;">${completedTasks}</div>
                    </div>
                  </td>
                  <td width="20%" style="padding:4px;">
                    <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:12px;text-align:center;">
                      <div style="font-size:10px;color:#d97706;font-weight:700;text-transform:uppercase;">Pending</div>
                      <div style="font-size:20px;font-weight:800;color:#b45309;margin-top:4px;">${pendingTasks}</div>
                    </div>
                  </td>
                  <td width="20%" style="padding:4px;">
                    <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:12px;text-align:center;">
                      <div style="font-size:10px;color:#2563eb;font-weight:700;text-transform:uppercase;">In Progress</div>
                      <div style="font-size:20px;font-weight:800;color:#1d4ed8;margin-top:4px;">${inProgressTasks}</div>
                    </div>
                  </td>
                  <td width="20%" style="padding:4px;">
                    <div style="background:#eef2ff;border:1px solid #c7d2fe;border-radius:10px;padding:12px;text-align:center;">
                      <div style="font-size:10px;color:#4f46e5;font-weight:700;text-transform:uppercase;">Completion</div>
                      <div style="font-size:20px;font-weight:800;color:#4338ca;margin-top:4px;">${completionPct}%</div>
                    </div>
                  </td>
                </tr>
              </table>

              <!-- 2. Member-Wise Productivity -->
              <h2 style="margin:24px 0 12px;font-size:15px;font-weight:700;color:#0f172a;text-transform:uppercase;letter-spacing:0.04em;">
                Member-Wise Productivity
              </h2>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e2e8f0;border-radius:10px;border-collapse:collapse;overflow:hidden;">
                <thead>
                  <tr style="background:#f1f5f9;">
                    <th style="padding:10px 12px;font-size:11px;text-transform:uppercase;color:#475569;text-align:left;">Member Name</th>
                    <th style="padding:10px 12px;font-size:11px;text-transform:uppercase;color:#475569;text-align:center;">Total Assigned</th>
                    <th style="padding:10px 12px;font-size:11px;text-transform:uppercase;color:#475569;text-align:center;">Completed</th>
                    <th style="padding:10px 12px;font-size:11px;text-transform:uppercase;color:#475569;text-align:center;">Pending</th>
                    <th style="padding:10px 12px;font-size:11px;text-transform:uppercase;color:#475569;text-align:center;">In Progress</th>
                    <th style="padding:10px 12px;font-size:11px;text-transform:uppercase;color:#475569;text-align:right;">Completion %</th>
                  </tr>
                </thead>
                <tbody>
                  ${memberRows || '<tr><td colspan="6" style="padding:14px;text-align:center;color:#64748b;font-size:13px;">No workspace members found.</td></tr>'}
                </tbody>
              </table>

              <!-- 3. Brief Productivity Summary -->
              <h2 style="margin:24px 0 12px;font-size:15px;font-weight:700;color:#0f172a;text-transform:uppercase;letter-spacing:0.04em;">
                Brief Productivity Summary
              </h2>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td width="20%" style="padding:4px;">
                    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px;text-align:center;">
                      <div style="font-size:10px;color:#64748b;font-weight:700;text-transform:uppercase;">Created</div>
                      <div style="font-size:18px;font-weight:800;color:#4338ca;margin-top:4px;">${createdInPeriod}</div>
                    </div>
                  </td>
                  <td width="20%" style="padding:4px;">
                    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px;text-align:center;">
                      <div style="font-size:10px;color:#64748b;font-weight:700;text-transform:uppercase;">Completed</div>
                      <div style="font-size:18px;font-weight:800;color:#059669;margin-top:4px;">${completedInPeriod}</div>
                    </div>
                  </td>
                  <td width="20%" style="padding:4px;">
                    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px;text-align:center;">
                      <div style="font-size:10px;color:#64748b;font-weight:700;text-transform:uppercase;">On Time</div>
                      <div style="font-size:18px;font-weight:800;color:#0d9488;margin-top:4px;">${completedOnTime}</div>
                    </div>
                  </td>
                  <td width="20%" style="padding:4px;">
                    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px;text-align:center;">
                      <div style="font-size:10px;color:#64748b;font-weight:700;text-transform:uppercase;">Late</div>
                      <div style="font-size:18px;font-weight:800;color:#d97706;margin-top:4px;">${completedLate}</div>
                    </div>
                  </td>
                  <td width="20%" style="padding:4px;">
                    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px;text-align:center;">
                      <div style="font-size:10px;color:#64748b;font-weight:700;text-transform:uppercase;">Overdue</div>
                      <div style="font-size:18px;font-weight:800;color:#e11d48;margin-top:4px;">${overdueTasks}</div>
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background:#f8fafc;padding:18px 32px;border-top:1px solid #e2e8f0;text-align:center;font-size:12px;color:#64748b;">
              Shared by ${escapeHtml(senderName)} via <strong>KanbanSync</strong>. A PDF report is attached for offline viewing.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
