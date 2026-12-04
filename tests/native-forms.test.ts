import assert from "node:assert/strict";
import { OAuth2Client } from "google-auth-library";
import nodemailer from "nodemailer";
import { createGmailSender } from "../src/lib/native-forms/gmail";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { GET as runCron, POST as runManualWorker } from "../src/app/api/native-forms/notifications/route";
import { checkOrigin, FormError, MAX_BODY_BYTES, readLimitedJson, validateSubmission } from "../src/lib/native-forms/validation";
import { forms } from "../src/lib/native-forms/fields";
import { deliveryEnabled, formsEnabled, getPool, saveSubmission } from "../src/lib/native-forms/store";
import { deliverNotifications, notificationText } from "../src/lib/native-forms/notifications";

const valid = () => ({ kind: "ordering", id: randomUUID(), website: "", fields: { Field1: "Test educational goals", Field4: "test@example.invalid", Field326: "+1 202 555 0100", Field323: "Test Applicant", Field321: "" } });

const gmailConfig = {
  NATIVE_FORMS_MAIL_PROVIDER: "gmail",
  NATIVE_FORMS_GOOGLE_CLIENT_ID: "synthetic-client",
  NATIVE_FORMS_GOOGLE_CLIENT_SECRET: "synthetic-secret",
  NATIVE_FORMS_GOOGLE_REFRESH_TOKEN: "synthetic-refresh-token",
};
const production = { NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "production" };

function stubGmail(fetch: typeof globalThis.fetch) {
  const beforeFetch = globalThis.fetch;
  const getAccessToken = OAuth2Client.prototype.getAccessToken;
  OAuth2Client.prototype.getAccessToken = (async function (this: OAuth2Client) {
    assert.equal(this.credentials.refresh_token, gmailConfig.NATIVE_FORMS_GOOGLE_REFRESH_TOKEN);
    return { token: "synthetic-access-token" };
  }) as typeof getAccessToken;
  globalThis.fetch = fetch;
  return () => {
    globalThis.fetch = beforeFetch;
    OAuth2Client.prototype.getAccessToken = getAccessToken;
  };
}

function readSyntheticMail(input: string | URL | Request, options?: RequestInit) {
  assert.equal(input, "https://gmail.googleapis.com/gmail/v1/users/ai%40sosadmissions.com/messages/send");
  assert.equal(options?.method, "POST");
  assert.equal(options?.redirect, "error");
  assert.ok(options?.signal instanceof AbortSignal);
  assert.equal(new Headers(options?.headers).get("authorization"), "Bearer synthetic-access-token");
  assert.equal(new Headers(options?.headers).get("content-type"), "application/json");
  assert.equal(typeof options?.body, "string");
  const { raw } = JSON.parse(options?.body as string);
  assert.match(raw, /^[A-Za-z0-9_-]+$/);
  const message = Buffer.from(raw, "base64url").toString();
  assert.match(message, /^From: ai@sosadmissions\.com\r$/m);
  return message;
}

test("Gmail sends fixed-sender MIME once and distinguishes rejection from an unknown outcome", async () => {
  let calls = 0;
  const restore = stubGmail(async (input, options) => {
    calls++;
    const message = readSyntheticMail(input, options);
    assert.match(message, /^To: joseph\.ingam@sosadmissions\.com\r$/m);
    assert.match(message, /^Subject: Test subject\r$/m);
    assert.match(message, /\r\n\r\nTest body\r\n$/);
    if (calls === 2) return Response.json({ error: "Synthetic rejection" }, { status: 429 });
    if (calls === 3) return Response.json({ error: "Synthetic server error" }, { status: 503 });
    if (calls === 4) return Response.json({ id: "" });
    if (calls === 5) throw new DOMException("Synthetic timeout", "TimeoutError");
    return Response.json({ id: "synthetic-message" });
  });
  try {
    const send = createGmailSender({ clientId: gmailConfig.NATIVE_FORMS_GOOGLE_CLIENT_ID, clientSecret: gmailConfig.NATIVE_FORMS_GOOGLE_CLIENT_SECRET, refreshToken: gmailConfig.NATIVE_FORMS_GOOGLE_REFRESH_TOKEN });
    assert.equal(await send("test@example.invalid", "Test subject", "Test body"), false);
    assert.equal(calls, 0);
    assert.equal(await send("joseph.ingam@sosadmissions.com", "Test subject", "Test body"), true);
    assert.equal(await send("joseph.ingam@sosadmissions.com", "Test subject", "Test body"), false);
    await assert.rejects(send("joseph.ingam@sosadmissions.com", "Test subject", "Test body"), /acceptance is unknown/);
    await assert.rejects(send("joseph.ingam@sosadmissions.com", "Test subject", "Test body"), /acceptance is unknown/);
    await assert.rejects(send("joseph.ingam@sosadmissions.com", "Test subject", "Test body"), { name: "TimeoutError" });
    OAuth2Client.prototype.getAccessToken = (async () => { throw new Error("Synthetic OAuth failure"); }) as typeof OAuth2Client.prototype.getAccessToken;
    assert.equal(await send("joseph.ingam@sosadmissions.com", "Test subject", "Test body"), false);
    assert.equal(calls, 5);
  } finally { restore(); }
});

