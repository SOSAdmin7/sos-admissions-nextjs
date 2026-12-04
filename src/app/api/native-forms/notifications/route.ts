import { timingSafeEqual } from "node:crypto";
import { deliveryEnabled } from "@/lib/native-forms/store";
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
  try {
    const result = await deliverNotifications();
    return Response.json(result, { status: result.acceptedWithoutRecordedLease || result.retryStateUnrecorded.length || result.maintenanceFailures.length ? 503 : 200, headers });
  }
  catch { console.error("Native form notification worker failed"); return Response.json({ error: "Notification worker unavailable" }, { status: 503, headers }); }
}
