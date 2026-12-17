import { WorkspaceRole } from '../../shared/enums/workspace-role.enum';

export interface WorkspaceInvitationEmailParams {
  inviterName: string;
  recipientName?: string | null;
  invitedEmail: string;
  workspaceName: string;
  role: WorkspaceRole;
  acceptUrl: string;
  personalMessage?: string | null;
  expiresInDays?: number;
}

function escapeHtml(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatRoleLabel(role: WorkspaceRole): string {
  switch (role) {
    case WorkspaceRole.ADMIN:
      return 'Admin';
    case WorkspaceRole.VIEWER:
      return 'Viewer';
    case WorkspaceRole.OWNER:
      return 'Owner';
    case WorkspaceRole.MEMBER:
    default:
      return 'Member';
  }
}

function resolveGreetingTarget(
  recipientName: string | null | undefined,
  invitedEmail: string,
): string {
  const cleanedName = recipientName?.trim();
  if (cleanedName) return cleanedName;

  const localPart = invitedEmail.split('@')[0]?.trim();
  if (!localPart) return 'there';

  return localPart
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function buildWorkspaceInvitationSubject(
  inviterName: string,
  workspaceName: string,
): string {
  return `${inviterName} invited you to join ${workspaceName}`;
}

export function buildWorkspaceInvitationEmailHtml(
  params: WorkspaceInvitationEmailParams,
): string {
  const expiresInDays = params.expiresInDays ?? 7;
  const roleLabel = formatRoleLabel(params.role);
  const greetingName = resolveGreetingTarget(
    params.recipientName,
    params.invitedEmail,
  );
  const safeInviter = escapeHtml(params.inviterName);
  const safeWorkspace = escapeHtml(params.workspaceName);
  const safeGreeting = escapeHtml(greetingName);
  const safeRole = escapeHtml(roleLabel);
  const safeAcceptUrl = escapeHtml(params.acceptUrl);

  const personalMessageBlock = params.personalMessage?.trim()
    ? `
      <div style="margin:20px 0;padding:14px 16px;background:#eef2ff;border-left:4px solid #6366f1;border-radius:8px;">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:#4f46e5;font-weight:700;margin-bottom:6px;">
          Personal message from ${safeInviter}
        </div>
        <div style="font-size:14px;color:#1e293b;line-height:1.55;white-space:pre-wrap;">${escapeHtml(params.personalMessage.trim())}</div>
      </div>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeInviter} invited you to join ${safeWorkspace}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 4px 20px rgba(15,23,42,0.06);">
          <!-- Header -->
          <tr>
            <td style="background:linear-gradient(135deg,#4f46e5,#7c3aed);padding:28px 32px;color:#ffffff;">
              <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.1em;opacity:0.85;font-weight:700;">
                KanbanSync Workspace Invitation
              </div>
              <h1 style="margin:8px 0 0;font-size:22px;font-weight:800;line-height:1.3;color:#ffffff;">
                You&apos;re invited to join ${safeWorkspace}
              </h1>
            </td>
          </tr>

          <!-- Content -->
          <tr>
            <td style="padding:28px 32px;color:#0f172a;">
              <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#1e293b;">
                Hello <strong>${safeGreeting}</strong>,
              </p>
              <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#334155;">
                <strong>${safeInviter}</strong> has invited you to join the workspace
                <strong>&ldquo;${safeWorkspace}&rdquo;</strong> on KanbanSync.
              </p>

              <!-- Invitation Details Card -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;margin:0 0 20px;">
                <tr>
                  <td style="padding:16px 20px;">
                    <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#64748b;font-weight:700;margin-bottom:10px;">
                      Invitation Details
                    </div>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                      <tr>
                        <td style="padding:5px 0;font-size:13px;color:#64748b;width:130px;">Invited By:</td>
                        <td style="padding:5px 0;font-size:13px;color:#0f172a;font-weight:600;">${safeInviter}</td>
                      </tr>
                      <tr>
                        <td style="padding:5px 0;font-size:13px;color:#64748b;">Workspace:</td>
                        <td style="padding:5px 0;font-size:13px;color:#0f172a;font-weight:600;">${safeWorkspace}</td>
                      </tr>
                      <tr>
                        <td style="padding:5px 0;font-size:13px;color:#64748b;">Assigned Role:</td>
                        <td style="padding:5px 0;font-size:13px;">
                          <span style="display:inline-block;padding:2px 10px;border-radius:9999px;background:#eef2ff;color:#4338ca;font-weight:700;font-size:12px;">
                            ${safeRole}
                          </span>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              ${personalMessageBlock}

              <!-- CTA Button -->
              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:26px 0 22px;">
                <tr>
                  <td align="center" style="border-radius:12px;background:linear-gradient(135deg,#4f46e5,#6366f1);">
                    <a
                      href="${safeAcceptUrl}"
                      target="_blank"
                      rel="noopener noreferrer"
                      style="display:inline-block;padding:13px 28px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;"
                    >
                      Accept Invitation
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin:0 0 10px;font-size:13px;line-height:1.5;color:#475569;">
                This invitation will expire after <strong>${expiresInDays} days</strong>.
              </p>
              <p style="margin:0 0 18px;font-size:13px;line-height:1.5;color:#64748b;">
                If you were not expecting this invitation, you can safely ignore this email.
              </p>

              <div style="padding-top:16px;border-top:1px solid #e2e8f0;font-size:12px;color:#94a3b8;line-height:1.5;">
                If the button above doesn&apos;t work, copy and paste this link into your browser:<br />
                <a href="${safeAcceptUrl}" style="color:#4f46e5;word-break:break-all;">${safeAcceptUrl}</a>
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildWorkspaceInvitationEmailText(
  params: WorkspaceInvitationEmailParams,
): string {
  const expiresInDays = params.expiresInDays ?? 7;
  const roleLabel = formatRoleLabel(params.role);
  const greetingName = resolveGreetingTarget(
    params.recipientName,
    params.invitedEmail,
  );

  const lines = [
    `Hello ${greetingName},`,
    '',
    `${params.inviterName} has invited you to join the workspace "${params.workspaceName}" on KanbanSync.`,
    '',
    'Invitation Details:',
    `- Invited By: ${params.inviterName}`,
    `- Workspace: ${params.workspaceName}`,
    `- Assigned Role: ${roleLabel}`,
  ];

  if (params.personalMessage?.trim()) {
    lines.push('', `Personal message: ${params.personalMessage.trim()}`);
  }

  lines.push(
    '',
    `Accept Invitation: ${params.acceptUrl}`,
    '',
    `This invitation will expire after ${expiresInDays} days.`,
    'If you were not expecting this invitation, you can safely ignore this email.',
  );

  return lines.join('\n');
}
