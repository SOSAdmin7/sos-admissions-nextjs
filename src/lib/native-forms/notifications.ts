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
  // The deadline is for reconciliation. Expiration never reopens a claim.
  const lease = randomUUID();
  const jobs = await pool.query(`WITH due AS (
    SELECT submission_id, recipient FROM native_form_notifications
    WHERE sent_at IS NULL AND attempts < 10 AND next_attempt_at <= now()
      AND lease_token IS NULL
    ORDER BY next_attempt_at LIMIT 4 FOR UPDATE SKIP LOCKED
  ) UPDATE native_form_notifications n SET lease_until = now() + interval '5 minutes',
      lease_token = $1, attempts = n.attempts + 1
    FROM due WHERE n.submission_id = due.submission_id AND n.recipient = due.recipient
    RETURNING n.submission_id, n.recipient, n.attempts`, [lease]);
  let sent = 0;
  let failed = 0;
  const acceptedButUnrecorded: { submissionId: string; recipient: string }[] = [];
  const sendOutcomeUnknown: { submissionId: string; recipient: string }[] = [];
  const retryStateUnrecorded: { submissionId: string; recipient: string }[] = [];
  const maintenanceFailures: string[] = [];
  await Promise.all(jobs.rows.map(async job => {
    const reference = { submissionId: job.submission_id, recipient: job.recipient };
    let sendStarted = false;
    try {
      const result = await pool.query("SELECT kind, fields FROM native_form_submissions WHERE id = $1", [job.submission_id]);
      const entry = result.rows[0];
      if (!entry) throw new Error("Missing submission");
      const subject = `SOS Admissions: ${entry.kind === "ordering" ? "new customer information" : "onboarding information"}`;
      const text = notificationText(entry.kind, job.submission_id, entry.fields);
      sendStarted = true;
      if (await send(job.recipient, subject, text)) {
        sent++;
        try {
          const recorded = await pool.query(`UPDATE native_form_notifications SET sent_at = now(), lease_until = NULL
            WHERE submission_id = $1 AND recipient = $2 AND lease_token = $3`, [job.submission_id, job.recipient, lease]);
          if (recorded.rowCount === 1) return;
        } catch { /* The token remains held even if the database write fails. */ }
        acceptedButUnrecorded.push(reference);
        console.error("Native form mail acceptance needs reconciliation", JSON.stringify(reference));
        return;
      }
    } catch {
      if (sendStarted) {
        failed++;
        sendOutcomeUnknown.push(reference);
        console.error("Native form mail outcome needs reconciliation", JSON.stringify(reference));
        return;
      }
    }

    failed++;
    // Only a definitive rejection or a failure before sending releases the claim.
    try {
      const recorded = await pool.query(`UPDATE native_form_notifications SET lease_until = NULL, lease_token = NULL,
        next_attempt_at = now() + least(power(2, attempts), 360)::integer * interval '1 minute'
        WHERE submission_id = $1 AND recipient = $2 AND lease_token = $3`, [job.submission_id, job.recipient, lease]);
      if (recorded.rowCount !== 1) retryStateUnrecorded.push(reference);
    } catch { retryStateUnrecorded.push(reference); }
  }));
  try { await pool.query("DELETE FROM native_form_rate_limits WHERE window_start < now() - interval '1 day'"); }
  catch { maintenanceFailures.push("rate-limit cleanup"); }
  let exhausted: number | null = null;
  try { exhausted = (await pool.query("SELECT count(*)::integer AS count FROM native_form_notifications WHERE sent_at IS NULL AND attempts >= 10")).rows[0].count; }
  catch { maintenanceFailures.push("exhausted-job count"); }
  return { processed: jobs.rowCount, acceptedByMailServer: sent, failed, acceptedWithoutRecordedLease: acceptedButUnrecorded.length, acceptedButUnrecorded, sendOutcomeUnknown, retryStateUnrecorded, maintenanceFailures, exhausted };
}
