import nodemailer, { type Transporter } from 'nodemailer';
import { config } from '../config';
import { execute } from '../db/pool';

export interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentType?: string;
}

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
  messageType: string;
  relatedType?: string | null;
  relatedId?: number | null;
  attachments?: EmailAttachment[];
  sentBy?: number | null;
}

export interface SendEmailResult {
  ok: boolean;
  status: 'sent' | 'failed' | 'test';
  logId: number;
  provider: string;
  redirectedTo?: string;
  error?: string;
}

let transporter: Transporter | null = null;

function getTransporter(): Transporter {
  if (transporter) return transporter;
  transporter = nodemailer.createTransport({
    host: config.email.smtp.host,
    port: config.email.smtp.port,
    secure: config.email.smtp.secure,
    auth: config.email.smtp.user ? { user: config.email.smtp.user, pass: config.email.smtp.password } : undefined,
  });
  return transporter;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmail(value: string): boolean {
  return EMAIL_RE.test(value);
}

async function logEmail(input: {
  to: string;
  subject: string;
  messageType: string;
  relatedType?: string | null;
  relatedId?: number | null;
  status: 'sent' | 'failed' | 'test' | 'queued';
  provider: string;
  providerResponse?: string | null;
  error?: string | null;
  sentBy?: number | null;
}): Promise<number> {
  const res = await execute(
    `INSERT INTO email_logs (to_email, subject, message_type, related_type, related_id, status, provider, provider_response, error, sent_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
    [
      input.to,
      input.subject.slice(0, 255),
      input.messageType,
      input.relatedType ?? null,
      input.relatedId ?? null,
      input.status,
      input.provider,
      input.providerResponse ?? null,
      input.error ?? null,
      input.sentBy ?? null,
    ],
  );
  return res.insertId;
}

export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  if (!isValidEmail(input.to)) {
    const logId = await logEmail({
      to: input.to,
      subject: input.subject,
      messageType: input.messageType,
      relatedType: input.relatedType,
      relatedId: input.relatedId,
      status: 'failed',
      provider: config.email.provider,
      error: 'Invalid recipient email address',
      sentBy: input.sentBy,
    });
    return { ok: false, status: 'failed', logId, provider: config.email.provider, error: 'Invalid recipient email address' };
  }

  const redirectedTo = config.email.testRecipient || undefined;
  const actualTo = redirectedTo || input.to;
  const provider = config.email.provider;

  if (provider === 'console' || !config.email.smtp.host) {
    // Safe test mode: never contacts a real SMTP server.
    // eslint-disable-next-line no-console
    console.log(
      `[email:test] type=${input.messageType} to=${actualTo}${redirectedTo ? ` (original: ${input.to})` : ''} subject="${input.subject}"` +
        (input.attachments?.length ? ` attachments=${input.attachments.map((a) => a.filename).join(',')}` : ''),
    );
    const logId = await logEmail({
      to: actualTo,
      subject: input.subject,
      messageType: input.messageType,
      relatedType: input.relatedType,
      relatedId: input.relatedId,
      status: 'test',
      provider: 'console',
      providerResponse: redirectedTo ? `Redirected from ${input.to} (test mode)` : 'Console test mode',
      sentBy: input.sentBy,
    });
    return { ok: true, status: 'test', logId, provider: 'console', redirectedTo };
  }

  try {
    const info = await getTransporter().sendMail({
      from: config.email.from,
      to: actualTo,
      subject: input.subject,
      html: input.html,
      text: input.text,
      replyTo: input.replyTo,
      attachments: input.attachments?.map((a) => ({ filename: a.filename, content: a.content, contentType: a.contentType })),
    });
    const logId = await logEmail({
      to: actualTo,
      subject: input.subject,
      messageType: input.messageType,
      relatedType: input.relatedType,
      relatedId: input.relatedId,
      status: redirectedTo ? 'test' : 'sent',
      provider: 'smtp',
      providerResponse: [info.messageId, info.response, redirectedTo ? `Redirected from ${input.to}` : ''].filter(Boolean).join(' | '),
      sentBy: input.sentBy,
    });
    return { ok: true, status: redirectedTo ? 'test' : 'sent', logId, provider: 'smtp', redirectedTo };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const logId = await logEmail({
      to: actualTo,
      subject: input.subject,
      messageType: input.messageType,
      relatedType: input.relatedType,
      relatedId: input.relatedId,
      status: 'failed',
      provider: 'smtp',
      error: message.slice(0, 2000),
      sentBy: input.sentBy,
    });
    return { ok: false, status: 'failed', logId, provider: 'smtp', error: message };
  }
}
