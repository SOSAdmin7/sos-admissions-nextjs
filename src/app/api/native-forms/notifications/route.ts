import { timingSafeEqual } from "node:crypto";
import { formsEnabled } from "@/lib/native-forms/store";
import { deliverNotifications } from "@/lib/native-forms/notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  const secret = process.env.NATIVE_FORMS_WORKER_SECRET;
  const actual = Buffer.from(request.headers.get("authorization") || "");
  const expected = Buffer.from(`Bearer ${secret || ""}`);
  if (!secret || secret.length < 32 || actual.length !== expected.length || !timingSafeEqual(actual, expected)) return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  if (!formsEnabled() || process.env.NATIVE_FORMS_DELIVERY_ENABLED !== "true") return Response.json({ error: "Notification delivery is disabled" }, { status: 503, headers });
  try { return Response.json(await deliverNotifications(), { headers }); }
  catch { console.error("Native form notification worker failed"); return Response.json({ error: "Notification worker unavailable" }, { status: 503, headers }); }
}
