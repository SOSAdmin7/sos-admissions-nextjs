import { createHash, createHmac } from "node:crypto";
import { Pool } from "pg";
import { FormError, type Submission } from "./validation";

let pool: Pool | undefined;
export function getPool() {
  if (!pool) {
    const url = new URL(process.env.NATIVE_FORMS_DATABASE_URL ?? "");
    if (!["postgres:", "postgresql:"].includes(url.protocol)) throw new Error("Database configuration missing");
    for (const key of ["sslmode", "sslcert", "sslkey", "sslrootcert"]) url.searchParams.delete(key);
    const local = process.env.NODE_ENV !== "production" && ["localhost", "127.0.0.1"].includes(url.hostname);
    pool = new Pool({ connectionString: url.toString(), ssl: local ? false : { rejectUnauthorized: true }, max: 3, connectionTimeoutMillis: 5000, idleTimeoutMillis: 10000, statement_timeout: 8000 });
    pool.on("error", () => console.error("Native forms database connection failed"));
  }
  return pool;
}

export function deliveryEnabled() {
  if (process.env.NATIVE_FORMS_DELIVERY_ENABLED !== "true" || process.env.NATIVE_FORMS_NOTIFICATION_TRIGGER !== "submission") return false;
  if (!["NATIVE_FORMS_DATABASE_URL", "NATIVE_FORMS_SMTP_HOST", "NATIVE_FORMS_SMTP_USER", "NATIVE_FORMS_SMTP_PASSWORD", "NATIVE_FORMS_MAIL_FROM"].every(k => Boolean(process.env[k]))) return false;
  if ((process.env.NATIVE_FORMS_WORKER_SECRET?.length ?? 0) < 32 || ![465, 587].includes(Number(process.env.NATIVE_FORMS_SMTP_PORT || 587))) return false;
  try { return ["postgres:", "postgresql:"].includes(new URL(process.env.NATIVE_FORMS_DATABASE_URL!).protocol); }
  catch { return false; }
}

export function formsEnabled() {
  // Intake can stop while previously accepted notification jobs drain.
  if (process.env.NODE_ENV === "production" && (!process.env.VERCEL || !deliveryEnabled())) return false;
  if (process.env.NATIVE_FORMS_ENABLED !== "true" || !["NATIVE_FORMS_DATABASE_URL", "NATIVE_FORMS_ORIGIN", "NATIVE_FORMS_SMTP_HOST", "NATIVE_FORMS_SMTP_USER", "NATIVE_FORMS_SMTP_PASSWORD", "NATIVE_FORMS_MAIL_FROM"].every(k => Boolean(process.env[k]))) return false;
  if ((process.env.NATIVE_FORMS_RATE_SECRET?.length ?? 0) < 32 || (process.env.NATIVE_FORMS_WORKER_SECRET?.length ?? 0) < 32) return false;
  if (![465, 587].includes(Number(process.env.NATIVE_FORMS_SMTP_PORT || 587))) return false;
  try {
    const db = new URL(process.env.NATIVE_FORMS_DATABASE_URL!);
    const origin = new URL(process.env.NATIVE_FORMS_ORIGIN!);
    const local = process.env.NODE_ENV !== "production" && ["localhost", "127.0.0.1"].includes(origin.hostname);
    return ["postgres:", "postgresql:"].includes(db.protocol) && origin.origin === process.env.NATIVE_FORMS_ORIGIN && (origin.protocol === "https:" || local);
  } catch { return false; }
}

export async function saveSubmission(submission: Submission, ip: string) {
  const digest = createHash("sha256").update(JSON.stringify({ kind: submission.kind, fields: submission.fields, measurementConsent: submission.measurementConsent })).digest("hex");
  const bucket = createHmac("sha256", process.env.NATIVE_FORMS_RATE_SECRET!).update(ip || "unknown").digest("hex");
  const client = await getPool().connect();
  try {
    // Rate attempts commit independently, including failed/conflicting saves.
    const rate = await client.query(`INSERT INTO native_form_rate_limits (bucket, window_start, attempts)
      VALUES ($1, date_bin('15 minutes', now(), '2026-01-01'::timestamptz), 1)
      ON CONFLICT (bucket, window_start) DO UPDATE SET attempts = native_form_rate_limits.attempts + 1
      RETURNING attempts`, [bucket]);
    if (rate.rows[0].attempts > 8) {
      // A bounded recovery allowance can confirm a previously committed request.
      if (rate.rows[0].attempts <= 16) {
        const existing = await client.query("SELECT payload_hash FROM native_form_submissions WHERE id = $1", [submission.id]);
        if (existing.rows[0]?.payload_hash === digest) return submission.id;
      }
      throw new FormError("Too many attempts. Please try again in 15 minutes.", 429);
    }
    await client.query("BEGIN");
    const saved = await client.query(`INSERT INTO native_form_submissions (id, kind, fields, payload_hash, measurement_consent)
      VALUES ($1, $2, $3::jsonb, $4, $5) ON CONFLICT (id) DO NOTHING RETURNING id`, [submission.id, submission.kind, JSON.stringify(submission.fields), digest, submission.measurementConsent]);
    if (saved.rowCount === 0) {
      const old = await client.query("SELECT payload_hash FROM native_form_submissions WHERE id = $1", [submission.id]);
      if (old.rows[0]?.payload_hash !== digest) throw new FormError("The form changed. Please reload and try again.", 409);
    } else {
      // Fixed staff recipients, never supplied by the visitor.
      await client.query(`INSERT INTO native_form_notifications (submission_id, recipient)
        VALUES ($1, 'ai@sosadmissions.com'), ($1, 'joseph.ingam@sosadmissions.com')`, [submission.id]);
    }
    await client.query("COMMIT");
    return submission.id;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally { client.release(); }
}