test("both forms preserve their own fields and required contact details", () => {
  const order = validateSubmission(valid());
  assert.equal(Object.keys(order.fields).length, 5);
  const onboarding = validateSubmission({ kind: "onboarding", id: randomUUID(), website: "", fields: { Field323: "Test Applicant", Field4: "test@example.invalid", Field8: "+1 202 555 0100" } });
  assert.equal(Object.keys(onboarding.fields).length, 7);
  assert.equal(onboarding.fields.Field329, "");
  for (const field of forms.ordering.fields.filter(f => f.required)) {
    const data = valid(); delete (data.fields as Record<string, string>)[field.id];
    assert.throws(() => validateSubmission(data), FormError);
  }
});

test("rejects bad types, foreign fields, honeypot, contact newlines and overlong input", () => {
  for (const data of [null, [], {}, { ...valid(), kind: "payment" }, { ...valid(), id: "not-a-uuid" }, { ...valid(), website: "spam" }, { ...valid(), recipient: "attacker@example.invalid" }, { ...valid(), fields: { ...valid().fields, surprise: "value" } }, { ...valid(), fields: { ...valid().fields, Field323: "x".repeat(256) } }, { ...valid(), fields: { ...valid().fields, Field323: "Name\nHeader" } }, { ...valid(), fields: { ...valid().fields, Field1: "x".repeat(10001) } }, { ...valid(), fields: { ...valid().fields, Field4: "invalid" } }]) assert.throws(() => validateSubmission(data), FormError);
});

test("preserves Unicode and multiline optional source answers", () => {
  const data = valid(); data.fields.Field1 = "医学\nA second line"; data.fields.Field323 = "Test José 李";
  assert.equal(validateSubmission(data).fields.Field1, data.fields.Field1);
});

test("streaming body limit works without Content-Length", async () => {
  const good = new Request("https://example.invalid", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(valid()) });
  assert.ok(await readLimitedJson(good));
  const huge = new Request("https://example.invalid", { method: "POST", headers: { "content-type": "application/json" }, body: "x".repeat(MAX_BODY_BYTES + 1) });
  await assert.rejects(readLimitedJson(huge), (error: unknown) => error instanceof FormError && error.status === 413);
  await assert.rejects(readLimitedJson(new Request("https://example.invalid", { method: "POST", body: "{}" })), (error: unknown) => error instanceof FormError && error.status === 415);
});

test("requires exact first-party origin", () => {
  const url = "https://sosadmissions.com";
  checkOrigin(new Request(url, { headers: { origin: url } }), url);
  for (const origin of ["https://evil.invalid", "https://sosadmissions.com.evil.invalid", "null"]) assert.throws(() => checkOrigin(new Request(url, { headers: { origin } }), url), FormError);
  assert.throws(() => checkOrigin(new Request(url), url), FormError);
});

test("staff notification contains all fields and no payment-success assertion", () => {
  const submission = validateSubmission(valid());
  const text = notificationText(submission.kind, submission.id, submission.fields);
  for (const field of forms.ordering.fields) assert.ok(text.includes(field.label));
  assert.ok(text.includes("not payment confirmation"));
  assert.ok(text.includes("Test Applicant"));
});

test("advertising measurement consent is optional and only accepts booleans", () => {
  assert.equal(validateSubmission(valid()).measurementConsent, false);
  assert.equal(validateSubmission({ ...valid(), measurementConsent: false }).measurementConsent, false);
  assert.equal(validateSubmission({ ...valid(), measurementConsent: true }).measurementConsent, true);
  for (const value of [null, "true", 1, [], {}]) {
    assert.throws(() => validateSubmission({ ...valid(), measurementConsent: value }), FormError);
  }
});

test("cron and manual notification requests use separate credentials and honor disabled delivery", async () => {
  const names = ["CRON_SECRET", "NATIVE_FORMS_WORKER_SECRET", "NATIVE_FORMS_DELIVERY_ENABLED"] as const;
  const original = names.map(name => process.env[name]);
  const cronSecret = "local-test-cron-secret-01234567890123";
  const workerSecret = "local-test-worker-secret-0123456789";
  const request = (method: string, secret?: string) => new Request("http://localhost/api/native-forms/notifications/", {
    method, headers: secret ? { authorization: `Bearer ${secret}` } : {},
  });
  try {
    process.env.CRON_SECRET = cronSecret;
    process.env.NATIVE_FORMS_WORKER_SECRET = workerSecret;
    process.env.NATIVE_FORMS_DELIVERY_ENABLED = "false";
    assert.equal((await runCron(request("GET"))).status, 401);
    assert.equal((await runCron(request("GET", workerSecret))).status, 401);
    assert.equal((await runManualWorker(request("POST", cronSecret))).status, 401);
    for (const response of [await runCron(request("GET", cronSecret)), await runManualWorker(request("POST", workerSecret))]) {
      assert.equal(response.status, 503);
      assert.equal(response.headers.get("Cache-Control"), "no-store");
      assert.deepEqual(await response.json(), { error: "Notification delivery is disabled" });
    }
    process.env.CRON_SECRET = "too-short";
    assert.equal((await runCron(request("GET", "too-short"))).status, 401);
  } finally {
    names.forEach((name, i) => {
      if (original[i] === undefined) delete process.env[name];
      else process.env[name] = original[i];
    });
  }
});

