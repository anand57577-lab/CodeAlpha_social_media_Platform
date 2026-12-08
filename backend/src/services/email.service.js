"use strict";

const nodemailer = require("nodemailer");
const { isEmailConfigured } = require("../config/env");

let transporter = null;

function getTransporter() {
  if (!isEmailConfigured()) {
    return null;
  }

  if (!transporter) {
    const port = Number.parseInt(process.env.EMAIL_PORT, 10) || 587;
    const secure =
      process.env.EMAIL_SECURE === "true" || port === 465;
    const rejectUnauthorized =
      process.env.EMAIL_TLS_REJECT_UNAUTHORIZED !== undefined
        ? process.env.EMAIL_TLS_REJECT_UNAUTHORIZED !== "false"
        : process.env.NODE_ENV === "production";

    transporter = nodemailer.createTransport({
      host: process.env.EMAIL_HOST.trim(),
      port,
      secure,
      tls: {
        rejectUnauthorized,
      },
      auth: {
        user: process.env.EMAIL_USER.trim(),
        pass: process.env.EMAIL_PASSWORD,
      },
    });
  }

  return transporter;
}

async function sendMail({ to, subject, text, html }) {
  const mailer = getTransporter();
  if (!mailer) {
    return {
      sent: false,
      reason: "EMAIL_NOT_CONFIGURED",
    };
  }

  const from =
    process.env.EMAIL_FROM || `Aura <${process.env.EMAIL_USER.trim()}>`;

  const info = await mailer.sendMail({
    from,
    to,
    subject,
    text,
    html,
  });

  return {
    sent: true,
    messageId: info.messageId,
  };
}

function buildAuraEmailTemplate({ title, subtitle, bodyHtml, ctaLabel, ctaUrl, code }) {
  return `
    <div style="background:#050513;color:#f7f5ff;font-family:Manrope,Segoe UI,Arial,sans-serif;padding:36px 20px;">
      <div style="max-width:520px;margin:0 auto;background:#111120;border:1px solid rgba(255,255,255,0.1);border-radius:20px;padding:32px;">
        <div style="font-size:24px;font-weight:800;letter-spacing:-1px;color:#c4b5fd;margin-bottom:20px;">aura</div>
        <h1 style="font-size:22px;margin:0 0 8px;color:#f7f5ff;">${title}</h1>
        <p style="font-size:14px;color:#a09eb8;margin:0 0 22px;line-height:1.6;">${subtitle}</p>
        ${
          code
            ? `<div style="background:#17172a;border:1px solid rgba(167,139,250,0.4);border-radius:14px;padding:18px;text-align:center;margin:20px 0;">
                 <div style="font-size:11px;letter-spacing:1.5px;color:#a09eb8;text-transform:uppercase;margin-bottom:6px;">Verification Code</div>
                 <div style="font-size:32px;font-weight:800;letter-spacing:8px;color:#67e8f9;">${code}</div>
               </div>`
            : ""
        }
        <div style="font-size:14px;color:#e5e2f2;line-height:1.7;">${bodyHtml}</div>
        ${
          ctaUrl
            ? `<div style="margin-top:26px;">
                 <a href="${ctaUrl}" style="display:inline-block;background:linear-gradient(110deg,#a78bfa,#7c3aed);color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:13px 22px;border-radius:12px;">${ctaLabel}</a>
               </div>`
            : ""
        }
        <p style="font-size:11px;color:#77758f;margin-top:28px;border-top:1px solid rgba(255,255,255,0.08);padding-top:16px;">
          If you did not request this email, you can safely ignore it.
        </p>
      </div>
    </div>
  `;
}

async function sendVerificationEmail({ to, fullName, otp, verificationLink }) {
  const safeName = fullName || "there";
  return sendMail({
    to,
    subject: "Verify your Aura account",
    text: `Hi ${safeName},\n\nYour Aura verification code is: ${otp}\n\nOr verify using this link: ${verificationLink}\n\nThis code expires in 15 minutes.`,
    html: buildAuraEmailTemplate({
      title: "Verify your email",
      subtitle: `Hi ${safeName}, confirm your email address to activate your Aura account.`,
      code: otp,
      bodyHtml:
        "Enter the 6-digit code above on the verification screen, or click the button below. This code expires in 15 minutes.",
      ctaLabel: "Verify Email Address",
      ctaUrl: verificationLink,
    }),
  });
}

async function sendPasswordResetEmail({ to, fullName, resetLink }) {
  const safeName = fullName || "there";
  return sendMail({
    to,
    subject: "Reset your Aura password",
    text: `Hi ${safeName},\n\nReset your Aura password using this link: ${resetLink}\n\nThis link expires in 30 minutes.`,
    html: buildAuraEmailTemplate({
      title: "Reset your password",
      subtitle: `Hi ${safeName}, we received a request to reset your Aura password.`,
      bodyHtml:
        "Click the button below to choose a new password. This link expires in 30 minutes and can only be used once.",
      ctaLabel: "Reset Password",
      ctaUrl: resetLink,
    }),
  });
}

module.exports = {
  sendVerificationEmail,
  sendPasswordResetEmail,
  isEmailConfigured,
};
