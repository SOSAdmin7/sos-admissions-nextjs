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

export function gmailConfiguration() {
  if (process.env.NATIVE_FORMS_MAIL_PROVIDER !== "gmail") return undefined;
  const clientId = process.env.NATIVE_FORMS_GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.NATIVE_FORMS_GOOGLE_CLIENT_SECRET?.trim();
  const refreshToken = process.env.NATIVE_FORMS_GOOGLE_REFRESH_TOKEN?.trim();
  if (clientId && clientSecret && refreshToken) return { clientId, clientSecret, refreshToken };
}

function validDatabaseUrl() {
  try {
    const url = new URL(process.env.NATIVE_FORMS_DATABASE_URL ?? "");
    if (["postgres:", "postgresql:"].includes(url.protocol)) return url;
  } catch { /* Missing or invalid configuration. */ }
}

export function deliveryEnabled() {
  if (process.env.NODE_ENV !== "production" || process.env.VERCEL !== "1" || process.env.VERCEL_ENV !== "production") return false;
  if (process.env.NATIVE_FORMS_DELIVERY_ENABLED !== "true" || process.env.NATIVE_FORMS_NOTIFICATION_TRIGGER !== "submission") return false;
  if ((process.env.NATIVE_FORMS_WORKER_SECRET?.length ?? 0) < 32) return false;
  return Boolean(validDatabaseUrl() && gmailConfiguration());
}

export function formsEnabled() {
  // Intake can stop while previously accepted notification jobs drain.
  const production = process.env.NODE_ENV === "production";
  if (production && !deliveryEnabled()) return false;
  if (process.env.NATIVE_FORMS_ENABLED !== "true" || !gmailConfiguration()) return false;
  if ((process.env.NATIVE_FORMS_RATE_SECRET?.length ?? 0) < 32 || (process.env.NATIVE_FORMS_WORKER_SECRET?.length ?? 0) < 32) return false;
  try {
    const database = validDatabaseUrl();
    const origin = new URL(process.env.NATIVE_FORMS_ORIGIN ?? "");
    if (!database || origin.origin !== process.env.NATIVE_FORMS_ORIGIN) return false;
    if (production) return origin.protocol === "https:";
    const loopback = ["localhost", "127.0.0.1"];
    return ["http:", "https:"].includes(origin.protocol) &&
      loopback.includes(origin.hostname) && loopback.includes(database.hostname) &&
      database.port === "55439" && database.pathname === "/native_forms_test";
  } catch { return false; }
}

export async function saveSubmission(submission: Submission, ip: string, visitorId?: string) {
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
    // Keep the original payload digest for retries from older tabs, but never
    // record a new advertising opt-in, even if a stale client sends true.
    const saved = await client.query(`INSERT INTO native_form_submissions (id, kind, fields, payload_hash, measurement_consent)
      VALUES ($1, $2, $3::jsonb, $4, FALSE) ON CONFLICT (id) DO NOTHING RETURNING id`, [submission.id, submission.kind, JSON.stringify(submission.fields), digest]);
    if (saved.rowCount === 0) {
      const old = await client.query("SELECT payload_hash FROM native_form_submissions WHERE id = $1", [submission.id]);
      if (old.rows[0]?.payload_hash !== digest) throw new FormError("The form changed. Please reload and try again.", 409);
    } else {
      // Fixed staff recipients, never supplied by the visitor.
      await client.query(`INSERT INTO native_form_notifications (submission_id, recipient)
        VALUES ($1, 'ai@sosadmissions.com'), ($1, 'joseph.ingam@sosadmissions.com')`, [submission.id]);
    }
      // Attribution is accepted only with the initial insert. A retry cannot
      // add or replace consent/identity. Failed optional capture stays unknown.
      if (saved.rowCount === 1 && submission.journeyConsent && visitorId && process.env.NATIVE_JOURNEY_ENABLED === "true") {
        await client.query("SAVEPOINT optional_attribution");
        try {
          await client.query("SET LOCAL lock_timeout='250ms'; SET LOCAL statement_timeout='500ms'");
          await client.query(`INSERT INTO native_form_attribution(submission_id,visitor_id,snapshot)
          SELECT $1,v.id,jsonb_build_object('firstTouch',v.first_touch,
            'lastTouch',CASE WHEN (v.last_touch->>'at')::timestamptz<=f.created_at THEN v.last_touch ELSE NULL END,
            'adTouch',CASE WHEN (v.ad_touch->>'at')::timestamptz<=f.created_at THEN v.ad_touch ELSE NULL END,
            'firstSeenAt',v.first_seen_at,
            'lastSeenAt',CASE WHEN (v.last_touch->>'at')::timestamptz<=f.created_at THEN (v.last_touch->>'at')::timestamptz ELSE NULL END,
            'sessions',(SELECT count(*) FROM native_journey_sessions s WHERE s.visitor_id=v.id AND s.started_at<=f.created_at))
          FROM native_journey_visitors v CROSS JOIN native_form_submissions f
          WHERE f.id=$1 AND v.id=$2 AND v.revoked_at IS NULL AND v.first_seen_at<=f.created_at
          ON CONFLICT(submission_id) DO NOTHING`,[submission.id,visitorId]);
          await client.query("SET LOCAL lock_timeout='0'; SET LOCAL statement_timeout='8000ms'");
        } catch {
          await client.query("ROLLBACK TO SAVEPOINT optional_attribution");
          console.error("Optional form attribution unavailable");
        }
        await client.query("RELEASE SAVEPOINT optional_attribution");
      }
    await client.query("COMMIT");
    return submission.id;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally { client.release(); }
}