const databaseUrl = process.env.NATIVE_FORMS_TEST_DB_URL;
if (databaseUrl) {
  const parsed = new URL(databaseUrl);
  if (!["postgres:", "postgresql:"].includes(parsed.protocol) || parsed.hostname !== "127.0.0.1" || parsed.port !== "55439" || parsed.pathname !== "/native_forms_test" || parsed.search || parsed.hash) throw new Error("Tests only use the isolated local test database");
  process.env.NATIVE_FORMS_DATABASE_URL = databaseUrl;
  process.env.NATIVE_FORMS_RATE_SECRET = "test-only-random-rate-secret-not-for-production";
  before(async () => {
    const identity = await getPool().query("SELECT current_database() AS db, host(inet_server_addr()) AS host, inet_server_port() AS port");
    assert.deepEqual(identity.rows[0], { db: "native_forms_test", host: "127.0.0.1", port: 55439 });
  });
  after(async () => { await getPool().end(); });

  test("real PostgreSQL commits submission and both notification jobs atomically", async () => {
    const submission = validateSubmission(valid());
    await saveSubmission(submission, "test-save");
    const result = await getPool().query("SELECT s.id, count(n.recipient)::int AS notifications FROM native_form_submissions s JOIN native_form_notifications n ON n.submission_id = s.id WHERE s.id = $1 GROUP BY s.id", [submission.id]);
    assert.equal(result.rows[0].notifications, 2);
  });

  test("concurrent retries create one submission and two jobs; changed payload is refused", async () => {
    const submission = validateSubmission(valid());
    await Promise.all([saveSubmission(submission, "test-idempotency"), saveSubmission(submission, "test-idempotency")]);
    const count = await getPool().query("SELECT count(*)::int AS n FROM native_form_notifications WHERE submission_id = $1", [submission.id]);
    assert.equal(count.rows[0].n, 2);
    await assert.rejects(saveSubmission({ ...submission, fields: { ...submission.fields, Field323: "Changed Test" } }, "test-idempotency"), (error: unknown) => error instanceof FormError && error.status === 409);
  });

  test("persists consent at receipt and treats changed consent as a different payload", async () => {
    const oldClient = valid();
    const declined = validateSubmission(oldClient);
    const optedIn = validateSubmission({ ...valid(), measurementConsent: true });
    const bucket = `test-consent-${randomUUID()}`;
    await saveSubmission(declined, bucket);
    await saveSubmission(validateSubmission({ ...oldClient, measurementConsent: false }), bucket);
    await saveSubmission(optedIn, bucket);
    await saveSubmission(optedIn, bucket);
    for (const submission of [declined, optedIn]) {
      await assert.rejects(saveSubmission({ ...submission, measurementConsent: !submission.measurementConsent }, bucket),
        (error: unknown) => error instanceof FormError && error.status === 409);
      const { rows } = await getPool().query("SELECT measurement_consent, created_at FROM native_form_submissions WHERE id = $1", [submission.id]);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].measurement_consent, submission.measurementConsent);
      assert.ok(rows[0].created_at instanceof Date);
    }
  });

  test("persistent rate limit rejects excess submissions without saving them", async () => {
    for (let i = 0; i < 8; i++) await saveSubmission(validateSubmission(valid()), "test-rate");
    const excess = validateSubmission(valid());
    await assert.rejects(saveSubmission(excess, "test-rate"), (error: unknown) => error instanceof FormError && error.status === 429);
    assert.equal((await getPool().query("SELECT id FROM native_form_submissions WHERE id = $1", [excess.id])).rowCount, 0);
  });

  test("outbox failure rolls back the submission", async () => {
    const submission = validateSubmission(valid());
    await getPool().query("ALTER TABLE native_form_notifications ADD CONSTRAINT test_reject_job CHECK (submission_id <> '" + submission.id + "'::uuid)");
    try {
      await assert.rejects(saveSubmission(submission, "test-rollback"));
      assert.equal((await getPool().query("SELECT id FROM native_form_submissions WHERE id = $1", [submission.id])).rowCount, 0);
    } finally { await getPool().query("ALTER TABLE native_form_notifications DROP CONSTRAINT test_reject_job"); }
  });

  test("mail retries stay per recipient and concurrent workers do not claim the same job", async () => {
    await getPool().query("TRUNCATE native_form_notifications, native_form_submissions, native_form_rate_limits");
    const submission = validateSubmission(valid());
    await saveSubmission(submission, "test-worker");
    const called: string[] = [];
    const fake = async (recipient: string, subject: string, body: string) => {
      called.push(recipient); assert.ok(subject.includes("new customer information")); assert.ok(body.includes("Test Applicant"));
      return recipient === "ai@sosadmissions.com";
    };
    await Promise.all([deliverNotifications(fake), deliverNotifications(fake)]);
    assert.equal(called.length, 2);
    let rows = await getPool().query("SELECT recipient, sent_at, attempts, lease_token, next_attempt_at > now() AS delayed FROM native_form_notifications ORDER BY recipient");
    assert.ok(rows.rows[0].sent_at); assert.equal(rows.rows[1].sent_at, null); assert.equal(rows.rows[1].delayed, true); assert.equal(rows.rows[1].lease_token, null);
    await getPool().query("UPDATE native_form_notifications SET next_attempt_at = now() WHERE sent_at IS NULL");
    const retried: string[] = [];
    await deliverNotifications(async recipient => { retried.push(recipient); return true; });
    assert.deepEqual(retried, ["joseph.ingam@sosadmissions.com"]);
    rows = await getPool().query("SELECT count(*)::int AS n FROM native_form_notifications WHERE sent_at IS NOT NULL");
    assert.equal(rows.rows[0].n, 2);
  });
}

