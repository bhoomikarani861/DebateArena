/**
 * Email Service — Email Notifications (#5)
 * 
 * Uses nodemailer with configurable SMTP settings via environment variables.
 * Gracefully skips if SMTP is not configured (no crashes).
 * 
 * Environment Variables:
 *   SMTP_HOST   — SMTP server hostname (e.g., smtp.gmail.com)
 *   SMTP_PORT   — SMTP port (e.g., 587)
 *   SMTP_USER   — SMTP username / email
 *   SMTP_PASS   — SMTP password / app password
 *   SMTP_FROM   — Sender "from" address (defaults to SMTP_USER)
 */
import nodemailer from 'nodemailer';

let transporter = null;
let isConfigured = false;

// Initialize transporter if SMTP env vars are set
function initTransporter() {
  const host = process.env.SMTP_HOST;
  const port = parseInt(process.env.SMTP_PORT || '587', 10);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!host || !user || !pass) {
    console.log('[EmailService] SMTP not configured — email notifications disabled. Set SMTP_HOST, SMTP_USER, SMTP_PASS to enable.');
    isConfigured = false;
    return;
  }

  transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });

  isConfigured = true;
  console.log(`[EmailService] SMTP configured — sending from ${user} via ${host}:${port}`);
}

// Auto-initialize on module load
initTransporter();

/**
 * Send an email. Silently skips if SMTP is not configured.
 * @param {string} to - Recipient email address
 * @param {string} subject - Email subject
 * @param {string} html - HTML body content
 * @returns {boolean} true if sent, false if skipped/failed
 */
export async function sendEmail(to, subject, html) {
  if (!isConfigured || !transporter) {
    return false;
  }

  const from = process.env.SMTP_FROM || process.env.SMTP_USER;

  try {
    await transporter.sendMail({
      from: `"FairSplit" <${from}>`,
      to,
      subject,
      html,
    });
    console.log(`[EmailService] Email sent to ${to}: "${subject}"`);
    return true;
  } catch (err) {
    console.error(`[EmailService] Failed to send email to ${to}:`, err.message);
    return false;
  }
}

/**
 * Send a notification email for a new expense added.
 */
export async function sendExpenseNotification(to, payerName, amount, description, groupName) {
  const subject = `💰 New Expense in "${groupName}"`;
  const html = `
    <div style="font-family: 'Inter', Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; background: #111827; color: #f3f4f6; border-radius: 16px;">
      <h2 style="color: #a5b4fc; margin: 0 0 16px;">New Expense Added</h2>
      <p style="color: #9ca3af; margin: 0 0 12px;"><strong style="color: #f3f4f6;">${payerName}</strong> added a new expense in <strong style="color: #f3f4f6;">${groupName}</strong>:</p>
      <div style="background: rgba(99,102,241,0.1); padding: 16px; border-radius: 12px; border-left: 4px solid #6366f1; margin: 16px 0;">
        <p style="margin: 0; font-size: 14px; color: #9ca3af;">Description</p>
        <p style="margin: 4px 0 12px; font-size: 16px; font-weight: 600;">${description}</p>
        <p style="margin: 0; font-size: 14px; color: #9ca3af;">Amount</p>
        <p style="margin: 4px 0 0; font-size: 20px; font-weight: 800; color: #10b981;">₹${parseFloat(amount).toFixed(2)}</p>
      </div>
      <p style="color: #6b7280; font-size: 12px; margin-top: 20px;">— FairSplit Expense Splitter</p>
    </div>
  `;
  return sendEmail(to, subject, html);
}

/**
 * Send a notification email for a settlement request.
 */
export async function sendSettlementNotification(to, fromName, amount, groupName, action = 'requested') {
  const subject = action === 'approved'
    ? `✅ Payment Confirmed in "${groupName}"`
    : action === 'rejected'
      ? `❌ Payment Disputed in "${groupName}"`
      : `💸 Settlement ${action} in "${groupName}"`;
  
  const html = `
    <div style="font-family: 'Inter', Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; background: #111827; color: #f3f4f6; border-radius: 16px;">
      <h2 style="color: #a5b4fc; margin: 0 0 16px;">Settlement ${action.charAt(0).toUpperCase() + action.slice(1)}</h2>
      <p style="color: #9ca3af;"><strong style="color: #f3f4f6;">${fromName}</strong> has ${action} a payment of <strong style="color: #10b981;">₹${parseFloat(amount).toFixed(2)}</strong> in <strong style="color: #f3f4f6;">${groupName}</strong>.</p>
      <p style="color: #6b7280; font-size: 12px; margin-top: 20px;">— FairSplit Expense Splitter</p>
    </div>
  `;
  return sendEmail(to, subject, html);
}
