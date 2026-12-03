import { randomUUID } from "node:crypto";
import nodemailer from "nodemailer";
import { forms, type FormKind } from "./fields";
import { getPool } from "./store";

function acceptedMailbox(value: unknown): string {
  if (typeof value === "string") return value.toLowerCase();
  if (value && typeof value === "object" && "address" in value && typeof value.address === "string") return value.address.toLowerCase();
  return "";
}

export function notificationText(kind: FormKind, id: string, fields: Record<string, string>) {
  return `${forms[kind].title}\nSubmission reference: ${id}\nThis records form submission, not payment confirmation.\n\n` + forms[kind].fields.map(field => `${field.label}\n${fields[field.id] || "(Not provided)"}`).join("\n\n");
}

// The injected sender is for local transport tests, never selected by an HTTP input.
export async function deliverNotifications(sender?: (to: string, subject: string, text: string) => Promise<boolean>) {
  const pool = getPool();
  const port = Number(process.env.NATIVE_FORMS_SMTP_PORT || 587);
  if (![465, 587].includes(port)) throw new Error("Unsupported mail configuration");
  const lease = randomUUID();
  const jobs = await pool.query(`WITH due AS (
    SELECT submission_id, recipient FROM native_form_notifications
    WHERE sent_at IS NULL AND attempts < 10 AND next_attempt_at <= now()
      AND (lease_until IS NULL OR lease_until < now())
    ORDER BY next_attempt_at LIMIT 4 FOR UPDATE SKIP LOCKED
  ) UPDATE native_form_notifications n SET lease_until = now() + interval '5 minutes',
      lease_token = $1, attempts = n.attempts + 1
    FROM due WHERE n.submission_id = due.submission_id AND n.recipient = due.recipient
    RETURNING n.submission_id, n.recipient, n.attempts`, [lease]);
  const transport = sender ? undefined : nodemailer.createTransport({
    host: process.env.NATIVE_FORMS_SMTP_HOST, port, secure: port === 465, requireTLS: true,
    auth: { user: process.env.NATIVE_FORMS_SMTP_USER, pass: process.env.NATIVE_FORMS_SMTP_PASSWORD },
    tls: { rejectUnauthorized: true }, connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 10000,
    disableFileAccess: true, disableUrlAccess: true,
  });
  let sent = 0;
  let unrecorded = 0;
  try {
    await Promise.all(jobs.rows.map(async job => {
      try {
        const result = await pool.query("SELECT kind, fields FROM native_form_submissions WHERE id = $1", [job.submission_id]);
        const entry = result.rows[0];
        if (!entry) throw new Error("Missing submission");
        const subject = `SOS Admissions: ${entry.kind === "ordering" ? "new customer information" : "onboarding information"}`;
        const text = notificationText(entry.kind, job.submission_id, entry.fields);
        const accepted = sender ? await sender(job.recipient, subject, text) : (await transport!.sendMail({ from: process.env.NATIVE_FORMS_MAIL_FROM, to: job.recipient, subject, text })).accepted?.some(value => acceptedMailbox(value) === job.recipient);
        if (!accepted) throw new Error("Recipient not accepted");
        sent++;
        // SMTP acceptance and persistence are separate outcomes. Never label a
        // database failure after acceptance as an ordinary transport rejection.
        try {
          const recorded = await pool.query(`UPDATE native_form_notifications SET sent_at = now(), lease_until = NULL
            WHERE submission_id = $1 AND recipient = $2 AND lease_token = $3`, [job.submission_id, job.recipient, lease]);
          if (recorded.rowCount !== 1) unrecorded++;
        } catch {
          unrecorded++;
          // Leave the lease intact. Alert on the returned ambiguity before any
          // later lease-expiry retry; SMTP may already have delivered this mail.
        }
      } catch {
        // Persist the retry without logging message bodies or SMTP credentials.
        await pool.query(`UPDATE native_form_notifications SET lease_until = NULL,
          next_attempt_at = now() + least(power(2, attempts), 360)::integer * interval '1 minute'
          WHERE submission_id = $1 AND recipient = $2 AND lease_token = $3`, [job.submission_id, job.recipient, lease]);
      }
    }));
  } finally {
    transport?.close();
  }
  await pool.query("DELETE FROM native_form_rate_limits WHERE window_start < now() - interval '1 day'");
  const failed = await pool.query("SELECT count(*)::integer AS count FROM native_form_notifications WHERE sent_at IS NULL AND attempts >= 10");
  return { processed: jobs.rowCount, acceptedByMailServer: sent, acceptedWithoutRecordedLease: unrecorded, exhausted: failed.rows[0].count };
}