test("submission route fails closed with disabled forms", async () => {
  const original = process.env.NATIVE_FORMS_ENABLED;
  process.env.NATIVE_FORMS_ENABLED = "false";
  try {
    const { POST } = await import("../src/app/api/native-forms/route");
    const response = await POST(new Request("https://example.invalid/api/native-forms/", { method: "POST", body: JSON.stringify(valid()) }));
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /temporarily unavailable/i);
    assert.equal(response.headers.get("cache-control"), "no-store");
  } finally { if (original === undefined) delete process.env.NATIVE_FORMS_ENABLED; else process.env.NATIVE_FORMS_ENABLED = original; }
});

test("notification route rejects unauthorized requests and fails closed when delivery is disabled", async () => {
  const keys = ["NATIVE_FORMS_WORKER_SECRET", "NATIVE_FORMS_DELIVERY_ENABLED", "NATIVE_FORMS_ENABLED"] as const;
  const original = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  const createTransport = nodemailer.createTransport;
  nodemailer.createTransport = (() => { throw new Error("Mail transport forbidden in route test"); }) as typeof nodemailer.createTransport;
  try {
    const secret = "test-only-worker-secret-0123456789abcdef";
    process.env.NATIVE_FORMS_WORKER_SECRET = secret;
    process.env.NATIVE_FORMS_DELIVERY_ENABLED = "false";
    process.env.NATIVE_FORMS_ENABLED = "false";
    const { POST } = await import("../src/app/api/native-forms/notifications/route");
    for (const authorization of ["", "Bearer wrong", `Bearer ${secret.slice(0, -1)}x`]) {
      const response = await POST(new Request("https://example.invalid", { method: "POST", headers: { authorization } }));
      assert.equal(response.status, 401);
      assert.equal(response.headers.get("cache-control"), "no-store");
    }
    const response = await POST(new Request("https://example.invalid", { method: "POST", headers: { authorization: `Bearer ${secret}` } }));
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, "Notification delivery is disabled");
  } finally {
    nodemailer.createTransport = createTransport;
    for (const key of keys) { if (original[key] === undefined) delete process.env[key]; else process.env[key] = original[key]; }
  }
});


test("production collection and delivery fail closed without production Vercel, Gmail, and the submission trigger", () => {
  const config: Record<string, string> = { ...production, NATIVE_FORMS_ENABLED: "true", NATIVE_FORMS_DELIVERY_ENABLED: "true", NATIVE_FORMS_NOTIFICATION_TRIGGER: "submission", NATIVE_FORMS_DATABASE_URL: "postgresql://test@127.0.0.1:55439/native_forms_test", NATIVE_FORMS_ORIGIN: "https://example.invalid", ...gmailConfig, NATIVE_FORMS_RATE_SECRET: "r".repeat(32), NATIVE_FORMS_WORKER_SECRET: "w".repeat(32) };
  const original = Object.fromEntries(Object.keys(config).map(k => [k, process.env[k]]));
  try {
    Object.assign(process.env, config);
    assert.equal(formsEnabled(), true);
    assert.equal(deliveryEnabled(), true);
    for (const key of ["VERCEL", "VERCEL_ENV", "NATIVE_FORMS_DELIVERY_ENABLED", "NATIVE_FORMS_NOTIFICATION_TRIGGER", ...Object.keys(gmailConfig)]) {
      delete process.env[key];
      assert.equal(formsEnabled(), false, key);
      assert.equal(deliveryEnabled(), false, key);
      process.env[key] = config[key];
    }
    for (const provider of ["smtp", "resend", "Gmail"]) {
      process.env.NATIVE_FORMS_MAIL_PROVIDER = provider;
      assert.equal(deliveryEnabled(), false);
    }
    process.env.NATIVE_FORMS_MAIL_PROVIDER = "gmail";
    process.env.VERCEL_ENV = "preview";
    assert.equal(formsEnabled(), false);
    assert.equal(deliveryEnabled(), false);
    process.env.VERCEL_ENV = "production";
    process.env.NATIVE_FORMS_DELIVERY_ENABLED = "false"; assert.equal(formsEnabled(), false);
    process.env.NATIVE_FORMS_DELIVERY_ENABLED = "true"; process.env.NATIVE_FORMS_NOTIFICATION_TRIGGER = "scheduled"; assert.equal(formsEnabled(), false);
  } finally { for (const key of Object.keys(config)) { if (original[key] === undefined) delete process.env[key]; else process.env[key] = original[key]; } }
});

