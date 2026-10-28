import nodemailer from "nodemailer";
import type { Tx } from "./db";

export type Mail = { to: string; subject: string; text: string };

const appUrl = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
export const link = (path: string) => `${appUrl()}${path}`;

/**
 * Queue an email. Outbox mode stores it (dev, tests, /dev/mail); SMTP mode
 * sends it after the transaction commits, so a rolled-back action sends nothing.
 * Templates never include patient information.
 */
export async function sendMail(tx: Tx, mail: Mail) {
  if ((process.env.MAIL_MODE ?? "outbox") === "smtp") {
    tx.afterCommit.push(async () => {
      const t = nodemailer.createTransport(process.env.SMTP_URL);
      await t.sendMail({ from: process.env.MAIL_FROM, to: mail.to, subject: mail.subject, text: mail.text });
    });
    return;
  }
  await tx.query("insert into mail_outbox (to_address, subject, body_text) values ($1,$2,$3)",
    [mail.to, mail.subject, mail.text]);
}

const sign = "\n\n— ClinicFlow\nIf you did not expect this email, you can ignore it.";

export const templates = {
  verifyEmail: (name: string, url: string) => ({
    subject: "Confirm your email to activate your clinic",
    text: `Hi ${name},\n\nConfirm your email address to activate your ClinicFlow account:\n${url}\n\nThis link expires in 24 hours.${sign}`,
  }),
  registrationAttempt: (url: string) => ({
    subject: "Someone tried to register with your email",
    text: `Someone tried to register a new clinic using this email address, which already has an account.\n\nIf it was you, sign in or reset your password here:\n${url}${sign}`,
  }),
  invite: (name: string, clinic: string, role: string, url: string) => ({
    subject: `You've been invited to ${clinic} on ClinicFlow`,
    text: `Hi ${name},\n\n${clinic} has added you as ${role}. Set your password to activate your account:\n${url}\n\nThis link expires in 72 hours and can be used once.${sign}`,
  }),
  resetPassword: (name: string, url: string) => ({
    subject: "Reset your ClinicFlow password",
    text: `Hi ${name},\n\nUse this link to choose a new password:\n${url}\n\nThis link expires in 1 hour and can be used once.${sign}`,
  }),
  passwordChanged: (name: string) => ({
    subject: "Your ClinicFlow password was changed",
    text: `Hi ${name},\n\nYour password was just changed and all other sessions were signed out. If this wasn't you, contact your clinic administrator immediately.${sign}`,
  }),
};
