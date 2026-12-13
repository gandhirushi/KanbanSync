import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { MailService } from './mail.service';

jest.mock('nodemailer', () => ({
  createTransport: jest.fn(),
}));

describe('MailService', () => {
  const createServiceWithConfig = async (overrides: Record<string, any> = {}) => {
    const configValues: Record<string, any> = {
      'smtp.host': '',
      'smtp.port': 587,
      'smtp.secure': false,
      'smtp.user': undefined,
      'smtp.pass': undefined,
      'smtp.from': 'KanbanSync <no-reply@kanbansync.dev>',
      ...overrides,
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MailService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string, defaultVal?: any) =>
              configValues[key] !== undefined ? configValues[key] : defaultVal,
            ),
          },
        },
      ],
    }).compile();

    return module.get<MailService>(MailService);
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('runs in simulation mode when SMTP_HOST is not configured', async () => {
    const service = await createServiceWithConfig({ 'smtp.host': '' });
    const result = await service.sendIndividually({
      recipients: ['Alice@Example.com', 'alice@example.com', 'bob@example.com'],
      subject: 'Weekly Report',
      html: '<p>Report</p>',
    });

    expect(result).toEqual({
      sentCount: 2,
      failedRecipients: [],
      simulated: true,
    });
    expect(nodemailer.createTransport).not.toHaveBeenCalled();
  });

  it('sends individually addressed emails so recipients are never exposed to each other', async () => {
    const sendMailMock = jest.fn().mockResolvedValue({ messageId: 'ok' });
    (nodemailer.createTransport as jest.Mock).mockReturnValue({
      sendMail: sendMailMock,
    });

    const service = await createServiceWithConfig({
      'smtp.host': 'smtp.example.com',
      'smtp.user': 'mailer@example.com',
      'smtp.pass': 'secret',
    });

    const result = await service.sendIndividually({
      recipients: ['a@company.com', 'b@company.com', 'A@company.com'],
      subject: 'Daily Analytics',
      html: '<h1>Hello</h1>',
      attachments: [
        {
          filename: 'report.pdf',
          content: Buffer.from('%PDF-1.4'),
          contentType: 'application/pdf',
        },
      ],
    });

    expect(result.sentCount).toBe(2);
    expect(result.failedRecipients).toEqual([]);
    expect(result.simulated).toBe(false);
    expect(sendMailMock).toHaveBeenCalledTimes(2);
    expect(sendMailMock).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        to: 'a@company.com',
        subject: 'Daily Analytics',
      }),
    );
    expect(sendMailMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        to: 'b@company.com',
        subject: 'Daily Analytics',
      }),
    );
  });

  it('isolates per-recipient failures without aborting remaining recipients', async () => {
    const sendMailMock = jest
      .fn()
      .mockRejectedValueOnce(new Error('Mailbox unavailable'))
      .mockResolvedValueOnce({ messageId: 'ok' });

    (nodemailer.createTransport as jest.Mock).mockReturnValue({
      sendMail: sendMailMock,
    });

    const service = await createServiceWithConfig({
      'smtp.host': 'smtp.example.com',
    });

    const result = await service.sendIndividually({
      recipients: ['bad@company.com', 'good@company.com'],
      subject: 'Monthly Report',
      html: '<p>Hi</p>',
    });

    expect(result.sentCount).toBe(1);
    expect(result.failedRecipients).toEqual([
      { email: 'bad@company.com', error: 'Mailbox unavailable' },
    ]);
  });

  it('sends email with To and deduplicated CC recipients via sendEmail', async () => {
    const sendMailMock = jest.fn().mockResolvedValue({ messageId: 'ok' });
    (nodemailer.createTransport as jest.Mock).mockReturnValue({
      sendMail: sendMailMock,
    });

    const service = await createServiceWithConfig({
      'smtp.host': 'smtp.example.com',
    });

    const result = await service.sendEmail({
      to: 'Rushi@gmail.com',
      cc: ['rushi@gmail.com', 'Teammate1@gmail.com', 'teammate1@gmail.com', 'manager@gmail.com'],
      subject: 'Daily AI Project Summary',
      html: '<p>Summary</p>',
    });

    expect(result).toEqual({
      sent: true,
      recipientCount: 3,
      simulated: false,
    });
    expect(sendMailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'rushi@gmail.com',
        cc: ['teammate1@gmail.com', 'manager@gmail.com'],
        subject: 'Daily AI Project Summary',
      }),
    );
  });
});
