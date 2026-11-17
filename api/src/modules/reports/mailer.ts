import nodemailer from "nodemailer";
import type { WeeklyReportData } from "@fitcheck/shared";
import { config } from "../../config.js";

export function mailEnabled(): boolean {
  return Boolean(config.smtp.host);
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

export async function sendWeeklyEmail(to: string, name: string, data: WeeklyReportData): Promise<void> {
  const transport = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.port === 465,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined
  });
  const items = data.highlights.map((h) => `<li>${escapeHtml(h)}</li>`).join("");
  await transport.sendMail({
    from: config.smtp.from,
    to,
    subject: `Your FitCheck week: ${data.weekStart} to ${data.weekEnd}`,
    text: `Hi ${name},\n\n${data.highlights.join("\n")}\n\nFull report: ${config.appUrl}/reports`,
    html: `<p>Hi ${escapeHtml(name)},</p><ul>${items}</ul><p><a href="${config.appUrl}/reports">Open the full report</a></p>`
  });
}
