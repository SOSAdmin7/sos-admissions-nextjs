import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { checkOrigin, FormError, MAX_BODY_BYTES, readLimitedJson, validateSubmission } from "../src/lib/native-forms/validation";
import { forms } from "../src/lib/native-forms/fields";
import { getPool, saveSubmission } from "../src/lib/native-forms/store";
import { deliverNotifications, notificationText } from "../src/lib/native-forms/notifications";

const valid = () => ({ kind: "ordering", id: randomUUID(), website: "", fields: { Field1: "Test educational goals", Field4: "test@example.invalid", Field326: "+1 202 555 0100", Field323: "Test Applicant", Field321: "" } });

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

const databaseUrl = process.env.NATIVE_FORMS_TEST_DB_URL;
if (databaseUrl) {
  const parsed = new URL(databaseUrl);
  if (parsed.hostname !== "127.0.0.1" || parsed.port !== "55439" || parsed.pathname !== "/native_forms_test") throw new Error("Tests only use the isolated local test database");
  process.env.NATIVE_FORMS_DATABASE_URL = databaseUrl;
  process.env.NATIVE_FORMS_RATE_SECRET = "test-only-random-rate-secret-not-for-production";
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
    let rows = await getPool().query("SELECT recipient, sent_at, attempts, next_attempt_at > now() AS delayed FROM native_form_notifications ORDER BY recipient");
    assert.ok(rows.rows[0].sent_at); assert.equal(rows.rows[1].sent_at, null); assert.equal(rows.rows[1].delayed, true);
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
  const nodemailer = (await import("nodemailer")).default;
  const createTransport = nodemailer.createTransport;
  nodemailer.createTransport = (() => { throw new Error("SMTP forbidden in route test"); }) as typeof nodemailer.createTransport;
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
