import { randomUUID } from "node:crypto";
import { forms, type FormKind } from "./fields";
import { createGmailSender } from "./gmail";
import { deliveryEnabled, getPool, gmailConfiguration } from "./store";

export function notificationText(kind: FormKind, id: string, fields: Record<string, string>) {
  return `${forms[kind].title}\nSubmission reference: ${id}\nThis records form submission, not payment confirmation.\n\n` + forms[kind].fields.map(field => `${field.label}\n${fields[field.id] || "(Not provided)"}`).join("\n\n");
}

// The injected sender is for local transport tests, never selected by an HTTP input.
export async function deliverNotifications(sender?: (to: string, subject: string, text: string) => Promise<boolean>) {
  if (!sender) {
    const config = gmailConfiguration();
    if (!config || !deliveryEnabled()) throw new Error("Unsupported mail configuration");
    sender = createGmailSender(config);
  }
  const send = sender;
  const pool = getPool();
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
  let sent = 0;
  let failed = 0;
  const acceptedButUnrecorded: { submissionId: string; recipient: string }[] = [];
  const retryStateUnrecorded: { submissionId: string; recipient: string }[] = [];
  const maintenanceFailures: string[] = [];
  function recordAmbiguity(job: { submission_id: string; recipient: string }) {
    const reference = { submissionId: job.submission_id, recipient: job.recipient };
    acceptedButUnrecorded.push(reference);
    // Only an opaque reference and fixed staff recipient, never applicant data.
    console.error("Native form mail acceptance needs reconciliation", JSON.stringify(reference));
  }
  await Promise.all(jobs.rows.map(async job => {
    try {
      const result = await pool.query("SELECT kind, fields FROM native_form_submissions WHERE id = $1", [job.submission_id]);
      const entry = result.rows[0];
      if (!entry) throw new Error("Missing submission");
      const subject = `SOS Admissions: ${entry.kind === "ordering" ? "new customer information" : "onboarding information"}`;
      const text = notificationText(entry.kind, job.submission_id, entry.fields);
      const accepted = await send(job.recipient, subject, text);
      if (!accepted) throw new Error("Recipient not accepted");
      sent++;
      // Gmail API acceptance and persistence are separate outcomes. Never label a
      // database failure after acceptance as an ordinary transport rejection.
      try {
        const recorded = await pool.query(`UPDATE native_form_notifications SET sent_at = now(), lease_until = NULL
          WHERE submission_id = $1 AND recipient = $2 AND lease_token = $3`, [job.submission_id, job.recipient, lease]);
        if (recorded.rowCount !== 1) recordAmbiguity(job);
      } catch {
        recordAmbiguity(job);
        // Leave the lease intact. Alert on the returned ambiguity before any
        // later lease-expiry retry; the provider may already have accepted this mail.
      }
    } catch {
      failed++;
      // Persist the retry without logging message bodies or provider credentials.
      try {
        const recorded = await pool.query(`UPDATE native_form_notifications SET lease_until = NULL,
          next_attempt_at = now() + least(power(2, attempts), 360)::integer * interval '1 minute'
          WHERE submission_id = $1 AND recipient = $2 AND lease_token = $3`, [job.submission_id, job.recipient, lease]);
        if (recorded.rowCount !== 1) retryStateUnrecorded.push({ submissionId: job.submission_id, recipient: job.recipient });
      } catch { retryStateUnrecorded.push({ submissionId: job.submission_id, recipient: job.recipient }); }
    }
  }));
  try { await pool.query("DELETE FROM native_form_rate_limits WHERE window_start < now() - interval '1 day'"); }
  catch { maintenanceFailures.push("rate-limit cleanup"); }
  let exhausted: number | null = null;
  try { exhausted = (await pool.query("SELECT count(*)::integer AS count FROM native_form_notifications WHERE sent_at IS NULL AND attempts >= 10")).rows[0].count; }
  catch { maintenanceFailures.push("exhausted-job count"); }
  return { processed: jobs.rowCount, acceptedByMailServer: sent, failed, acceptedWithoutRecordedLease: acceptedButUnrecorded.length, acceptedButUnrecorded, retryStateUnrecorded, maintenanceFailures, exhausted };
}