if (databaseUrl) {
  test("production rejects missing or invalid trusted IP before database writes", async () => {
    const config: Record<string, string> = { ...production, NATIVE_FORMS_ENABLED: "true", NATIVE_FORMS_DELIVERY_ENABLED: "true", NATIVE_FORMS_NOTIFICATION_TRIGGER: "submission", NATIVE_FORMS_ORIGIN: "https://example.invalid", ...gmailConfig, NATIVE_FORMS_WORKER_SECRET: "w".repeat(32) };
    const original = Object.fromEntries(Object.keys(config).map(k => [k, process.env[k]]));
    try {
      Object.assign(process.env, config); const { POST } = await import("../src/app/api/native-forms/route");
      const rateBefore = await getPool().query("SELECT COALESCE(sum(attempts), 0)::int AS n FROM native_form_rate_limits");
      for (const forwarded of [undefined, "invalid-ip", "999.999.999.999"]) {
        const input = valid(); const headers: Record<string, string> = { origin: config.NATIVE_FORMS_ORIGIN, "content-type": "application/json", "x-forwarded-for": "192.0.2.1" }; if (forwarded) headers["x-vercel-forwarded-for"] = forwarded;
        const response = await POST(new Request("https://example.invalid/api/native-forms/", { method: "POST", headers, body: JSON.stringify(input) }));
        assert.equal(response.status, 503); assert.equal((await getPool().query("SELECT id FROM native_form_submissions WHERE id=$1", [input.id])).rowCount, 0);
      }
      assert.equal((await getPool().query("SELECT COALESCE(sum(attempts), 0)::int AS n FROM native_form_rate_limits")).rows[0].n, rateBefore.rows[0].n);
    } finally { for (const key of Object.keys(config)) { if (original[key] === undefined) delete process.env[key]; else process.env[key] = original[key]; } }
  });

  test("committed exact retries have bounded recovery allowance; new IDs do not", async () => {
    const ip = `retry-${randomUUID()}`; const submission = validateSubmission(valid());
    for (let i = 1; i <= 16; i++) assert.equal(await saveSubmission(submission, ip), submission.id, `attempt ${i}`);
    await assert.rejects(saveSubmission(submission, ip), (e: unknown) => e instanceof FormError && e.status === 429);
    const otherIp = `new-${randomUUID()}`; for (let i = 0; i < 8; i++) await saveSubmission(validateSubmission(valid()), otherIp);
    const newSubmission = validateSubmission(valid()); await assert.rejects(saveSubmission(newSubmission, otherIp), (e: unknown) => e instanceof FormError && e.status === 429);
    assert.equal((await getPool().query("SELECT id FROM native_form_submissions WHERE id=$1", [newSubmission.id])).rowCount, 0);
  });

  test("conflicting retries consume the rate budget", async () => {
    const ip = `conflict-${randomUUID()}`; const submission = validateSubmission(valid()); await saveSubmission(submission, ip);
    const changed = { ...submission, fields: { ...submission.fields, Field323: "Changed Test" } };
    for (let i = 0; i < 7; i++) await assert.rejects(saveSubmission(changed, ip), (e: unknown) => e instanceof FormError && e.status === 409);
    await assert.rejects(saveSubmission(validateSubmission(valid()), ip), (e: unknown) => e instanceof FormError && e.status === 429);
  });

  test("worker with unavailable provider leaves jobs and attempts untouched", async () => {
    await getPool().query("TRUNCATE native_form_notifications, native_form_submissions, native_form_rate_limits");
    const submission = validateSubmission(valid());
    await saveSubmission(submission, `provider-${randomUUID()}`);
    const old = process.env.NATIVE_FORMS_MAIL_PROVIDER;
    try {
      process.env.NATIVE_FORMS_MAIL_PROVIDER = "unsupported";
      await assert.rejects(deliverNotifications(), /Unsupported mail configuration/);
      const { rows } = await getPool().query("SELECT attempts, lease_token, lease_until FROM native_form_notifications WHERE submission_id=$1", [submission.id]);
      assert.equal(rows.length, 2);
      for (const row of rows) assert.deepEqual(row, { attempts: 0, lease_token: null, lease_until: null });
    } finally {
      if (old === undefined) delete process.env.NATIVE_FORMS_MAIL_PROVIDER;
      else process.env.NATIVE_FORMS_MAIL_PROVIDER = old;
    }
  });

  test("accepted mail with replaced lease reports unrecorded acceptance", async () => {
    await getPool().query("TRUNCATE native_form_notifications, native_form_submissions, native_form_rate_limits");
    const submission = validateSubmission(valid()); await saveSubmission(submission, `lease-${randomUUID()}`);
    const result = await deliverNotifications(async recipient => { await getPool().query("UPDATE native_form_notifications SET lease_token=$1 WHERE submission_id=$2 AND recipient=$3", [randomUUID(), submission.id, recipient]); return true; });
    assert.equal(result.processed, 2); assert.equal(result.acceptedByMailServer, 2); assert.equal(result.acceptedWithoutRecordedLease, 2);
    const rows = await getPool().query("SELECT sent_at, attempts FROM native_form_notifications WHERE submission_id=$1", [submission.id]);
    for (const row of rows.rows) { assert.equal(row.sent_at, null); assert.equal(row.attempts, 1); }
  });
}


