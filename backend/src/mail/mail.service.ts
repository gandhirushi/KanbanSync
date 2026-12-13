import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

export interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
}

export interface SendIndividualEmailsOptions {
  recipients: string[];
  subject: string;
  html: string;
  text?: string;
  attachments?: EmailAttachment[];
}

export interface SendEmailResult {
  sentCount: number;
  failedRecipients: { email: string; error: string }[];
  simulated: boolean;
}

export interface SendDirectEmailOptions {
  to: string;
  cc?: string[];
  subject: string;
  html: string;
  text?: string;
  attachments?: EmailAttachment[];
}

export interface SendDirectEmailResult {
  sent: boolean;
  recipientCount: number;
  simulated: boolean;
  error?: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: Transporter | null = null;
  private readonly fromAddress: string;
  private readonly isConfigured: boolean;

  constructor(private readonly configService: ConfigService) {
    const host = this.configService.get<string>('smtp.host', '').trim();
    const port = this.configService.get<number>('smtp.port', 587);
    const secure = this.configService.get<boolean>('smtp.secure', false);
    const user = this.configService.get<string>('smtp.user');
    const pass = this.configService.get<string>('smtp.pass');
    this.fromAddress = this.configService.get<string>(
      'smtp.from',
      'KanbanSync Reports <no-reply@kanbansync.dev>',
    );

    if (host) {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: user && pass ? { user, pass } : undefined,
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
      });
      this.isConfigured = true;
      this.logger.log(`SMTP MailService configured (host="${host}", port=${port})`);
    } else {
      this.isConfigured = false;
      this.logger.warn(
        'SMTP_HOST is not configured. MailService will run in simulation mode (logging email dispatches without sending over SMTP).',
      );
    }
  }

  /**
   * Sends individually addressed emails to each recipient so no recipient
   * email address is ever exposed to other recipients.
   */
  async sendIndividually(options: SendIndividualEmailsOptions): Promise<SendEmailResult> {
    const uniqueRecipients = Array.from(
      new Set(
        options.recipients
          .map((email) => email.trim().toLowerCase())
          .filter(Boolean),
      ),
    );

    if (uniqueRecipients.length === 0) {
      return { sentCount: 0, failedRecipients: [], simulated: !this.isConfigured };
    }

    if (!this.isConfigured || !this.transporter) {
      this.logger.log(
        `[Simulated Email Dispatch] Subject="${options.subject}", Recipients=${uniqueRecipients.length} (individual delivery), Attachments=${options.attachments?.length ?? 0}`,
      );
      return {
        sentCount: uniqueRecipients.length,
        failedRecipients: [],
        simulated: true,
      };
    }

    let sentCount = 0;
    const failedRecipients: { email: string; error: string }[] = [];

    for (const recipient of uniqueRecipients) {
      try {
        await this.transporter.sendMail({
          from: this.fromAddress,
          to: recipient,
          subject: options.subject,
          html: options.html,
          text: options.text,
          attachments: options.attachments,
        });
        sentCount += 1;
      } catch (err: any) {
        const message = err?.message || 'Unknown SMTP error';
        this.logger.error(
          `Failed to send report email to recipient (masked): ${message}`,
        );
        failedRecipients.push({ email: recipient, error: message });
      }
    }

    this.logger.log(
      `Email delivery completed: sent=${sentCount}, failed=${failedRecipients.length}`,
    );

    return {
      sentCount,
      failedRecipients,
      simulated: false,
    };
  }

  /**
   * Sends a single email to a primary recipient with optional CC recipients.
   */
  async sendEmail(options: SendDirectEmailOptions): Promise<SendDirectEmailResult> {
    const primaryRecipient = options.to.trim().toLowerCase();
    if (!primaryRecipient) {
      return {
        sent: false,
        recipientCount: 0,
        simulated: !this.isConfigured,
        error: 'Primary recipient email is required',
      };
    }

    const ccRecipients = Array.from(
      new Set(
        (options.cc ?? [])
          .map((email) => email.trim().toLowerCase())
          .filter((email) => Boolean(email) && email !== primaryRecipient),
      ),
    );

    const recipientCount = 1 + ccRecipients.length;

    if (!this.isConfigured || !this.transporter) {
      this.logger.log(
        `[Simulated Email Dispatch] Subject="${options.subject}", To=1, CC=${ccRecipients.length}, Attachments=${options.attachments?.length ?? 0}`,
      );
      return {
        sent: true,
        recipientCount,
        simulated: true,
      };
    }

    try {
      await this.transporter.sendMail({
        from: this.fromAddress,
        to: primaryRecipient,
        cc: ccRecipients.length > 0 ? ccRecipients : undefined,
        subject: options.subject,
        html: options.html,
        text: options.text,
        attachments: options.attachments,
      });

      this.logger.log(
        `Email delivery succeeded: To=1, CC=${ccRecipients.length}`,
      );

      return {
        sent: true,
        recipientCount,
        simulated: false,
      };
    } catch (err: any) {
      const message = err?.message || 'Unknown SMTP error';
      this.logger.error(`Failed to send scheduled summary email: ${message}`);
      return {
        sent: false,
        recipientCount,
        simulated: false,
        error: message,
      };
    }
  }
}
