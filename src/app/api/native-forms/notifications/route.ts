import { timingSafeEqual } from "node:crypto";
import { deliveryEnabled, getPool } from "@/lib/native-forms/store";
import { deliverNotifications } from "@/lib/native-forms/notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export function GET(request: Request) {
  return runWorker(request, process.env.CRON_SECRET);
}

export function POST(request: Request) {
  return runWorker(request, process.env.NATIVE_FORMS_WORKER_SECRET);
}

async function runWorker(request: Request, secret: string | undefined) {
  const headers = { "Cache-Control": "no-store" };
  const actual = Buffer.from(request.headers.get("authorization") || "");
  const expected = Buffer.from(`Bearer ${secret || ""}`);
  if (!secret || secret.length < 32 || actual.length !== expected.length || !timingSafeEqual(actual, expected)) return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  if (!deliveryEnabled()) return Response.json({ error: "Notification delivery is disabled" }, { status: 503, headers });
  const unavailable = () => Response.json({ error: "Notification worker unavailable" }, { status: 503, headers });
  try {
    const started = await getPool().query("UPDATE public.native_form_worker_health SET last_started_at = clock_timestamp() WHERE id = 1");
    if (started.rowCount !== 1) throw new Error("Missing worker health row");
  } catch {
    console.error("Native form notification worker could not record start");
    return unavailable();
  }

  let result: Awaited<ReturnType<typeof deliverNotifications>> | undefined;
  try { result = await deliverNotifications(); }
  catch { console.error("Native form notification worker failed"); }
  const succeeded = Boolean(result && !result.failed && !result.acceptedWithoutRecordedLease &&
    !result.retryStateUnrecorded.length && !result.maintenanceFailures.length);
  let recorded = false;
  try {
    const completed = await getPool().query(`UPDATE public.native_form_worker_health
      SET last_completed_at = clock_timestamp(),
          last_successful_at = CASE WHEN $1 THEN clock_timestamp() ELSE last_successful_at END,
          last_status = CASE WHEN $1 THEN 'succeeded' ELSE 'failed' END
      WHERE id = 1`, [succeeded]);
    recorded = completed.rowCount === 1;
  } catch { /* Keep the authenticated reconciliation report even when health cannot be recorded. */ }
  if (!recorded) console.error("Native form notification worker could not record completion");
  return result ? Response.json(result, { status: succeeded && recorded ? 200 : 503, headers }) : unavailable();
}
