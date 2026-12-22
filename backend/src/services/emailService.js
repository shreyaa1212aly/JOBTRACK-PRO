import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

function createTransporter() {
  if (env.smtpHost) {
    const smtpConfig = {
      host: env.smtpHost,
      port: env.smtpPort,
      secure: env.smtpSecure,
    };
    if (env.smtpUser || env.smtpPass) {
      smtpConfig.auth = {
        user: env.smtpUser,
        pass: env.smtpPass,
      };
    }
    return {
      mode: 'sent',
      transporter: nodemailer.createTransport(smtpConfig),
    };
  }

  return {
    mode: 'dev_logged',
    transporter: nodemailer.createTransport({ jsonTransport: true }),
  };
}

/**
 * Sends a candidate reminder email via SMTP when configured, or via safe local
 * jsonTransport dev logging otherwise. Never throws on delivery failures.
 *
 * @param {{ to: string, subject: string, text: string, html?: string, transport?: object }} params
 * @returns {Promise<{ status: 'sent' | 'dev_logged' | 'skipped' | 'failed', messageId: string | null, error: string }>}
 */
export async function sendReminderEmail({ to, subject, text, html, transport }) {
  if (!to || typeof to !== 'string' || to.trim() === '') {
    return {
      status: 'failed',
      messageId: null,
      error: 'Recipient email address is required',
    };
  }

  if (!env.emailEnabled) {
    return {
      status: 'skipped',
      messageId: null,
      error: '',
    };
  }

  try {
    const resolved = transport
      ? { mode: env.smtpHost ? 'sent' : 'dev_logged', transporter: transport }
      : createTransporter();

    const info = await resolved.transporter.sendMail({
      from: env.smtpFrom,
      to: to.trim(),
      subject,
      text,
      html: html || undefined,
    });

    if (resolved.mode === 'dev_logged') {
      console.info(`[email:dev_logged] to=${to.trim()} subject="${subject}"`);
    }

    return {
      status: resolved.mode,
      messageId: info?.messageId ? String(info.messageId) : null,
      error: '',
    };
  } catch (err) {
    return {
      status: 'failed',
      messageId: null,
      error: err?.message ? String(err.message) : 'Email delivery failed',
    };
  }
}
