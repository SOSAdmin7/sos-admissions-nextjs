import { NextRequest, NextResponse } from "next/server";
import { campaignKeys, cleanTouch, hasContact } from "@/lib/attribution";

export const dynamic = "force-dynamic";

// Marketing source only. Never create an opt-in record or store arbitrary URL fields.
export async function POST(request: NextRequest) {
  try {
    if (!request.headers.get("content-type")?.startsWith("application/json") ||
        request.headers.get("sec-fetch-site") === "cross-site") {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }
    const body = await request.json();
    const touch = cleanTouch({ ...body, path: body.landing_page, referrer: "" });
    const referrer = typeof body.referrer === "string" && /^[a-z0-9.-]{1,253}$/i.test(body.referrer) ? body.referrer : "";
    const attribution = {
      ...Object.fromEntries(campaignKeys.filter(k => touch[k]).map(k => [k, touch[k]])),
      landing_page: touch.path, referrer, timestamp: touch.at,
    };
    if (hasContact(touch.path) || hasContact(referrer) || campaignKeys.some(k => hasContact(touch[k] ?? "", k))) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }

    const response = NextResponse.json({ success: true });

    // Server-set cookie with 90-day expiry - survives Safari ITP
    response.cookies.set("sos_attribution", JSON.stringify(attribution), {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      maxAge: 90 * 24 * 60 * 60, // 90 days in seconds
      path: "/",
    });

    return response;
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}

/**
 * Read attribution data back (used when firing conversions).
 */
export async function GET(request: NextRequest) {
  const cookie = request.cookies.get("sos_attribution");

  if (!cookie?.value) {
    return NextResponse.json({ attribution: null });
  }

  try {
    const attribution = JSON.parse(cookie.value);
    return NextResponse.json({ attribution });
  } catch {
    return NextResponse.json({ attribution: null });
  }
}

export async function DELETE(request: NextRequest) {
  const response = new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  if (request.cookies.has("sos_attribution")) response.cookies.delete("sos_attribution");
  return response;
}
