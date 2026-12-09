import { NextRequest } from "next/server";
import { consentIdentity, readId, visitorCookie } from "@/lib/journey-store";
import { isIP } from "node:net";
import { checkOrigin, FormError, readLimitedJson, validateSubmission } from "@/lib/native-forms/validation";
import { formsEnabled, saveSubmission } from "@/lib/native-forms/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  try {
    if (!formsEnabled()) return Response.json({ error: "This form is temporarily unavailable. Please use the existing form linked below.", saveStatus: "not_attempted" }, { status: 503, headers });
    checkOrigin(request, process.env.NATIVE_FORMS_ORIGIN!);
    // Vercel sets this header. Do not trust arbitrary forwarded-for headers.
    const forwarded = process.env.VERCEL ? request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() : "";
    if (process.env.NODE_ENV === "production" && (!process.env.VERCEL || !forwarded || !isIP(forwarded))) return Response.json({ error: "This form is temporarily unavailable. Please use our existing form.", saveStatus: "not_attempted" }, { status: 503, headers });
    const submission = validateSubmission(await readLimitedJson(request));
    const cookieVisitor=readId(new NextRequest(request.url, {headers:request.headers}).cookies.get(visitorCookie)?.value);
    const consentVisitor=consentIdentity(submission.journeyToken);
    // Optional attribution never borrows a previous consent generation's cookie.
    const boundVisitor=cookieVisitor && cookieVisitor===consentVisitor ? cookieVisitor : undefined;
    const id = await saveSubmission(submission, forwarded && isIP(forwarded) ? forwarded : "local-development", boundVisitor);
    return Response.json({ id, next: submission.kind === "ordering" ? "/payment/" : null }, { status: 200, headers });
  } catch (error) {
    if (error instanceof FormError) return Response.json({ error: error.message, saveStatus: "rejected" }, { status: error.status, headers: { ...headers, ...(error.status === 429 ? { "Retry-After": "900" } : {}) } });
    // Do not log submitted text, contact details, connection strings or SQL parameters.
    console.error("Native form could not be saved");
    return Response.json({ error: "We could not confirm receipt. Please retry with the same answers.", saveStatus: "unknown" }, { status: 503, headers });
  }
}