test("delivery can remain enabled while intake is disabled, but hard stop wins", () => {
  const config: Record<string, string> = { ...production, NATIVE_FORMS_ENABLED: "false", NATIVE_FORMS_DELIVERY_ENABLED: "true", NATIVE_FORMS_NOTIFICATION_TRIGGER: "submission", NATIVE_FORMS_DATABASE_URL: "postgresql://127.0.0.1:55439/native_forms_test", ...gmailConfig, NATIVE_FORMS_WORKER_SECRET: "w".repeat(32) };
  const original = Object.fromEntries(Object.keys(config).map(k => [k, process.env[k]]));
  try { Object.assign(process.env, config); assert.equal(formsEnabled(), false); assert.equal(deliveryEnabled(), true); process.env.NATIVE_FORMS_DELIVERY_ENABLED = "false"; assert.equal(deliveryEnabled(), false); }
  finally { for (const k of Object.keys(config)) { if (original[k] === undefined) delete process.env[k]; else process.env[k] = original[k]; } }
});

if (databaseUrl) {
  test("accepted and unknown sends remain held after empty runs and expired claims", async () => {
    const pool = getPool();
    await pool.query("TRUNCATE native_form_notifications, native_form_submissions, native_form_rate_limits");
    const submission = validateSubmission(valid());
    await saveSubmission(submission, `held-${randomUUID()}`);
    await pool.query("ALTER TABLE native_form_notifications ADD CONSTRAINT test_reject_sent_at CHECK (submission_id <> '" + submission.id + "'::uuid OR sent_at IS NULL)");
    const config = { ...production, ...gmailConfig, NATIVE_FORMS_DELIVERY_ENABLED: "true",
      NATIVE_FORMS_NOTIFICATION_TRIGGER: "submission", NATIVE_FORMS_WORKER_SECRET: "w".repeat(32) };
    const original = Object.fromEntries(Object.keys(config).map(key => [key, process.env[key]]));
    const request = () => new Request("https://example.invalid/api/native-forms/notifications/", {
      method: "POST", headers: { authorization: `Bearer ${config.NATIVE_FORMS_WORKER_SECRET}` },
    });
    let posts = 0;
    const restore = stubGmail(async (input, options) => {
      const message = readSyntheticMail(input, options);
      posts++;
      if (/^To: ai@sosadmissions\.com\r$/m.test(message)) return Response.json({ id: "synthetic-accepted" });
      throw new DOMException("Synthetic timeout", "TimeoutError");
    });
    try {
      Object.assign(process.env, config);
      const failed = await runManualWorker(request());
      assert.equal(failed.status, 503);
      const result = await failed.json();
      assert.equal(result.processed, 2);
      assert.equal(result.acceptedByMailServer, 1);
      assert.equal(result.acceptedWithoutRecordedLease, 1);
      assert.deepEqual(result.acceptedButUnrecorded, [{ submissionId: submission.id, recipient: "ai@sosadmissions.com" }]);
      assert.deepEqual(result.sendOutcomeUnknown, [{ submissionId: submission.id, recipient: "joseph.ingam@sosadmissions.com" }]);
      assert.equal((await runManualWorker(request())).status, 200);
      await pool.query("UPDATE native_form_notifications SET lease_until = now() - interval '1 minute' WHERE submission_id = $1", [submission.id]);
      const afterExpiry = await runManualWorker(request());
      assert.equal(afterExpiry.status, 200);
      assert.equal((await afterExpiry.json()).processed, 0);
      assert.equal(posts, 2);
      const held = await pool.query("SELECT sent_at, attempts, lease_token, lease_until < now() AS expired FROM native_form_notifications WHERE submission_id = $1", [submission.id]);
      assert.equal(held.rowCount, 2);
      for (const row of held.rows) {
        assert.equal(row.sent_at, null);
        assert.equal(row.attempts, 1);
        assert.ok(row.lease_token);
        assert.equal(row.expired, true);
      }
      const health = await pool.query("SELECT last_status FROM public.native_form_worker_health WHERE id = 1");
      assert.equal(health.rows[0].last_status, "succeeded");
    } finally {
      restore();
      await pool.query("ALTER TABLE native_form_notifications DROP CONSTRAINT test_reject_sent_at");
      for (const key of Object.keys(config)) {
        if (original[key] === undefined) delete process.env[key];
        else process.env[key] = original[key];
      }
    }
  });

  test("authenticated worker records failed and successful PostgreSQL heartbeats", async () => {
    const pool = getPool();
    await pool.query("TRUNCATE native_form_notifications, native_form_submissions, native_form_rate_limits");
    const older = await pool.query(`UPDATE public.native_form_worker_health
      SET last_started_at = now() - interval '12 minutes', last_completed_at = now() - interval '11 minutes',
          last_successful_at = now() - interval '11 minutes', last_status = 'succeeded'
      WHERE id = 1 RETURNING last_successful_at`);
    const lastSuccess = older.rows[0].last_successful_at;
    await saveSubmission(validateSubmission(valid()), `heartbeat-${randomUUID()}`);
    const config = { ...production, ...gmailConfig, NATIVE_FORMS_DELIVERY_ENABLED: "true",
      NATIVE_FORMS_NOTIFICATION_TRIGGER: "submission", NATIVE_FORMS_WORKER_SECRET: "w".repeat(32) };
    const original = Object.fromEntries(Object.keys(config).map(key => [key, process.env[key]]));
    const request = (allowed: boolean) => new Request("https://example.invalid/api/native-forms/notifications/", {
      method: "POST", headers: { authorization: `Bearer ${allowed ? config.NATIVE_FORMS_WORKER_SECRET : "wrong"}` },
    });
    const restore = stubGmail(async (input, options) => {
      const message = readSyntheticMail(input, options);
      return /^To: ai@sosadmissions\.com\r$/m.test(message)
        ? Response.json({ id: "synthetic-message" })
        : Response.json({ error: "synthetic rejection" }, { status: 429 });
    });
    try {
      Object.assign(process.env, config);
      assert.equal((await runManualWorker(request(false))).status, 401);
      const untouched = (await pool.query("SELECT * FROM public.native_form_worker_health WHERE id = 1")).rows[0];
      assert.equal(untouched.last_started_at.getTime(), lastSuccess.getTime() - 60_000);
      const failed = await runManualWorker(request(true));
      assert.equal(failed.status, 503);
      assert.equal((await failed.json()).failed, 1);
      const failure = (await pool.query("SELECT * FROM public.native_form_worker_health WHERE id = 1")).rows[0];
      assert.equal(failure.last_status, "failed");
      assert.deepEqual(failure.last_successful_at, lastSuccess);
      assert.ok(failure.last_started_at > lastSuccess);
      assert.ok(failure.last_completed_at >= failure.last_started_at);

      const succeeded = await runManualWorker(request(true));
      assert.equal(succeeded.status, 200);
      assert.equal((await succeeded.json()).processed, 0);
      const success = (await pool.query("SELECT * FROM public.native_form_worker_health WHERE id = 1")).rows[0];
      assert.equal(success.last_status, "succeeded");
      assert.ok(success.last_completed_at >= failure.last_completed_at);
      assert.ok(success.last_successful_at >= success.last_completed_at);
    } finally {
      restore();
      for (const key of Object.keys(config)) {
        if (original[key] === undefined) delete process.env[key];
        else process.env[key] = original[key];
      }
    }
  });

  test("worker drains pending notifications while intake is disabled with synthetic Gmail", async () => {
    await getPool().query("TRUNCATE native_form_notifications, native_form_submissions, native_form_rate_limits");
    const submission = validateSubmission(valid()); await saveSubmission(submission, `drain-${randomUUID()}`);
    const config: Record<string, string> = { ...production, NATIVE_FORMS_ENABLED: "false", NATIVE_FORMS_DELIVERY_ENABLED: "true", NATIVE_FORMS_NOTIFICATION_TRIGGER: "submission", ...gmailConfig, NATIVE_FORMS_WORKER_SECRET: "w".repeat(32) };
    const original = Object.fromEntries(Object.keys(config).map(k => [k, process.env[k]]));
    const recipients: string[] = [];
    const restore = stubGmail(async (input, options) => {
      const message = readSyntheticMail(input, options);
      const to = /^To: ([^\r]+)\r$/m.exec(message)?.[1];
      assert.ok(to);
      recipients.push(to);
      return Response.json({ id: "synthetic-message" });
    });
    try {
      Object.assign(process.env, config); assert.equal(formsEnabled(), false); assert.equal(deliveryEnabled(), true);
      const { POST } = await import("../src/app/api/native-forms/notifications/route");
      const response = await POST(new Request("https://example.invalid", { method: "POST", headers: { authorization: `Bearer ${config.NATIVE_FORMS_WORKER_SECRET}` } }));
      assert.equal(response.status, 200); const result = await response.json(); assert.equal(result.processed, 2); assert.equal(result.acceptedByMailServer, 2); assert.equal(result.acceptedWithoutRecordedLease, 0);
      assert.deepEqual(recipients.sort(), ["ai@sosadmissions.com", "joseph.ingam@sosadmissions.com"]);
      assert.equal((await getPool().query("SELECT count(*)::int AS n FROM native_form_notifications WHERE submission_id=$1 AND sent_at IS NOT NULL", [submission.id])).rows[0].n, 2);
    } finally { restore(); for (const k of Object.keys(config)) { if (original[k] === undefined) delete process.env[k]; else process.env[k] = original[k]; } }
  });
}

