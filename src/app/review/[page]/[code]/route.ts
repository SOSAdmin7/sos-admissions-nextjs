import { NextResponse } from "next/server";
import { acceptsPreview } from "../../access";

export const dynamic = "force-dynamic";

// Redirect before any HTML, tracking or third-party resources can see the link.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ page: string; code: string }> },
) {
  const { page, code } = await params;
  if (!acceptsPreview(page, code)) return new Response(null, { status: 404 });

  const path = `/review/${page}/`;
  const response = new NextResponse(null, {
    status: 303,
    headers: { Location: path, "Cache-Control": "private, no-store" },
  });
  response.cookies.set("sos_review", code, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path,
    maxAge: 3600,
  });
  return response;
}
