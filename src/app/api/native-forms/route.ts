import { isIP } from "node:net";
import { checkOrigin, FormError, readLimitedJson, validateSubmission } from "@/lib/native-forms/validation";
import { formsEnabled, saveSubmission } from "@/lib/native-forms/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  try {
    if (!formsEnabled()) return Response.json({ error: "This form is temporarily unavailable. Please use the existing form linked below." }, { status: 503, headers });
    checkOrigin(request, process.env.NATIVE_FORMS_ORIGIN!);
    // Vercel sets this header. Do not trust arbitrary forwarded-for headers.
    const forwarded = process.env.VERCEL ? request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() : "";
    if (process.env.NODE_ENV === "production" && (!process.env.VERCEL || !forwarded || !isIP(forwarded))) throw new FormError("This form is temporarily unavailable. Please use our existing form.", 503);
    const submission = validateSubmission(await readLimitedJson(request));
    const id = await saveSubmission(submission, forwarded && isIP(forwarded) ? forwarded : "local-development");
    return Response.json({ id, next: submission.kind === "ordering" ? "/payment/" : null }, { status: 200, headers });
  } catch (error) {
    if (error instanceof FormError) return Response.json({ error: error.message }, { status: error.status, headers: { ...headers, ...(error.status === 429 ? { "Retry-After": "900" } : {}) } });
    // Do not log submitted text, contact details, connection strings or SQL parameters.
    console.error("Native form could not be saved");
    return Response.json({ error: "We could not save your information. Your answers are still here. Please try again." }, { status: 503, headers });
  }
}