test("escaped unpaired surrogate JSON is rejected as a 400 form error", async () => {
  const data = valid(); data.fields.Field1 = "\ud800";
  const raw = JSON.stringify(data); assert.ok(raw.includes("\\ud800"));
  const parsed = await readLimitedJson(new Request("https://example.invalid", { method: "POST", headers: { "content-type": "application/json" }, body: raw }));
  assert.throws(() => validateSubmission(parsed), (error: unknown) => error instanceof FormError && error.status === 400);
});

if (databaseUrl) {
  test("PostgreSQL rejects escaped unpaired surrogate JSON", async () => {
    const raw = '{"value":"\\ud800"}';
    await assert.rejects(getPool().query("SELECT $1::jsonb", [raw]));
  });

  test("mixed batch reports accepted and retry-state persistence failures independently", async () => {
    await getPool().query("TRUNCATE native_form_notifications, native_form_submissions, native_form_rate_limits");
    const submission = validateSubmission(valid()); await saveSubmission(submission, `mixed-${randomUUID()}`);
    await getPool().query("ALTER TABLE native_form_notifications ADD CONSTRAINT test_mixed_update CHECK (submission_id <> '" + submission.id + "'::uuid OR (recipient <> 'ai@sosadmissions.com' OR sent_at IS NULL) AND (recipient <> 'joseph.ingam@sosadmissions.com' OR attempts = 0 OR lease_until IS NOT NULL))");
    try {
      const result = await deliverNotifications(async recipient => recipient === "ai@sosadmissions.com");
      assert.equal(result.processed, 2); assert.equal(result.acceptedByMailServer, 1); assert.equal(result.acceptedWithoutRecordedLease, 1);
      assert.deepEqual(result.acceptedButUnrecorded, [{ submissionId: submission.id, recipient: "ai@sosadmissions.com" }]);
      assert.deepEqual(result.retryStateUnrecorded, [{ submissionId: submission.id, recipient: "joseph.ingam@sosadmissions.com" }]);
      const rows = await getPool().query("SELECT recipient, sent_at, attempts, lease_until > now() AS leased FROM native_form_notifications WHERE submission_id=$1 ORDER BY recipient", [submission.id]);
      for (const row of rows.rows) { assert.equal(row.sent_at, null); assert.equal(row.attempts, 1); assert.equal(row.leased, true); }
    } finally { await getPool().query("ALTER TABLE native_form_notifications DROP CONSTRAINT test_mixed_update"); }
  });

  test("maintenance query failure does not suppress accepted-but-unrecorded report", async () => {
    await getPool().query("TRUNCATE native_form_notifications, native_form_submissions, native_form_rate_limits");
    const submission = validateSubmission(valid()); await saveSubmission(submission, `maintenance-${randomUUID()}`);
    await getPool().query("ALTER TABLE native_form_notifications ADD CONSTRAINT test_maintenance_sent CHECK (submission_id <> '" + submission.id + "'::uuid OR sent_at IS NULL)");
    const pool = getPool(); const originalQuery = pool.query;
    try {
      pool.query = function (...args: unknown[]) {
        const query = args[0]; if (typeof query === "string" && (query.startsWith("DELETE FROM native_form_rate_limits") || query.startsWith("SELECT count(*)::integer AS count FROM native_form_notifications"))) return Promise.reject(new Error("synthetic maintenance failure"));
        return (originalQuery as (...items: unknown[]) => unknown).apply(pool, args);
      } as typeof pool.query;
      const result = await deliverNotifications(async () => true);
      assert.equal(result.acceptedByMailServer, 2); assert.equal(result.acceptedWithoutRecordedLease, 2);
      assert.deepEqual(result.acceptedButUnrecorded.map(x => x.recipient).sort(), ["ai@sosadmissions.com", "joseph.ingam@sosadmissions.com"]);
      assert.deepEqual(result.maintenanceFailures, ["rate-limit cleanup", "exhausted-job count"]); assert.equal(result.exhausted, null);
    } finally { pool.query = originalQuery; await pool.query("ALTER TABLE native_form_notifications DROP CONSTRAINT test_maintenance_sent"); }
  });
}
