import { ReportDataPayload } from '../../reports/interfaces/report-data.interface';
import { AutomationEntity } from '../entities/automation.entity';
import {
  AutomationActionType,
  AutomationExecutionTriggerSource,
  AutomationReportSections,
} from '../interfaces/automation.interface';

export interface DigestTaskItem {
  title: string;
  boardTitle: string | null;
  columnTitle: string | null;
  priority: string;
  assignees: string[];
  dueDate: string | null;
  completedAt: string | null;
  daysOverdue?: number;
}

export interface AutomationEmailRenderInput {
  automation: AutomationEntity;
  report: ReportDataPayload;
  completedTasks: DigestTaskItem[];
  pendingTasks: DigestTaskItem[];
  overdueTasks: DigestTaskItem[];
  triggerSource: AutomationExecutionTriggerSource;
}

function escapeHtml(value: string | null | undefined): string {
  if (!value) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderTaskListRows(tasks: DigestTaskItem[], emptyText: string): string {
  if (tasks.length === 0) {
    return `<p style="margin:6px 0 0;font-size:13px;color:#64748b;">${escapeHtml(emptyText)}</p>`;
  }

  const items = tasks
    .map((t) => {
      const metaParts = [
        t.boardTitle ? escapeHtml(t.boardTitle) : null,
        t.columnTitle ? escapeHtml(t.columnTitle) : null,
        `Priority: ${escapeHtml(t.priority)}`,
        t.assignees.length > 0 ? `Assignees: ${escapeHtml(t.assignees.join(', '))}` : 'Unassigned',
        t.daysOverdue ? `${t.daysOverdue}d overdue` : null,
      ].filter(Boolean);

      return `<li style="padding:8px 10px;border:1px solid #e2e8f0;border-radius:8px;margin-bottom:6px;background:#ffffff;">
        <div style="font-size:13px;font-weight:600;color:#0f172a;">${escapeHtml(t.title)}</div>
        <div style="font-size:11px;color:#64748b;margin-top:2px;">${metaParts.join(' &bull; ')}</div>
      </li>`;
    })
    .join('');

  return `<ul style="list-style:none;padding:0;margin:8px 0 0;">${items}</ul>`;
}

export class AutomationEmailTemplate {
  static buildSubject(input: AutomationEmailRenderInput): string {
    const base =
      input.automation.actionConfig?.emailSubject?.trim() ||
      `${input.automation.name} — ${input.report.workspace.name}`;
    const prefix =
      input.triggerSource === AutomationExecutionTriggerSource.MANUAL
        ? '[Manual Run] '
        : '';
    return `${prefix}${base}`;
  }

  static buildHtml(input: AutomationEmailRenderInput): string {
    const { automation, report, completedTasks, pendingTasks, overdueTasks } = input;
    const sections: AutomationReportSections = automation.actionConfig
      ?.includeSections ?? {
      completedTasks: true,
      pendingTasks: true,
      overdueTasks: true,
      memberProductivity: true,
    };

    const { taskStatistics, productivityAnalytics } = report;
    const isReportMode =
      automation.actionType === AutomationActionType.SEND_PROJECT_REPORT;

    const introBlock = automation.actionConfig?.customBodyIntro?.trim()
      ? `<div style="margin:0 0 16px;padding:12px 14px;background:#eef2ff;border-left:4px solid #6366f1;border-radius:8px;font-size:13px;color:#1e293b;line-height:1.5;">
          ${escapeHtml(automation.actionConfig.customBodyIntro)}
        </div>`
      : '';

    const kpiHtml = isReportMode
      ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:18px;">
          <tr>
            <td width="25%" style="padding:4px;">
              <div style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:10px;padding:10px;text-align:center;">
                <div style="font-size:10px;color:#059669;font-weight:700;text-transform:uppercase;">Completed</div>
                <div style="font-size:20px;font-weight:800;color:#047857;margin-top:2px;">${taskStatistics.completedTasks}</div>
              </div>
            </td>
            <td width="25%" style="padding:4px;">
              <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:10px;text-align:center;">
                <div style="font-size:10px;color:#2563eb;font-weight:700;text-transform:uppercase;">In Progress</div>
                <div style="font-size:20px;font-weight:800;color:#1d4ed8;margin-top:2px;">${taskStatistics.inProgressTasks}</div>
              </div>
            </td>
            <td width="25%" style="padding:4px;">
              <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:10px;text-align:center;">
                <div style="font-size:10px;color:#d97706;font-weight:700;text-transform:uppercase;">Pending</div>
                <div style="font-size:20px;font-weight:800;color:#b45309;margin-top:2px;">${taskStatistics.pendingTasks}</div>
              </div>
            </td>
            <td width="25%" style="padding:4px;">
              <div style="background:#fff1f2;border:1px solid #fecdd3;border-radius:10px;padding:10px;text-align:center;">
                <div style="font-size:10px;color:#e11d48;font-weight:700;text-transform:uppercase;">Overdue</div>
                <div style="font-size:20px;font-weight:800;color:#be123c;margin-top:2px;">${taskStatistics.overdueTasks}</div>
              </div>
            </td>
          </tr>
        </table>
        <p style="margin:0 0 18px;font-size:13px;color:#334155;">
          Completion rate for period: <strong>${productivityAnalytics.completionPercentage}%</strong>
          (${productivityAnalytics.createdInPeriod} created, ${productivityAnalytics.completedInPeriod} completed).
        </p>`
      : '';

    const completedSection = sections.completedTasks
      ? `<div style="margin-bottom:18px;padding:14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">
          <h3 style="margin:0;font-size:13px;font-weight:700;color:#047857;text-transform:uppercase;letter-spacing:0.04em;">
            Completed Tasks (${completedTasks.length})
          </h3>
          ${renderTaskListRows(completedTasks, 'No tasks completed in this period.')}
        </div>`
      : '';

    const pendingSection = sections.pendingTasks
      ? `<div style="margin-bottom:18px;padding:14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">
          <h3 style="margin:0;font-size:13px;font-weight:700;color:#1e293b;text-transform:uppercase;letter-spacing:0.04em;">
            Pending &amp; Open Tasks (${pendingTasks.length})
          </h3>
          ${renderTaskListRows(pendingTasks, 'No open or pending tasks.')}
        </div>`
      : '';

    const overdueSection = sections.overdueTasks
      ? `<div style="margin-bottom:18px;padding:14px;background:#fff1f2;border:1px solid #fecdd3;border-radius:12px;">
          <h3 style="margin:0;font-size:13px;font-weight:700;color:#be123c;text-transform:uppercase;letter-spacing:0.04em;">
            Overdue Tasks (${overdueTasks.length})
          </h3>
          ${renderTaskListRows(overdueTasks, 'No overdue tasks.')}
        </div>`
      : '';

    const memberRows = (taskStatistics.memberTaskCounts || [])
      .map(
        (m) => `<tr>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#0f172a;font-weight:600;">${escapeHtml(m.name)}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#475569;text-align:center;">${m.assignedCount}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#059669;font-weight:600;text-align:center;">${m.completedCount}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#d97706;text-align:center;">${m.pendingCount + m.inProgressCount}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#e11d48;text-align:center;">${m.overdueCount}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#4338ca;font-weight:700;text-align:right;">${m.completionRate}%</td>
        </tr>`,
      )
      .join('');

    const memberSection =
      sections.memberProductivity && memberRows
        ? `<div style="margin-bottom:18px;">
            <h3 style="margin:0 0 8px;font-size:13px;font-weight:700;color:#0f172a;text-transform:uppercase;letter-spacing:0.04em;">
              Member-Wise Productivity
            </h3>
            <table width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e2e8f0;border-radius:10px;border-collapse:collapse;">
              <thead>
                <tr style="background:#f1f5f9;">
                  <th style="padding:8px 10px;text-align:left;font-size:11px;color:#475569;">Member</th>
                  <th style="padding:8px 10px;text-align:center;font-size:11px;color:#475569;">Assigned</th>
                  <th style="padding:8px 10px;text-align:center;font-size:11px;color:#475569;">Completed</th>
                  <th style="padding:8px 10px;text-align:center;font-size:11px;color:#475569;">Open</th>
                  <th style="padding:8px 10px;text-align:center;font-size:11px;color:#475569;">Overdue</th>
                  <th style="padding:8px 10px;text-align:right;font-size:11px;color:#475569;">Rate</th>
                </tr>
              </thead>
              <tbody>${memberRows}</tbody>
            </table>
          </div>`
        : '';

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(automation.name)}</title>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="660" cellspacing="0" cellpadding="0" style="max-width:660px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
          <tr>
            <td style="background:linear-gradient(135deg,#4f46e5,#7c3aed);padding:24px 28px;color:#ffffff;">
              <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.1em;opacity:0.85;font-weight:700;">
                KanbanSync Automation &bull; ${escapeHtml(report.workspace.name)}
              </div>
              <h1 style="margin:6px 0 4px;font-size:20px;font-weight:800;color:#ffffff;">
                ${escapeHtml(automation.name)}
              </h1>
              <div style="font-size:12px;opacity:0.9;">
                Period: ${escapeHtml(report.period.label)} (${escapeHtml(automation.timezone)})
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:22px 28px;">
              ${introBlock}
              ${kpiHtml}
              ${completedSection}
              ${pendingSection}
              ${overdueSection}
              ${memberSection}
              <p style="margin:18px 0 0;font-size:11px;color:#94a3b8;border-top:1px solid #e2e8f0;padding-top:12px;">
                Automated delivery generated by KanbanSync AI Automation Builder.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
  }

  static buildPlainText(input: AutomationEmailRenderInput): string {
    const { automation, report, completedTasks, pendingTasks, overdueTasks } = input;
    const sections = automation.actionConfig?.includeSections ?? {
      completedTasks: true,
      pendingTasks: true,
      overdueTasks: true,
      memberProductivity: true,
    };

    const lines: string[] = [
      `${automation.name} — ${report.workspace.name}`,
      `Period: ${report.period.label} (${automation.timezone})`,
      '',
    ];

    if (automation.actionConfig?.customBodyIntro) {
      lines.push(automation.actionConfig.customBodyIntro, '');
    }

    if (sections.completedTasks) {
      lines.push(`Completed Tasks (${completedTasks.length}):`);
      completedTasks.forEach((t) => lines.push(`- ${t.title} [${t.priority}]`));
      lines.push('');
    }
    if (sections.pendingTasks) {
      lines.push(`Pending / Open Tasks (${pendingTasks.length}):`);
      pendingTasks.forEach((t) => lines.push(`- ${t.title} (${t.columnTitle || 'Open'})`));
      lines.push('');
    }
    if (sections.overdueTasks) {
      lines.push(`Overdue Tasks (${overdueTasks.length}):`);
      overdueTasks.forEach((t) =>
        lines.push(`- ${t.title} (${t.daysOverdue || 1}d overdue)`),
      );
      lines.push('');
    }
    if (sections.memberProductivity) {
      lines.push('Member-Wise Productivity:');
      report.taskStatistics.memberTaskCounts.forEach((m) =>
        lines.push(
          `- ${m.name}: assigned=${m.assignedCount}, completed=${m.completedCount}, overdue=${m.overdueCount}, rate=${m.completionRate}%`,
        ),
      );
    }

    return lines.join('\n');
  }
}
