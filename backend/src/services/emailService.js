import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';

function resolveSmtpSettings() {
  const emailEnabled =
    process.env.EMAIL_ENABLED !== undefined
      ? process.env.EMAIL_ENABLED.trim().toLowerCase() !== 'false'
      : env.emailEnabled;
  const smtpHost =
    process.env.SMTP_HOST !== undefined ? process.env.SMTP_HOST.trim() : env.smtpHost;
  const parsedPort = Number.parseInt(
    process.env.SMTP_PORT !== undefined ? process.env.SMTP_PORT : String(env.smtpPort),
    10
  );
  const smtpPort = Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : env.smtpPort;
  const smtpSecure =
    process.env.SMTP_SECURE !== undefined
      ? process.env.SMTP_SECURE.trim().toLowerCase() === 'true'
      : env.smtpSecure;
  const smtpUser =
    process.env.SMTP_USER !== undefined ? process.env.SMTP_USER.trim() : env.smtpUser;
  const smtpPass = process.env.SMTP_PASS !== undefined ? process.env.SMTP_PASS : env.smtpPass;
  const smtpFrom =
    process.env.SMTP_FROM !== undefined && process.env.SMTP_FROM.trim() !== ''
      ? process.env.SMTP_FROM.trim()
      : env.smtpFrom;

  return {
    emailEnabled,
    smtpHost,
    smtpPort,
    smtpSecure,
    smtpUser,
    smtpPass,
    smtpFrom,
  };
}

/**
 * Checks whether real transactional SMTP delivery is configured.
 * Never treats jsonTransport or disabled email as valid for verification emails.
 */
export function getEmailConfigurationStatus({ transport } = {}) {
  if (transport) {
    return { configured: true, reason: '' };
  }

  const settings = resolveSmtpSettings();
  if (!settings.emailEnabled) {
    return {
      configured: false,
      reason: 'EMAIL_ENABLED is set to false. Enable EMAIL_ENABLED=true and configure SMTP.',
    };
  }
  if (!settings.smtpHost) {
    return {
      configured: false,
      reason: 'SMTP_HOST is not configured on the server.',
    };
  }
  if ((settings.smtpUser && !settings.smtpPass) || (!settings.smtpUser && settings.smtpPass)) {
    return {
      configured: false,
      reason: 'Both SMTP_USER and SMTP_PASS must be set for authenticated SMTP delivery.',
    };
  }

  return { configured: true, reason: '' };
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createSmtpTransporter(settings) {
  const smtpConfig = {
    host: settings.smtpHost,
    port: settings.smtpPort,
    secure: settings.smtpSecure,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  };

  if (settings.smtpUser || settings.smtpPass) {
    smtpConfig.auth = {
      user: settings.smtpUser,
      pass: settings.smtpPass,
    };
  }

  return nodemailer.createTransport(smtpConfig);
}

function createTransporter() {
  const settings = resolveSmtpSettings();
  if (settings.smtpHost) {
    return {
      mode: 'sent',
      transporter: createSmtpTransporter(settings),
      from: settings.smtpFrom,
    };
  }

  return {
    mode: 'dev_logged',
    transporter: nodemailer.createTransport({ jsonTransport: true }),
    from: settings.smtpFrom,
  };
}

/**
 * Sends a real email ownership verification OTP via configured SMTP transport.
 * Refuses to simulate delivery when SMTP is unconfigured and never logs OTP codes or secrets.
 *
 * @param {{ to: string, name?: string, code: string, expiresInMinutes?: number, transport?: object }} params
 * @returns {Promise<{ status: 'sent', messageId: string | null }>}
 */
export async function sendVerificationEmail({
  to,
  name = '',
  code,
  expiresInMinutes = env.emailVerificationOtpExpiryMinutes,
  transport,
}) {
  if (!to || typeof to !== 'string' || to.trim() === '') {
    throw new AppError(400, 'VALIDATION_ERROR', 'Recipient email address is required');
  }

  const configStatus = getEmailConfigurationStatus({ transport });
  if (!configStatus.configured) {
    throw new AppError(
      503,
      'EMAIL_SERVICE_NOT_CONFIGURED',
      'Email verification is unavailable because SMTP email delivery is not configured on the server. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM.'
    );
  }

  const settings = resolveSmtpSettings();
  const activeTransport = transport || createSmtpTransporter(settings);
  const greeting = name && String(name).trim() ? `Hi ${String(name).trim()},` : 'Hi,';
  const safeHtmlGreeting = escapeHtml(greeting);
  const subject = 'Verify your Job Track Pro email address';

  const text = [
    greeting,
    '',
    `Your Job Track Pro verification code is: ${code}`,
    '',
    `This code expires in ${expiresInMinutes} minutes. Enter it on the verification screen to activate your account.`,
    '',
    'If you did not request this email, you can safely ignore it.',
  ].join('\n');

  const html = `
    <div style="font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; background: #0f0c18; color: #f8fafc; border-radius: 12px; border: 1px solid rgba(235, 195, 240, 0.2);">
      <h2 style="margin: 0 0 12px; color: #ebc3f0; font-size: 20px;">Verify your email address</h2>
      <p style="margin: 0 0 16px; color: #cbd5e1; font-size: 14px; line-height: 1.5;">${safeHtmlGreeting}</p>
      <p style="margin: 0 0 16px; color: #cbd5e1; font-size: 14px; line-height: 1.5;">
        Enter the following 6-digit verification code in Job Track Pro to confirm you own this email address:
      </p>
      <div style="margin: 20px 0; padding: 16px; text-align: center; background: rgba(139, 92, 246, 0.16); border: 1px solid rgba(235, 195, 240, 0.3); border-radius: 10px;">
        <span style="font-family: monospace; font-size: 28px; font-weight: 700; letter-spacing: 6px; color: #ffffff;">${code}</span>
      </div>
      <p style="margin: 0 0 8px; color: #94a3b8; font-size: 13px;">
        This verification code expires in ${expiresInMinutes} minutes.
      </p>
      <p style="margin: 0; color: #94a3b8; font-size: 12px;">
        If you did not request this verification code, you can safely ignore this message.
      </p>
    </div>
  `.trim();

  try {
    const info = await activeTransport.sendMail({
      from: settings.smtpFrom,
      to: to.trim(),
      subject,
      text,
      html,
    });

    return {
      status: 'sent',
      messageId: info?.messageId ? String(info.messageId) : null,
    };
  } catch {
    throw new AppError(
      502,
      'EMAIL_DELIVERY_FAILED',
      'Unable to deliver verification email right now. Please verify your SMTP configuration or try again shortly.'
    );
  }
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

  const settings = resolveSmtpSettings();
  if (!settings.emailEnabled) {
    return {
      status: 'skipped',
      messageId: null,
      error: '',
    };
  }

  try {
    const resolved = transport
      ? { mode: settings.smtpHost ? 'sent' : 'dev_logged', transporter: transport, from: settings.smtpFrom }
      : createTransporter();

    const info = await resolved.transporter.sendMail({
      from: resolved.from,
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
